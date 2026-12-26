BEGIN;

-- 画布公开状态：Public Canvas 开关持久化（公开画布可在社区页获得曝光）
ALTER TABLE story_canvases ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false;

COMMIT;
