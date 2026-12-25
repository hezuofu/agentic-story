BEGIN;

-- 增量 2：制作配置基线（拆镜实际读取的输入）
CREATE TABLE story_config_baselines (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  episode_id text,
  script_revision text,
  aspect_ratio text NOT NULL,
  visual_style text NOT NULL,
  entities_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id),
  FOREIGN KEY (workspace_id, project_id, episode_id) REFERENCES story_episodes (workspace_id, project_id, id)
);
CREATE INDEX story_config_baselines_episode ON story_config_baselines (workspace_id, project_id, episode_id, created_at DESC);

-- 分镜版本绑定配置基线；shot_keys 为跨修订稳定镜头标识，按序号对齐 scenes 展开后的镜头
ALTER TABLE story_board_revisions ADD COLUMN config_baseline text,
  ADD COLUMN shot_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD FOREIGN KEY (workspace_id, project_id, config_baseline)
    REFERENCES story_config_baselines (workspace_id, project_id, id);

-- 变更影响记录：同一来源事件 + 目标 + 原因去重，只标记不覆盖
CREATE TABLE story_change_impacts (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  source_event text NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('script', 'entity_media', 'board', 'shot_media', 'timeline', 'manual')),
  source_id text,
  source_revision text,
  target_kind text NOT NULL CHECK (target_kind IN ('shot', 'scene', 'episode', 'timeline', 'asset', 'export')),
  target_id text NOT NULL,
  old_version text,
  new_version text,
  reason text NOT NULL,
  state text NOT NULL DEFAULT 'needs_update'
    CHECK (state IN ('needs_update', 'replaced', 'deferred', 'resolved')),
  decided_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  PRIMARY KEY (workspace_id, project_id, id),
  UNIQUE (workspace_id, project_id, source_event, target_id, reason),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id)
);
CREATE INDEX story_change_impacts_open ON story_change_impacts (workspace_id, project_id, state, created_at DESC);

-- 冲突草稿：另存草稿保留原基线，草稿不继承已采用素材
CREATE TABLE story_conflict_drafts (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  episode_id text NOT NULL,
  board_id text NOT NULL,
  script_revision text NOT NULL,
  config_baseline text,
  expected_board text,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id, episode_id, board_id)
    REFERENCES story_board_revisions (workspace_id, project_id, episode_id, id)
);

-- 增量 3：只读报价 + 幂等确认批次
CREATE TABLE story_generation_quotes (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  episode_id text NOT NULL,
  board_id text NOT NULL,
  scope_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  kinds_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  model text NOT NULL,
  provider text NOT NULL DEFAULT 'agnes',
  count integer NOT NULL CHECK (count BETWEEN 1 AND 250),
  unit_credits integer NOT NULL CHECK (unit_credits > 0),
  total_credits integer NOT NULL CHECK (total_credits > 0),
  price_known boolean NOT NULL DEFAULT true,
  config_baseline text,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'confirmed', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id, episode_id, board_id)
    REFERENCES story_board_revisions (workspace_id, project_id, episode_id, id)
);

CREATE TABLE story_generation_batches (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  quote_id text NOT NULL,
  idempotency_key text NOT NULL,
  credits integer NOT NULL CHECK (credits > 0),
  job_count integer NOT NULL CHECK (job_count > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id),
  UNIQUE (workspace_id, project_id, quote_id),
  UNIQUE (workspace_id, idempotency_key),
  FOREIGN KEY (workspace_id, project_id, quote_id) REFERENCES story_generation_quotes (workspace_id, project_id, id)
);

ALTER TABLE story_generation_jobs ADD COLUMN batch_id text,
  ADD FOREIGN KEY (workspace_id, project_id, batch_id)
    REFERENCES story_generation_batches (workspace_id, project_id, id);

-- 预算原子性：工作区积分余额，扣减在同一事务内对 workspace 行加行锁
ALTER TABLE story_workspaces ADD COLUMN credit_balance integer NOT NULL DEFAULT 2480
  CHECK (credit_balance >= 0);

-- 增量 4：交付检查与固定输入版本导出快照
CREATE TABLE story_export_inputs (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  episode_id text NOT NULL,
  export_id text NOT NULL,
  timeline_id text NOT NULL,
  board_id text,
  script_revision text,
  config_baseline text,
  checks_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  assets_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, episode_id, export_id),
  FOREIGN KEY (workspace_id, project_id, episode_id, export_id)
    REFERENCES story_exports (workspace_id, project_id, episode_id, id)
);

-- 增量 5：创作与复用扩展
CREATE TABLE story_bible_facts (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  category text NOT NULL CHECK (category IN ('character', 'location', 'prop', 'event', 'rule', 'tone')),
  statement text NOT NULL CHECK (length(statement) BETWEEN 1 AND 4000),
  evidence text NOT NULL DEFAULT '',
  source_revision text,
  confirmed_by text,
  protected boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id)
);

CREATE TABLE story_prompt_versions (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  shot_key text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  blocks_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  mentions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id),
  UNIQUE (workspace_id, project_id, shot_key, version),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id)
);

CREATE TABLE story_voice_slots (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  entity_id text NOT NULL,
  voice_name text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'review', 'adopted')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, entity_id),
  FOREIGN KEY (workspace_id, project_id, entity_id)
    REFERENCES story_production_entities (workspace_id, project_id, id)
);

CREATE TABLE story_templates (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('style', 'character', 'structure', 'prompt')),
  content_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  remix_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id)
);

CREATE TABLE story_skill_reviews (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  name text NOT NULL,
  submitted_by text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'approved', 'rejected')),
  decided_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id)
);

CREATE TABLE story_entity_locks (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  entity_id text NOT NULL,
  locked boolean NOT NULL DEFAULT false,
  style text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, entity_id),
  FOREIGN KEY (workspace_id, project_id, entity_id)
    REFERENCES story_production_entities (workspace_id, project_id, id)
);

CREATE TABLE story_agent_plans (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  goal text NOT NULL,
  steps_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  state text NOT NULL DEFAULT 'planning' CHECK (state IN ('planning', 'awaiting_approval', 'approved', 'rejected', 'done')),
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id)
);

CREATE TABLE story_mcp_tools (
  workspace_id text NOT NULL,
  name text NOT NULL,
  methods_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  read_only boolean NOT NULL DEFAULT true,
  PRIMARY KEY (workspace_id, name)
);

COMMIT;
