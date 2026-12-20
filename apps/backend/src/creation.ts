import { randomUUID } from 'node:crypto';
import type { Queries } from './db.js';
import { WritingError } from './writing.js';

export const visualStyles = { cinematic: '电影写实', animation: '动画', comic: '漫画', documentary: '纪实' } as const;
export type Creation = { style: keyof typeof visualStyles; ratio: '9:16' | '16:9' | '1:1'; episodes: number };

export function creationSettings(body: Record<string, unknown> = {}): Creation {
  const { style = 'cinematic', ratio = '9:16', episodes = 1 } = body ?? {};
  if (typeof style !== 'string' || !Object.hasOwn(visualStyles, style) || (ratio !== '9:16' && ratio !== '16:9' && ratio !== '1:1')) {
    throw new WritingError(400, '风格或画幅无效');
  }
  const count = typeof episodes === 'string' && /^[1-9]\d{0,2}$/.test(episodes) ? Number(episodes) : episodes;
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 100) throw new WritingError(400, '集数须在 1 到 100 之间');
  return { style: style as Creation['style'], ratio, episodes: count };
}

export async function seedEpisodes(db: Queries, workspace: string, project: string, count: number) {
  const ids = Array.from({ length: count }, () => randomUUID());
  await db.query(`INSERT INTO story_episodes (workspace_id, project_id, id, number, title)
    SELECT $1, $2, item.id, item.number::integer, '第 ' || item.number || ' 集'
    FROM unnest($3::text[]) WITH ORDINALITY AS item(id, number)`, [workspace, project, ids]);
}

export function creationFields() {
  return `<div class="creation-settings"><label>风格<select name="style">${Object.entries(visualStyles).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select></label>
    <label>画幅<select name="ratio"><option>9:16</option><option>16:9</option><option>1:1</option></select></label>
    <label>集数<input name="episodes" type="number" min="1" max="100" value="1" required></label></div>`;
}
