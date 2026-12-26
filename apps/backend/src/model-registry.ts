/* 模型能力注册表（docs/architecture/model-and-prompt-management.md §1）：
   story_model_profiles 全局主表 + story_model_profile_versions 不可变版本。
   模型清单与默认配置由注册表（管理 API）维护，环境参数只提供供应商连接配置；
   一次生成只请求一个模型，按媒体类型区分。 */
import { randomUUID } from 'node:crypto';
import type { Database, Queries } from './db.js';
import { WritingError } from './writing.js';

type Modality = 'image' | 'video' | 'audio';

const MODALITIES: Modality[] = ['image', 'video', 'audio'];

export type ModelProfileInput = {
  key: string; displayName: string; modality: string; providerModelId: string;
  description?: string; price?: Record<string, unknown>; isDefault?: boolean;
};

const clean = (value: string, limit: number) => value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, limit);

/** 启动时登记本地确定能力（本地英语 TTS）。其余模型一律通过管理 API 登记，不做任何猜测。 */
export async function seedLocalCapabilities(db: Database) {
  if (process.env.STORY_LOCAL_ENGLISH_TTS !== '1') return;
  await createModelProfile(db, {
    key: 'local-flite-en', displayName: '本地英语 TTS（flite）', modality: 'audio',
    providerModelId: 'flite-en', description: '部署内置的本地英语语音合成，无需外部供应商', isDefault: true,
  }).catch(() => undefined); /* 已存在则跳过（幂等启动） */
}

/** 启动时登记平台已验证的真实模型基线（数据库初始化记录，管理员可在管理卡片修改/停用/归档）。
    仅登记仓库文档有真实依据的模型：Agnes Video 2.5 Flash（apps/README.md 真实验证记录）。
    图像模型暂无真实供应商清单依据，不做编造——由管理员按网关实际支持的模型登记。 */
export async function seedRegistryDefaults(db: Database) {
  await createModelProfile(db, {
    key: 'agnes-video-flash', displayName: 'Agnes Video 2.5 Flash', modality: 'video',
    providerModelId: 'agnes-video-2.5-flash',
    description: 'Agnes 网关文生视频基线模型（720P · 4–12 秒）；配置 STORY_MEDIA_BASE_URL 网关连接后即可提交生成',
    isDefault: true,
  }).catch(() => undefined); /* 已存在则跳过（幂等启动） */
}

/** 管理端新建模型：profile + 首个不可变版本 */
export async function createModelProfile(db: Database, input: ModelProfileInput) {
  const key = clean(input.key, 80).toLowerCase().replace(/\s+/g, '-');
  const displayName = clean(input.displayName, 120);
  const providerModelId = clean(input.providerModelId, 160);
  if (!key || !displayName || !providerModelId) throw new WritingError(400, '模型标识、名称与供应商模型 ID 均不能为空');
  if (!MODALITIES.includes(input.modality as Modality)) throw new WritingError(400, '媒体类型仅支持 image / video / audio');
  const id = `mdl-${randomUUID().slice(0, 12)}`;
  return db.transaction(async (client) => {
    const exists = await client.query('SELECT 1 FROM story_model_profiles WHERE key = $1', [key]);
    if (exists.rowCount) throw new WritingError(409, '模型标识已存在');
    /* 每模态默认唯一：新模型设默认时旧默认自动让位 */
    if (input.isDefault === true) {
      await client.query('UPDATE story_model_profiles SET is_default = false WHERE modality = $1 AND is_default', [input.modality]);
    }
    await client.query(
      `INSERT INTO story_model_profiles (id, key, display_name, description, modality, status, is_default)
        VALUES ($1, $2, $3, $4, $5, 'enabled', $6)`,
      [id, key, displayName, clean(input.description ?? '', 300) || null, input.modality, input.isDefault === true]);
    await client.query(
      `INSERT INTO story_model_profile_versions (profile_id, version, connection_key, provider_model_id, price_json)
        VALUES ($1, 1, 'deployment', $2, $3::jsonb)`, [id, providerModelId, input.price ? JSON.stringify(input.price) : null]);
    return { id, key, display_name: displayName, modality: input.modality, provider_model_id: providerModelId };
  });
}

