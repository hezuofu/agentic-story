BEGIN;

CREATE TABLE story_skill_versions (
  workspace_id text NOT NULL,
  skill_id text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  description text NOT NULL,
  tag text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, skill_id, version),
  FOREIGN KEY (workspace_id, skill_id) REFERENCES story_skills (workspace_id, id)
);
INSERT INTO story_skill_versions (workspace_id, skill_id, version, description, tag, created_at)
SELECT workspace_id,id,1,description,tag,created_at FROM story_skills;
ALTER TABLE story_skills ADD COLUMN active_version integer,
  ADD FOREIGN KEY (workspace_id,id,active_version) REFERENCES story_skill_versions (workspace_id,skill_id,version);
ALTER TABLE story_skills DROP CONSTRAINT story_skills_status_check,
  ADD CHECK (status IN ('approved','pending','rejected'));
UPDATE story_skills SET active_version = 1 WHERE status = 'approved';
ALTER TABLE story_skill_reviews DROP CONSTRAINT story_skill_reviews_pkey;
ALTER TABLE story_skill_reviews ALTER COLUMN project_id DROP NOT NULL, ADD PRIMARY KEY (workspace_id,id),
  ADD COLUMN skill_id text, ADD COLUMN skill_version integer,
  ADD CHECK ((skill_id IS NULL) = (skill_version IS NULL)),
  ADD FOREIGN KEY (workspace_id,skill_id,skill_version) REFERENCES story_skill_versions (workspace_id,skill_id,version);
CREATE UNIQUE INDEX story_skill_reviews_pending_version ON story_skill_reviews (workspace_id,skill_id,skill_version)
WHERE state = 'pending' AND skill_id IS NOT NULL;
INSERT INTO story_skill_reviews (workspace_id,id,name,submitted_by,skill_id,skill_version)
SELECT s.workspace_id,'catalog-' || s.id,s.name,w.owner_id,s.id,1 FROM story_skills s
JOIN story_workspaces w ON w.id = s.workspace_id WHERE s.status = 'pending' AND w.owner_id IS NOT NULL;

CREATE TABLE story_skill_favorites (
  workspace_id text NOT NULL, user_id text NOT NULL, skill_id text NOT NULL,
  PRIMARY KEY (workspace_id,user_id,skill_id),
  FOREIGN KEY (workspace_id,user_id) REFERENCES story_workspace_members (workspace_id,user_id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id,skill_id) REFERENCES story_skills (workspace_id,id)
);
INSERT INTO story_skill_favorites (workspace_id,user_id,skill_id)
SELECT s.workspace_id,w.owner_id,s.id FROM story_skills s JOIN story_workspaces w ON w.id = s.workspace_id
JOIN story_workspace_members m ON (m.workspace_id,m.user_id) = (w.id,w.owner_id) WHERE s.favorite;
ALTER TABLE story_skills DROP COLUMN favorite, DROP COLUMN description, DROP COLUMN tag;

ALTER TABLE story_showcase_works ADD COLUMN submission_id text,
  ADD UNIQUE (workspace_id,submission_id),
  ADD FOREIGN KEY (workspace_id,submission_id) REFERENCES story_showcase_submissions (workspace_id,id),
  ADD FOREIGN KEY (workspace_id,source_project_id) REFERENCES story_projects (workspace_id,id) NOT VALID;
UPDATE story_showcase_works w SET submission_id = s.id FROM story_showcase_submissions s
WHERE w.workspace_id = s.workspace_id AND w.id = 'w-' || left(s.id,8) AND s.status = 'approved';

ALTER TABLE story_canvases ADD COLUMN archived_at timestamptz;
CREATE TABLE story_canvas_revisions (
  workspace_id text NOT NULL, project_id text NOT NULL, canvas_id text NOT NULL, revision integer NOT NULL,
  nodes_json jsonb NOT NULL, edges_json jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id,project_id,canvas_id,revision),
  FOREIGN KEY (workspace_id,project_id,canvas_id) REFERENCES story_canvases (workspace_id,project_id,id)
);
INSERT INTO story_canvas_revisions (workspace_id,project_id,canvas_id,revision,nodes_json,edges_json,created_at)
SELECT workspace_id,project_id,id,revision,nodes_json,edges_json,updated_at FROM story_canvases;
CREATE FUNCTION story_record_canvas_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO story_canvas_revisions (workspace_id,project_id,canvas_id,revision,nodes_json,edges_json)
  VALUES (NEW.workspace_id,NEW.project_id,NEW.id,NEW.revision,NEW.nodes_json,NEW.edges_json);
  RETURN NEW;
END;
$$;
CREATE TRIGGER story_canvas_revision_history AFTER INSERT OR UPDATE OF revision ON story_canvases
FOR EACH ROW EXECUTE FUNCTION story_record_canvas_revision();

CREATE TABLE story_canvas_run_batches (
  workspace_id text NOT NULL, project_id text NOT NULL, canvas_id text NOT NULL, id text NOT NULL,
  revision integer NOT NULL, target_node text, requested_by text NOT NULL REFERENCES story_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id,project_id,canvas_id,id),
  FOREIGN KEY (workspace_id,project_id,canvas_id,revision) REFERENCES story_canvas_revisions (workspace_id,project_id,canvas_id,revision)
);
ALTER TABLE story_canvas_runs ADD COLUMN run_batch_id text,
  ADD FOREIGN KEY (workspace_id,project_id,canvas_id,run_batch_id) REFERENCES story_canvas_run_batches (workspace_id,project_id,canvas_id,id);
ALTER TABLE story_canvas_runs ADD UNIQUE (workspace_id,project_id,canvas_id,node_id,take_no);

COMMIT;
