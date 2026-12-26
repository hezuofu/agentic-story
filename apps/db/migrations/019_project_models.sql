BEGIN;

-- 实现模型能力注册表（docs/architecture/model-and-prompt-management.md §1）：
-- story_model_profiles 全局模型主表 + story_model_profile_versions 不可变版本。
-- 项目级选择存 profile id（一次生成只请求一个模型，按媒体类型区分），null = 跟随部署默认。
ALTER TABLE story_projects DROP COLUMN IF EXISTS model_baseline;
ALTER TABLE story_projects DROP COLUMN IF EXISTS image_model;
ALTER TABLE story_projects DROP COLUMN IF EXISTS video_model;

CREATE TABLE IF NOT EXISTS story_model_profiles (
  id text PRIMARY KEY,
  key text NOT NULL UNIQUE,
  display_name text NOT NULL,
  description text,
  modality text NOT NULL CHECK (modality IN ('text', 'image', 'video', 'audio')),
  status text NOT NULL DEFAULT 'enabled' CHECK (status IN ('enabled', 'disabled', 'archived')),
  current_version integer NOT NULL DEFAULT 1,
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS story_model_profile_versions (
  profile_id text NOT NULL REFERENCES story_model_profiles(id),
  version integer NOT NULL,
  connection_key text NOT NULL,
  provider_model_id text NOT NULL,
  schema_version integer NOT NULL DEFAULT 1,
  capabilities_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  defaults_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  price_json jsonb,
  timeout_ms integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, version)
);

ALTER TABLE story_projects
  ADD COLUMN IF NOT EXISTS image_profile_id text REFERENCES story_model_profiles(id),
  ADD COLUMN IF NOT EXISTS video_profile_id text REFERENCES story_model_profiles(id);

COMMIT;
