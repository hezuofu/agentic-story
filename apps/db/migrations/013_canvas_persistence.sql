BEGIN;

-- 批次 C：无限画布 DAG 服务端持久化（每项目多画布，revision 乐观锁防并发覆盖）
CREATE TABLE story_canvases (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  nodes_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  edges_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id)
);
CREATE INDEX story_canvases_project ON story_canvases (workspace_id, project_id, updated_at DESC);

COMMIT;
