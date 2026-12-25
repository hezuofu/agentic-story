import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { GetObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LocalMediaStore, MediaStoreUnavailable } from '../backend/src/media-store.js';
import { migrateLocalMedia, S3MediaStore } from '../backend/src/media-store-s3.js';

const bytes = Buffer.from('media fixture');
const key = createHash('sha256').update(bytes).digest('hex');
let root: string;
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'story-s3-test-')); });
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

function fixture() {
  const directory = join(root, 'cache');
  const send = vi.fn(async (_command: GetObjectCommand | PutObjectCommand): Promise<unknown> => ({}));
  return { directory, send, store: new S3MediaStore(directory, { send: send as S3Client['send'] }, 'media', 'fixture/') };
}

it('does not publish failed uploads or upload content rejected by validation', async () => {
  const { directory, send, store } = fixture();
  await expect(store.put(bytes, async () => { throw new Error('invalid media'); })).rejects.toThrow('invalid media');
  expect(send).not.toHaveBeenCalled();
  send.mockRejectedValueOnce(new Error('storage offline'));
  await expect(store.put(bytes)).rejects.toBeInstanceOf(MediaStoreUnavailable);
  expect(await readdir(directory)).toEqual([]);
  await expect(store.put(bytes)).resolves.toBe(key);
  expect(send.mock.calls.at(-1)?.[0]).toBeInstanceOf(PutObjectCommand);
  expect(send.mock.calls.at(-1)?.[0].input).toMatchObject({ Bucket: 'media', Key: `fixture/${key}`, Body: bytes });
  await expect(store.read(key)).resolves.toEqual(bytes);
  expect(send).toHaveBeenCalledTimes(2);
});

it('rejects corrupt downloads and fills a cold cache only once for concurrent readers', async () => {
  const { directory, send, store } = fixture();
  send.mockResolvedValueOnce({ Body: Readable.from([Buffer.from('wrong bytes')]) });
  await expect(store.read(key)).rejects.toThrow('integrity check');
  await expect(readdir(directory)).rejects.toMatchObject({ code: 'ENOENT' });
  send.mockResolvedValueOnce({ Body: Readable.from([bytes]) });
  await expect(Promise.all([store.read(key), store.read(key), store.read(key)])).resolves.toEqual([bytes, bytes, bytes]);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][0]).toBeInstanceOf(GetObjectCommand);
  expect(send.mock.calls[1][0].input).toEqual({ Bucket: 'media', Key: `fixture/${key}` });
});

it('migrates the same storage key, skips temporary files and refuses corrupt source bytes', async () => {
  const { send, store } = fixture();
  const source = new LocalMediaStore(join(root, 'local'));
  expect(await source.put(bytes)).toBe(key);
  await writeFile(join(source.directory, `${key}.partial`), 'incomplete');
  await expect(migrateLocalMedia(source, store)).resolves.toBe(1);
  expect(send.mock.calls[0][0].input).toMatchObject({ Key: `fixture/${key}`, Body: bytes });
  await expect(source.read(key)).resolves.toEqual(bytes);
  await writeFile(source.path(key), 'corrupt');
  await expect(migrateLocalMedia(source, store)).rejects.toThrow('integrity check');
  expect(send).toHaveBeenCalledTimes(1);
});

it('verifies the remote object even when a valid local copy exists', async () => {
  const { send, store } = fixture();
  await store.put(bytes);
  send.mockRejectedValueOnce(Object.assign(new Error('missing'), { name: 'NoSuchKey' }));
  await expect(store.verifyStoredObject(key)).rejects.toMatchObject({ code: 'ENOENT' });
  send.mockResolvedValueOnce({ Body: Readable.from([Buffer.from('corrupt remote object')]) });
  await expect(store.verifyStoredObject(key)).resolves.toBe(false);
  await expect(store.read(key)).resolves.toEqual(bytes);
  expect(send.mock.calls.slice(1).map(([command]) => command.input)).toEqual([
    { Bucket: 'media', Key: `fixture/${key}` }, { Bucket: 'media', Key: `fixture/${key}` },
  ]);
});

it('streams remote verification without creating a local cache file', async () => {
  const { directory, send, store } = fixture();
  send.mockResolvedValueOnce({ Body: Readable.from([bytes.subarray(0, 3), bytes.subarray(3)]) });
  await expect(store.verifyStoredObject(key)).resolves.toBe(true);
  await expect(readdir(directory)).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(store.verifyStoredObject('../invalid')).rejects.toThrow('Invalid storage key');
  expect(send).toHaveBeenCalledTimes(1);
});
