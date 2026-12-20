BEGIN;

CREATE TABLE story_timelines (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  episode_id text NOT NULL,
  id text NOT NULL,
  parent_id text,
  tracks jsonb NOT NULL CHECK (jsonb_typeof(tracks) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, episode_id, id),
  FOREIGN KEY (workspace_id, project_id, episode_id) REFERENCES story_episodes (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id, episode_id, parent_id) REFERENCES story_timelines (workspace_id, project_id, episode_id, id)
);

ALTER TABLE story_episodes ADD COLUMN current_timeline text,
  ADD FOREIGN KEY (workspace_id, project_id, id, current_timeline) REFERENCES story_timelines (workspace_id, project_id, episode_id, id);

CREATE TABLE story_timeline_media_refs (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  episode_id text NOT NULL,
  timeline_id text NOT NULL,
  asset_id text NOT NULL,
  asset_version integer NOT NULL,
  PRIMARY KEY (workspace_id, project_id, episode_id, timeline_id, asset_id, asset_version),
  FOREIGN KEY (workspace_id, project_id, episode_id, timeline_id) REFERENCES story_timelines (workspace_id, project_id, episode_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (workspace_id, project_id, asset_id, asset_version) REFERENCES story_media_assets (workspace_id, project_id, id, version) ON DELETE RESTRICT
);

CREATE TABLE story_exports (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  episode_id text NOT NULL,
  id text NOT NULL,
  timeline_id text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('preview', 'final')),
  width integer NOT NULL CHECK (width IN (360, 720)),
  height integer NOT NULL CHECK (height IN (640, 1280)),
  fps integer NOT NULL CHECK (fps = 30),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  lease text,
  lease_until timestamptz,
  storage_key text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, episode_id, id),
  UNIQUE (workspace_id, project_id, episode_id, timeline_id, mode),
  FOREIGN KEY (workspace_id, project_id, episode_id, timeline_id) REFERENCES story_timelines (workspace_id, project_id, episode_id, id) ON DELETE RESTRICT,
  CHECK ((lease IS NULL) = (lease_until IS NULL)),
  CHECK ((status = 'succeeded') = (storage_key IS NOT NULL))
);

CREATE INDEX story_exports_dispatch ON story_exports (status, created_at);

COMMIT;
