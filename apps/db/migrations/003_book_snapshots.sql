BEGIN;

ALTER TABLE books ADD COLUMN current_book_version_id text,
  ADD FOREIGN KEY (id, current_book_version_id) REFERENCES book_versions (book_id, id) ON DELETE RESTRICT;

ALTER TABLE book_chapter_versions ADD UNIQUE (book_id, book_version_id, chapter_id, id);
ALTER TABLE story_projects ADD UNIQUE (workspace_id, id, book_id, source_book_version_id);

CREATE TABLE adaptation_source_snapshots (
  workspace_id text NOT NULL,
  project_id text PRIMARY KEY,
  book_id text NOT NULL,
  book_version_id text NOT NULL,
  request_key uuid NOT NULL,
  project_name text NOT NULL,
  book_title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, request_key),
  UNIQUE (project_id, book_id, book_version_id),
  FOREIGN KEY (workspace_id, project_id, book_id, book_version_id)
    REFERENCES story_projects (workspace_id, id, book_id, source_book_version_id) ON DELETE RESTRICT,
  FOREIGN KEY (book_id, book_version_id) REFERENCES book_versions (book_id, id) ON DELETE RESTRICT
);

CREATE TABLE adaptation_source_chapters (
  project_id text NOT NULL,
  book_id text NOT NULL,
  book_version_id text NOT NULL,
  chapter_id text NOT NULL,
  chapter_version_id text NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  title text NOT NULL,
  content_text text NOT NULL,
  PRIMARY KEY (project_id, chapter_id),
  UNIQUE (project_id, position),
  FOREIGN KEY (project_id, book_id, book_version_id)
    REFERENCES adaptation_source_snapshots (project_id, book_id, book_version_id) ON DELETE RESTRICT,
  FOREIGN KEY (book_id, book_version_id, chapter_id, chapter_version_id)
    REFERENCES book_chapter_versions (book_id, book_version_id, chapter_id, id) ON DELETE RESTRICT
);

CREATE FUNCTION prevent_snapshot_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Adaptation sources are immutable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER immutable_snapshot BEFORE UPDATE OR DELETE ON adaptation_source_snapshots
  FOR EACH ROW EXECUTE FUNCTION prevent_snapshot_rewrite();
CREATE TRIGGER immutable_snapshot_chapter BEFORE UPDATE OR DELETE ON adaptation_source_chapters
  FOR EACH ROW EXECUTE FUNCTION prevent_snapshot_rewrite();

COMMIT;
