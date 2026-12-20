BEGIN;

CREATE TABLE story_generation_jobs (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  episode_id text NOT NULL,
  board_id text NOT NULL,
  shot_index integer NOT NULL CHECK (shot_index >= 0),
  kind text NOT NULL CHECK (kind IN ('image', 'video', 'audio')),
  provider text NOT NULL,
  model text NOT NULL,
  prompt text NOT NULL,
  request_key uuid NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'submitting', 'running', 'succeeded', 'failed', 'cancelled', 'needs_review')),
  remote_id text,
  lease text,
  lease_until timestamptz,
  next_run timestamptz NOT NULL DEFAULT now(),
  error text,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id),
  UNIQUE (workspace_id, request_key),
  FOREIGN KEY (workspace_id, project_id, episode_id, board_id)
    REFERENCES story_board_revisions (workspace_id, project_id, episode_id, id),
  CHECK ((lease IS NULL) = (lease_until IS NULL))
);
CREATE INDEX story_jobs_dispatch ON story_generation_jobs (status, next_run, created_at);

CREATE TABLE story_generation_attempts (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  job_id text NOT NULL,
  number integer NOT NULL CHECK (number > 0),
  status text NOT NULL,
  remote_id text,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, job_id, number),
  FOREIGN KEY (workspace_id, project_id, job_id) REFERENCES story_generation_jobs (workspace_id, project_id, id)
);
CREATE INDEX story_attempt_budget ON story_generation_attempts (workspace_id, started_at);

CREATE TABLE story_media_assets (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('image', 'video', 'audio')),
  name text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  mime_type text NOT NULL,
  bytes integer NOT NULL CHECK (bytes > 0),
  storage_key text NOT NULL,
  job_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, id, version),
  UNIQUE (workspace_id, project_id, job_id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id),
  FOREIGN KEY (workspace_id, project_id, job_id) REFERENCES story_generation_jobs (workspace_id, project_id, id)
);

COMMIT;
