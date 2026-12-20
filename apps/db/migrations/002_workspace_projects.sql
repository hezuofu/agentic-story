BEGIN;

CREATE TABLE story_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE story_workspaces (
  id TEXT PRIMARY KEY,
  owner_id TEXT UNIQUE REFERENCES story_users (id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, owner_id)
);

INSERT INTO story_workspaces (id, name)
SELECT workspace_id, 'Imported workspace' FROM books GROUP BY workspace_id;

ALTER TABLE books ADD FOREIGN KEY (workspace_id) REFERENCES story_workspaces (id) ON DELETE RESTRICT;
ALTER TABLE adaptation_projects RENAME TO story_projects;
ALTER INDEX idx_adaptation_projects_book RENAME TO idx_story_projects_book;
ALTER TABLE story_projects
  ALTER COLUMN book_id DROP NOT NULL,
  ADD COLUMN source_kind TEXT NOT NULL DEFAULT 'book_adaptation',
  ADD CHECK (source_kind IN ('original', 'script_import', 'book_adaptation')),
  ADD CHECK ((source_kind = 'book_adaptation') = (book_id IS NOT NULL)),
  ADD FOREIGN KEY (workspace_id) REFERENCES story_workspaces (id) ON DELETE RESTRICT,
  ADD UNIQUE (workspace_id, id);
ALTER TABLE story_projects ALTER COLUMN source_kind DROP DEFAULT;

CREATE INDEX idx_story_projects_workspace ON story_projects (workspace_id, updated_at DESC, id);

CREATE TABLE story_sessions (
  token_digest TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES story_users (id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_story_sessions_expiry ON story_sessions (expires_at);

CREATE TABLE story_audit_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  action TEXT NOT NULL,
  request_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, actor_id) REFERENCES story_workspaces (id, owner_id) ON DELETE RESTRICT,
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id) ON DELETE RESTRICT
);
CREATE INDEX idx_story_audit_project ON story_audit_events (workspace_id, project_id, created_at DESC);

COMMIT;
