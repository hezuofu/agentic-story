BEGIN;

ALTER TABLE story_projects
  ADD COLUMN visual_style text NOT NULL DEFAULT 'cinematic',
  ADD COLUMN featured boolean NOT NULL DEFAULT false,
  ADD COLUMN aspect_ratio text NOT NULL DEFAULT '9:16' CHECK (aspect_ratio IN ('9:16', '16:9', '1:1')),
  ADD COLUMN planned_episodes integer NOT NULL DEFAULT 1 CHECK (planned_episodes BETWEEN 1 AND 100);

ALTER TABLE story_revisions ADD COLUMN episode_id text,
  ADD CHECK (episode_id IS NULL OR kind = 'script'),
  ADD FOREIGN KEY (workspace_id, project_id, episode_id) REFERENCES story_episodes (workspace_id, project_id, id),
  ADD UNIQUE (workspace_id, project_id, episode_id, id);

ALTER TABLE story_episodes ADD COLUMN current_script text,
  ADD FOREIGN KEY (workspace_id, project_id, id, current_script)
    REFERENCES story_revisions (workspace_id, project_id, episode_id, id);

CREATE TABLE story_entity_media (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  entity_id text NOT NULL,
  asset_id text NOT NULL,
  asset_version integer NOT NULL,
  adopted boolean NOT NULL DEFAULT false,
  PRIMARY KEY (workspace_id, project_id, entity_id, asset_id, asset_version),
  FOREIGN KEY (workspace_id, project_id, entity_id) REFERENCES story_production_entities (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id, asset_id, asset_version) REFERENCES story_media_assets (workspace_id, project_id, id, version)
);

CREATE UNIQUE INDEX story_entity_media_adoption ON story_entity_media (workspace_id, project_id, entity_id) WHERE adopted;

CREATE TABLE story_shot_media (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  episode_id text NOT NULL,
  board_id text NOT NULL,
  shot_index integer NOT NULL CHECK (shot_index >= 0),
  kind text NOT NULL CHECK (kind IN ('image', 'video', 'audio')),
  asset_id text NOT NULL,
  asset_version integer NOT NULL,
  PRIMARY KEY (workspace_id, project_id, episode_id, board_id, shot_index, kind),
  FOREIGN KEY (workspace_id, project_id, episode_id, board_id) REFERENCES story_board_revisions (workspace_id, project_id, episode_id, id),
  FOREIGN KEY (workspace_id, project_id, asset_id, asset_version) REFERENCES story_media_assets (workspace_id, project_id, id, version)
);

ALTER TABLE story_generation_jobs ADD COLUMN references_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN aspect_ratio text,
  ADD COLUMN shot_seconds double precision;

CREATE INDEX story_jobs_board ON story_generation_jobs (workspace_id, project_id, episode_id, board_id, shot_index);

ALTER TABLE story_exports DROP CONSTRAINT story_exports_width_check, DROP CONSTRAINT story_exports_height_check,
  ADD CONSTRAINT story_exports_dimensions_check CHECK (
    (mode = 'preview' AND (width, height) IN ((360, 640), (640, 360), (360, 360))) OR
    (mode = 'final' AND (width, height) IN ((720, 1280), (1280, 720), (720, 720)))
  );

COMMIT;