/** 管理端更新模型：状态/名称/默认值直接改；供应商模型 ID 变更追加新版本（版本不可变） */
export async function updateModelProfile(db: Database, profileId: string, patch: {
  status?: string; displayName?: string; providerModelId?: string; isDefault?: boolean;
}) {
  return db.transaction(async (client) => {
    const { rows: [profile] } = await client.query<{ id: string; modality: string; status: string; current_version: number; is_default: boolean }>(
      'SELECT id, modality, status, current_version, is_default FROM story_model_profiles WHERE id = $1 FOR UPDATE', [profileId]);
    if (!profile) throw new WritingError(404, '模型不存在');
    if (patch.status !== undefined) {
      if (!['enabled', 'disabled', 'archived'].includes(patch.status)) throw new WritingError(400, '模型状态无效');
      await client.query('UPDATE story_model_profiles SET status = $2, updated_at = now() WHERE id = $1', [profile.id, patch.status]);
    }
    if (patch.displayName !== undefined) {
      const displayName = clean(patch.displayName, 120);
      if (!displayName) throw new WritingError(400, '模型名称不能为空');
      await client.query('UPDATE story_model_profiles SET display_name = $2, updated_at = now() WHERE id = $1', [profile.id, displayName]);
    }
    if (patch.providerModelId !== undefined && patch.providerModelId !== '') {
      const providerModelId = clean(patch.providerModelId, 160);
      const { rows: [current] } = await client.query<{ provider_model_id: string }>(
        'SELECT provider_model_id FROM story_model_profile_versions WHERE profile_id = $1 AND version = $2', [profile.id, profile.current_version]);
      if (current?.provider_model_id !== providerModelId) {
        const next = profile.current_version + 1;
        await client.query(
          `INSERT INTO story_model_profile_versions (profile_id, version, connection_key, provider_model_id,
             schema_version, capabilities_json, defaults_json, price_json, timeout_ms)
           SELECT profile_id, $2, connection_key, $3, schema_version, capabilities_json, defaults_json, price_json, timeout_ms
           FROM story_model_profile_versions WHERE profile_id = $1 AND version = $4`, [profile.id, next, providerModelId, profile.current_version]);
        await client.query('UPDATE story_model_profiles SET current_version = $2, updated_at = now() WHERE id = $1', [profile.id, next]);
      }
    }
    if (patch.isDefault !== undefined) {
      if (patch.isDefault) await client.query(
        'UPDATE story_model_profiles SET is_default = false, updated_at = now() WHERE modality = $1 AND id <> $2', [profile.modality, profile.id]);
      await client.query('UPDATE story_model_profiles SET is_default = $2, updated_at = now() WHERE id = $1', [profile.id, patch.isDefault]);
    }
    const { rows: [updated] } = await client.query(
      `SELECT m.id, m.key, m.display_name, m.description, m.modality, m.status, m.is_default, m.current_version,
          v.provider_model_id FROM story_model_profiles m
        JOIN story_model_profile_versions v ON v.profile_id = m.id AND v.version = m.current_version
        WHERE m.id = $1`, [profile.id]);
    return updated;
  });
}

/** 生成入口解析全局模型版本；现有旧入口兼容模态默认项。 */
export type MediaModelVersion = { id: string; version: number; provider_model_id: string; price_json: unknown };

export async function resolveSelectedMediaModel(db: Queries,
  kind: Modality, profileId?: string | null): Promise<MediaModelVersion> {
  if (profileId && profileId.trim()) {
    const { rows: [row] } = await db.query<MediaModelVersion & { modality: string; status: string; display_name: string }>(
      `SELECT m.id, m.modality, m.status, m.display_name, v.version, v.provider_model_id, v.price_json FROM story_model_profiles m
        JOIN story_model_profile_versions v ON v.profile_id = m.id AND v.version = m.current_version
        WHERE m.id = $1 AND m.status <> 'archived'`, [profileId.trim()]);
    if (!row) throw new WritingError(404, '所选模型不存在（可能已被归档）');
    if (row.status !== 'enabled') throw new WritingError(400, `所选模型「${row.display_name}」已停用，请改选其他模型`);
    if (row.modality !== kind) throw new WritingError(400, `所选模型「${row.display_name}」不支持${kind === 'image' ? '图片' : kind === 'video' ? '视频' : '音频'}生成`);
    return row;
  }
  const { rows: [row] } = await db.query<MediaModelVersion>(`SELECT m.id, v.version, v.provider_model_id, v.price_json
    FROM story_model_profiles m JOIN story_model_profile_versions v ON (v.profile_id,v.version) = (m.id,m.current_version)
    WHERE m.modality = $1 AND m.status = 'enabled' AND m.is_default`, [kind]);
  if (!row) throw new WritingError(503, '该媒体类型暂无默认模型，请显式选择模型');
  return row;
}
