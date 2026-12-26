BEGIN;

-- 用户提交技能进入待审核态：原 story_skills 只有种子技能（默认 approved）。
-- 本迁移补 status 列，让「New Skill 提交」成为真实落库记录而不是前端提示。
ALTER TABLE story_skills ADD COLUMN status text NOT NULL DEFAULT 'approved'
  CHECK (status IN ('approved', 'pending'));
CREATE INDEX story_skills_status ON story_skills (workspace_id, status, sort_order, id);

COMMIT;
