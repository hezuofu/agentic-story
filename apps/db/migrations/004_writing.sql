BEGIN;

CREATE TABLE story_documents (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('bible', 'outline', 'script')),
  current_revision text,
  PRIMARY KEY (workspace_id, project_id, kind),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id)
);

CREATE TABLE story_revisions (
  id text PRIMARY KEY,
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  kind text NOT NULL,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 100000),
  state text NOT NULL CHECK (state IN ('draft', 'accepted', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id, kind) REFERENCES story_documents (workspace_id, project_id, kind),
  UNIQUE (workspace_id, project_id, kind, id)
);
ALTER TABLE story_documents ADD FOREIGN KEY (workspace_id, project_id, kind, current_revision)
  REFERENCES story_revisions (workspace_id, project_id, kind, id);
CREATE INDEX story_revisions_document ON story_revisions (workspace_id, project_id, kind, created_at DESC);

CREATE TABLE story_agent_sessions (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  active_run text,
  lease_expires_at timestamptz,
  PRIMARY KEY (workspace_id, project_id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id),
  CHECK ((active_run IS NULL) = (lease_expires_at IS NULL))
);

CREATE TABLE story_agent_turns (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  input text NOT NULL,
  output text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_agent_sessions (workspace_id, project_id)
);
CREATE INDEX story_agent_turns_project ON story_agent_turns (workspace_id, project_id, created_at DESC, id);

COMMIT;
