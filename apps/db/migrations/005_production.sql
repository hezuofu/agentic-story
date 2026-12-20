BEGIN;

CREATE TABLE story_episodes (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  number integer NOT NULL CHECK (number > 0),
  title text NOT NULL,
  PRIMARY KEY (workspace_id, project_id, id),
  UNIQUE (workspace_id, project_id, number),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id)
);

CREATE TABLE story_production_entities (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('character', 'location', 'prop', 'look')),
  name text NOT NULL,
  description text NOT NULL,
  PRIMARY KEY (workspace_id, project_id, id),
  UNIQUE (workspace_id, project_id, kind, name),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id)
);

CREATE TABLE story_board_revisions (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  episode_id text NOT NULL,
  id text NOT NULL,
  script_revision text NOT NULL,
  script_kind text GENERATED ALWAYS AS ('script') STORED,
  parent_id text,
  scenes jsonb NOT NULL CHECK (jsonb_typeof(scenes) = 'array' AND jsonb_array_length(scenes) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, episode_id, id),
  FOREIGN KEY (workspace_id, project_id, episode_id) REFERENCES story_episodes (workspace_id, project_id, id),
  FOREIGN KEY (workspace_id, project_id, script_kind, script_revision) REFERENCES story_revisions (workspace_id, project_id, kind, id),
  FOREIGN KEY (workspace_id, project_id, episode_id, parent_id) REFERENCES story_board_revisions (workspace_id, project_id, episode_id, id)
);

CREATE TABLE story_board_entity_refs (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  episode_id text NOT NULL,
  revision_id text NOT NULL,
  entity_id text NOT NULL,
  PRIMARY KEY (workspace_id, project_id, episode_id, revision_id, entity_id),
  FOREIGN KEY (workspace_id, project_id, episode_id, revision_id) REFERENCES story_board_revisions (workspace_id, project_id, episode_id, id),
  FOREIGN KEY (workspace_id, project_id, entity_id) REFERENCES story_production_entities (workspace_id, project_id, id)
);

ALTER TABLE story_episodes ADD COLUMN adopted_board text,
  ADD FOREIGN KEY (workspace_id, project_id, id, adopted_board) REFERENCES story_board_revisions (workspace_id, project_id, episode_id, id);

COMMIT;
