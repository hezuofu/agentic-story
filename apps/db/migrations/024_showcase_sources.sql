BEGIN;

ALTER TABLE story_showcase_submissions
  ADD COLUMN source_project_id text,
  ADD COLUMN source_episode_id text,
  ADD COLUMN source_export_id text,
  ADD CHECK ((source_episode_id IS NULL) = (source_export_id IS NULL)),
  ADD CHECK (source_export_id IS NULL OR source_project_id IS NOT NULL),
  ADD FOREIGN KEY (workspace_id,source_project_id) REFERENCES story_projects (workspace_id,id),
  ADD FOREIGN KEY (workspace_id,source_project_id,source_episode_id,source_export_id)
    REFERENCES story_exports (workspace_id,project_id,episode_id,id);

COMMIT;
