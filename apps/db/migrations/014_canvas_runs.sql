BEGIN;

-- 批次 C：画布节点级运行与生成历史（F07-05 / F07-06）。
-- 每次运行是一条只读 Take，输入快照不可变；画布节点只保存引用与采用结果，不复制主数据。
CREATE TABLE story_canvas_runs (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  canvas_id text NOT NULL,
  id text NOT NULL,
  node_id text NOT NULL,
  take_no integer NOT NULL CHECK (take_no >= 1),
  status text NOT NULL CHECK (status IN ('completed', 'failed')),
  input_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  output jsonb NOT NULL DEFAULT '{}'::jsonb,
  summary text NOT NULL DEFAULT '',
  credits integer NOT NULL DEFAULT 0 CHECK (credits >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, canvas_id, id),
  FOREIGN KEY (workspace_id, project_id, canvas_id) REFERENCES story_canvases (workspace_id, project_id, id) ON DELETE CASCADE
);
CREATE INDEX story_canvas_runs_node ON story_canvas_runs (workspace_id, project_id, canvas_id, node_id, take_no DESC);

-- 画布 Agent 提案（F07-13 / F07-16 / F15-05 / F15-11）：
-- 规划先落库为半透明提案卡，显式展示步骤与费用；人工批准后才事务重放并回传工具结果。
CREATE TABLE story_canvas_proposals (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  canvas_id text NOT NULL,
  id text NOT NULL,
  goal text NOT NULL CHECK (length(goal) BETWEEN 1 AND 800),
  steps_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  expected_revision integer NOT NULL CHECK (expected_revision >= 0),
  estimated_credits integer NOT NULL DEFAULT 0 CHECK (estimated_credits >= 0),
  state text NOT NULL CHECK (state IN ('proposed', 'rejected', 'executed', 'failed')),
  result_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  decided_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  PRIMARY KEY (workspace_id, project_id, canvas_id, id),
  FOREIGN KEY (workspace_id, project_id, canvas_id) REFERENCES story_canvases (workspace_id, project_id, id) ON DELETE CASCADE
);
CREATE INDEX story_canvas_proposals_canvas ON story_canvas_proposals
  (workspace_id, project_id, canvas_id, created_at DESC, id);

COMMIT;
