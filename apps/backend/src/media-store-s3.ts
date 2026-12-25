import { createHash } from 'node:crypto';
import { readdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { addAbortSignal, type Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { LocalMediaStore, MediaStoreUnavailable, mediaLimit } from './media-store.js';

function digest(bytes: Uint8Array) { return createHash('sha256').update(bytes).digest('hex'); }

export class S3MediaStore extends LocalMediaStore {
  private readonly downloads = new Map<string, Promise<string>>();

  constructor(directory: string, private readonly client: Pick<S3Client, 'send'>, private readonly bucket: string,
    private readonly prefix: string) { super(directory); }

  override async put(bytes: Uint8Array, validate?: (path: string) => Promise<void>) {
    return super.put(bytes, async (path) => {
      await validate?.(path);
      await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: this.prefix + digest(bytes), Body: bytes,
        ContentType: 'application/octet-stream' }), { abortSignal: AbortSignal.timeout(90_000) }).catch((cause: unknown) => {
        throw new MediaStoreUnavailable('Media object upload failed', { cause });
      });
    });
  }

  override async localPath(key: string): Promise<string> {
    const path = this.path(key);
    const cached = await stat(path).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
    if (cached?.isFile()) return path;
    let pending = this.downloads.get(key);
    if (!pending) {
      pending = this.download(key, path).finally(() => this.downloads.delete(key));
      this.downloads.set(key, pending);
    }
    return pending;
  }

  override async verifyStoredObject(key: string) {
    this.path(key);
    const hash = createHash('sha256');
    for await (const chunk of this.remoteChunks(key)) hash.update(chunk);
    return hash.digest('hex') === key;
  }

  override async remove(key: string) {
    this.path(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.prefix + key }),
      { abortSignal: AbortSignal.timeout(90_000) }).catch((cause: unknown) => { throw new MediaStoreUnavailable('Media object deletion failed', { cause }); });
    await super.remove(key);
  }

  private async *remoteChunks(key: string) {
    const signal = AbortSignal.timeout(90_000);
    let result;
    try {
      result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: this.prefix + key }),
        { abortSignal: signal });
    } catch (error) {
      if (error instanceof Error && error.name === 'NoSuchKey') {
        throw Object.assign(new Error('Media object is missing'), { code: 'ENOENT', status: 404 });
      }
      throw new MediaStoreUnavailable('Media object download failed', { cause: error });
    }
    const body = result.Body as Readable | undefined;
    if (!body) throw new MediaStoreUnavailable('Media object has no body');
    let size = 0;
    try {
      for await (const chunk of addAbortSignal(signal, body) as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size > mediaLimit) throw new Error('Media object exceeds size limit');
        yield chunk;
      }
    } catch (cause) {
      throw new MediaStoreUnavailable('Media object transfer failed', { cause });
    } finally { body.destroy(); }
  }

  private async download(key: string, path: string) {
    const chunks: Buffer[] = [];
    for await (const chunk of this.remoteChunks(key)) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    if (digest(bytes) !== key) throw new MediaStoreUnavailable('Media object failed its integrity check');
    await super.put(bytes);
    return path;
  }
}

export function configuredMediaStore(env = process.env) {
  const bucket = env.STORY_S3_BUCKET;
  if (!bucket) return new LocalMediaStore(env.STORY_MEDIA_DIR);
  const prefix = (env.STORY_S3_PREFIX ?? 'story-media').replace(/[/]+$/, '');
  if (!prefix || !prefix.split('/').every((part) => /^[a-zA-Z0-9_-]+$/.test(part))) throw new Error('Invalid STORY_S3_PREFIX');
  const endpoint = env.STORY_S3_ENDPOINT ? new URL(env.STORY_S3_ENDPOINT) : undefined;
  if (endpoint && (endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
    (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname))))) {
    throw new Error('STORY_S3_ENDPOINT requires HTTPS or loopback HTTP');
  }
  const region = env.STORY_S3_REGION ?? env.AWS_REGION ?? 'us-east-1';
  const namespace = digest(Buffer.from(JSON.stringify([endpoint?.href, region, bucket, prefix])));
  const cacheRoot = env.STORY_S3_CACHE_DIR ?? fileURLToPath(new URL('../../.tmp/s3-cache', import.meta.url));
  return new S3MediaStore(resolve(cacheRoot, namespace), new S3Client({ endpoint: endpoint?.href, region,
    forcePathStyle: Boolean(endpoint), requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
    requestHandler: { connectionTimeout: 10_000, requestTimeout: 60_000, throwOnRequestTimeout: true } }), bucket, `${prefix}/`);
}

export async function migrateLocalMedia(source: LocalMediaStore, target: S3MediaStore) {
  let count = 0;
  for (const entry of await readdir(source.directory, { withFileTypes: true })) {
    if (!entry.isFile() || !/^[a-f0-9]{64}$/.test(entry.name)) continue;
    if ((await stat(source.path(entry.name))).size > mediaLimit) throw new Error('Local media exceeds size limit');
    const bytes = await source.read(entry.name);
    if (digest(bytes) !== entry.name) throw new Error('Local media failed its integrity check');
    await target.put(bytes);
    count++;
  }
  return count;
}
