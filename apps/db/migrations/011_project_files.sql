BEGIN;

CREATE TABLE story_project_files (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  name text NOT NULL CHECK (length(name) > 0 AND length(name) <= 255),
  mime_type text NOT NULL,
  bytes integer NOT NULL CHECK (bytes > 0),
  storage_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX story_project_files_recent ON story_project_files (workspace_id, project_id, created_at DESC, id);

COMMIT;
