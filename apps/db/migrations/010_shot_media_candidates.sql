BEGIN;

CREATE TABLE story_shot_media_candidates (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  episode_id text NOT NULL,
  board_id text NOT NULL,
  shot_index integer NOT NULL CHECK (shot_index >= 0 AND shot_index < 250),
  asset_id text NOT NULL,
  asset_version integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, asset_id, asset_version),
  FOREIGN KEY (workspace_id, project_id, episode_id, board_id) REFERENCES story_board_revisions (workspace_id, project_id, episode_id, id),
  FOREIGN KEY (workspace_id, project_id, asset_id, asset_version) REFERENCES story_media_assets (workspace_id, project_id, id, version)
);

CREATE INDEX story_shot_media_candidates_board ON story_shot_media_candidates (workspace_id, project_id, episode_id, board_id, shot_index);

COMMIT;
