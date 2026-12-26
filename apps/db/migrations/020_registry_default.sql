BEGIN;

-- 模型管理收归注册表：去掉部署环境参数的模型清单。
-- 哪些模型可用、默认用哪个，由注册表（story_model_profiles）与管理 API 维护；
-- 环境参数仅保留供应商连接配置（STORY_MEDIA_BASE_URL / API_KEY / 协议路径）。
ALTER TABLE story_model_profiles ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false;

-- 每个模态在启用状态下至多一个默认模型
CREATE UNIQUE INDEX IF NOT EXISTS story_model_profiles_default_per_modality
  ON story_model_profiles (modality) WHERE is_default AND status = 'enabled';

COMMIT;
