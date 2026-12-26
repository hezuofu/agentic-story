BEGIN;

ALTER TABLE story_model_profiles ADD FOREIGN KEY (id, current_version)
  REFERENCES story_model_profile_versions (profile_id, version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE story_projects DROP COLUMN image_profile_id, DROP COLUMN video_profile_id;

ALTER TABLE story_generation_quotes ADD COLUMN requested_by text REFERENCES story_users(id);
CREATE TABLE story_generation_quote_items (
  workspace_id text NOT NULL,
  project_id text NOT NULL,
  quote_id text NOT NULL,
  shot_index integer NOT NULL CHECK (shot_index >= 0),
  kind text NOT NULL CHECK (kind IN ('image', 'video', 'audio')),
  model_id text NOT NULL,
  model_version integer NOT NULL,
  provider text NOT NULL,
  provider_model_id text NOT NULL,
  prompt text NOT NULL,
  aspect_ratio text NOT NULL,
  shot_seconds double precision NOT NULL CHECK (shot_seconds > 0),
  references_json jsonb NOT NULL,
  unit_credits integer NOT NULL CHECK (unit_credits > 0),
  PRIMARY KEY (workspace_id, project_id, quote_id, shot_index, kind),
  FOREIGN KEY (workspace_id, project_id, quote_id) REFERENCES story_generation_quotes (workspace_id, project_id, id),
  FOREIGN KEY (model_id, model_version) REFERENCES story_model_profile_versions (profile_id, version)
);
UPDATE story_generation_quotes SET state = 'expired' WHERE state = 'pending';
ALTER TABLE story_generation_jobs ADD COLUMN model_id text, ADD COLUMN model_version integer,
  ADD FOREIGN KEY (model_id, model_version) REFERENCES story_model_profile_versions (profile_id, version) MATCH FULL;

ALTER TABLE story_credit_orders ADD COLUMN package_id text,
  ADD FOREIGN KEY (workspace_id, package_id) REFERENCES story_credit_packages (workspace_id, id);
ALTER TABLE story_credit_ledger ADD COLUMN order_id text, ADD COLUMN batch_project_id text, ADD COLUMN batch_id text,
  ADD FOREIGN KEY (workspace_id, order_id) REFERENCES story_credit_orders (workspace_id, id),
  ADD FOREIGN KEY (workspace_id, batch_project_id, batch_id) REFERENCES story_generation_batches (workspace_id, project_id, id),
  ADD CHECK ((batch_project_id IS NULL) = (batch_id IS NULL)),
  ADD CHECK (order_id IS NULL OR batch_id IS NULL),
  ADD UNIQUE (workspace_id, order_id), ADD UNIQUE (workspace_id, batch_project_id, batch_id);

-- Retain legacy entries and reconcile the balance at the upgrade boundary.
INSERT INTO story_credit_ledger (workspace_id, id, title, delta, balance)
SELECT w.id, 'ledger-migration-opening', 'Opening balance', w.credit_balance, w.credit_balance
FROM story_workspaces w WHERE NOT EXISTS (SELECT 1 FROM story_credit_ledger l WHERE l.workspace_id = w.id);
INSERT INTO story_credit_ledger (workspace_id, id, title, delta, balance)
SELECT w.id, 'ledger-migration-reconciliation', 'Legacy balance reconciliation',
  w.credit_balance - SUM(l.delta), w.credit_balance
FROM story_workspaces w JOIN story_credit_ledger l ON l.workspace_id = w.id
GROUP BY w.id, w.credit_balance HAVING SUM(l.delta) <> w.credit_balance;

COMMIT;
