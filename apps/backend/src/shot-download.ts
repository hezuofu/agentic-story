import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { PassThrough } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Response } from 'express';
import { ZipFile } from 'yazl';
import type { Identity } from './accounts.js';
import type { Queries } from './db.js';
import type { LocalMediaStore, MediaKind } from './media-store.js';
import { WritingError } from './writing.js';

const extensions: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/mpeg': 'mp3',
  'audio/wav': 'wav', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg',
};

export async function downloadShotMedia(db: Queries, store: LocalMediaStore, actor: Identity, project: string,
  episode: string, board: string, response: Response) {
  const { rows } = await db.query<{ number: number; current_board: string | null; shot_index: number | null;
    kind: MediaKind; mime_type: string; storage_key: string; bytes: number }>(`SELECT ep.number, ep.adopted_board AS current_board,
      m.shot_index, m.kind, a.mime_type, a.storage_key, a.bytes FROM story_episodes ep
    LEFT JOIN story_shot_media m ON m.workspace_id = ep.workspace_id AND m.project_id = ep.project_id
      AND m.episode_id = ep.id AND m.board_id = ep.adopted_board
    LEFT JOIN story_media_assets a ON a.workspace_id = m.workspace_id AND a.project_id = m.project_id
      AND a.id = m.asset_id AND a.version = m.asset_version
    WHERE ep.workspace_id = $1 AND ep.project_id = $2 AND ep.id = $3 ORDER BY m.shot_index, m.kind`, [actor.workspace_id, project, episode]);
  if (!rows.length) throw new WritingError(404, '剧集不存在');
  if (rows[0].current_board !== board) throw new WritingError(409, '已采用分镜已变化，请刷新后下载');
  if (rows[0].shot_index === null) throw new WritingError(409, '当前分镜没有已采用素材');

  const entries = [];
  for (const row of rows) {
    const suffix = extensions[row.mime_type];
    if (!suffix || row.shot_index === null) throw new WritingError(409, '素材格式不可用');
    const { path, file } = await store.localPath(row.storage_key).then(async (path) => ({ path, file: await stat(path) })).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') throw new WritingError(409, '素材文件缺失，无法下载');
      throw error;
    });
    if (!file.isFile() || file.size !== Number(row.bytes)) throw new WritingError(409, '素材文件不完整，无法下载');
    entries.push({ path, size: file.size, name: `shot-${String(row.shot_index + 1).padStart(3, '0')}/${row.kind}.${suffix}` });
  }

  if (response.destroyed) return;
  response.set('Cache-Control', 'private, no-store').attachment(`episode-${rows[0].number}-assets.zip`);
  if (response.req.method === 'HEAD') {
    response.end();
    return;
  }
  const zip = new ZipFile();
  const output = zip.outputStream as PassThrough;
  let current: ReturnType<typeof createReadStream> | undefined;
  zip.on('error', (error: Error) => output.destroy(error));
  const send = pipeline(output, response);
  try {
    for (const entry of entries) zip.addReadStreamLazy(entry.name, { size: entry.size, compress: false }, (open) => {
      current = createReadStream(entry.path);
      current.once('error', (error) => output.destroy(error));
      open(null, current);
    });
    zip.end();
    await send;
  } finally {
    current?.destroy();
  }
}
