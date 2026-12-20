BEGIN;

CREATE TABLE story_workspace_members (
  workspace_id text NOT NULL REFERENCES story_workspaces (id) ON DELETE RESTRICT,
  user_id text NOT NULL REFERENCES story_users (id) ON DELETE RESTRICT,
  role text NOT NULL CHECK (role IN ('owner', 'editor', 'reviewer', 'viewer')),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (workspace_id, user_id)
);

INSERT INTO story_workspace_members (workspace_id, user_id, role)
SELECT id, owner_id, 'owner' FROM story_workspaces WHERE owner_id IS NOT NULL;

ALTER TABLE story_sessions ADD COLUMN workspace_id text;
UPDATE story_sessions SET workspace_id = w.id FROM story_workspaces w WHERE w.owner_id = story_sessions.user_id;
DELETE FROM story_sessions WHERE workspace_id IS NULL;
ALTER TABLE story_sessions ALTER COLUMN workspace_id SET NOT NULL,
  ADD FOREIGN KEY (workspace_id, user_id) REFERENCES story_workspace_members (workspace_id, user_id);

ALTER TABLE story_audit_events DROP CONSTRAINT story_audit_events_workspace_id_actor_id_fkey,
  ADD FOREIGN KEY (workspace_id, actor_id) REFERENCES story_workspace_members (workspace_id, user_id);

ALTER TABLE story_workspaces ADD COLUMN media_daily_limit integer CHECK (media_daily_limit BETWEEN 1 AND 1000);

CREATE TABLE story_notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES story_workspaces (id),
  project_id text NOT NULL,
  event text NOT NULL,
  subject_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, project_id, event, subject_id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES story_projects (workspace_id, id)
);
CREATE TABLE story_notification_reads (
  notification_id bigint NOT NULL REFERENCES story_notifications (id),
  user_id text NOT NULL REFERENCES story_users (id),
  PRIMARY KEY (notification_id, user_id)
);

CREATE FUNCTION notify_story_result() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO story_notifications (workspace_id, project_id, event, subject_id)
  VALUES (NEW.workspace_id, NEW.project_id, TG_ARGV[0] || '.' || NEW.status, NEW.id)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER notify_generation AFTER UPDATE OF status ON story_generation_jobs
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('succeeded', 'failed', 'needs_review'))
  EXECUTE FUNCTION notify_story_result('generation');
CREATE TRIGGER notify_export AFTER UPDATE OF status ON story_exports
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('succeeded', 'failed'))
  EXECUTE FUNCTION notify_story_result('export');

COMMIT;
