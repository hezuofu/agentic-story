BEGIN;

-- 业务示例数据落库（技能目录、社区展示作品、积分商品与流水）：
-- 前端不再以硬编码数组充当业务数据；按工作区幂等播种，所有读写走业务 API。
CREATE TABLE story_skill_categories (
  workspace_id text NOT NULL REFERENCES story_workspaces (id) ON DELETE RESTRICT,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id, name)
);

CREATE TABLE story_skills (
  workspace_id text NOT NULL REFERENCES story_workspaces (id) ON DELETE RESTRICT,
  id text NOT NULL,
  name text NOT NULL,
  category text NOT NULL,
  description text NOT NULL DEFAULT '',
  tag text NOT NULL DEFAULT '',
  featured boolean NOT NULL DEFAULT false,
  favorite boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, category) REFERENCES story_skill_categories (workspace_id, name) ON DELETE RESTRICT
);
CREATE INDEX story_skills_category ON story_skills (workspace_id, category, sort_order, id);

CREATE TABLE story_showcase_works (
  workspace_id text NOT NULL REFERENCES story_workspaces (id) ON DELETE RESTRICT,
  id text NOT NULL,
  tab text NOT NULL CHECK (tab IN ('Canvas', 'Discovery', 'Short Drama', 'Marketing')),
  title text NOT NULL,
  seed text NOT NULL DEFAULT '',
  height integer NOT NULL DEFAULT 150 CHECK (height BETWEEN 80 AND 600),
  span integer NOT NULL DEFAULT 1 CHECK (span BETWEEN 1 AND 2),
  synopsis text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'pending')),
  source_project_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX story_showcase_works_tab ON story_showcase_works (workspace_id, tab, created_at DESC, id);

CREATE TABLE story_showcase_submissions (
  workspace_id text NOT NULL REFERENCES story_workspaces (id) ON DELETE RESTRICT,
  id text NOT NULL,
  work_title text NOT NULL,
  episode text NOT NULL DEFAULT '',
  synopsis text NOT NULL DEFAULT '',
  script_description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE story_credit_packages (
  workspace_id text NOT NULL REFERENCES story_workspaces (id) ON DELETE RESTRICT,
  id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('flash', 'general', 'agnes', 'subscription', 'upgrade')),
  name text NOT NULL,
  credits text NOT NULL DEFAULT '',
  amount text NOT NULL DEFAULT '',
  unit text NOT NULL DEFAULT '',
  price text NOT NULL DEFAULT '',
  original_price text NOT NULL DEFAULT '',
  off text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  tag text NOT NULL DEFAULT '',
  valid text NOT NULL DEFAULT '',
  meta_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX story_credit_packages_kind ON story_credit_packages (workspace_id, kind, sort_order, id);

CREATE TABLE story_credit_orders (
  workspace_id text NOT NULL REFERENCES story_workspaces (id) ON DELETE RESTRICT,
  id text NOT NULL,
  title text NOT NULL,
  amount text NOT NULL,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'pending')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

-- 真实积分流水：初始赠送与每次报价确认扣费在同一事务内写入，余额与 story_workspaces.credit_balance 对齐
CREATE TABLE story_credit_ledger (
  workspace_id text NOT NULL REFERENCES story_workspaces (id) ON DELETE RESTRICT,
  id text NOT NULL,
  title text NOT NULL,
  pack text NOT NULL DEFAULT '',
  delta integer NOT NULL,
  balance integer NOT NULL CHECK (balance >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX story_credit_ledger_recent ON story_credit_ledger (workspace_id, created_at DESC, id);

COMMIT;
