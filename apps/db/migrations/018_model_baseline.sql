BEGIN;

-- 项目级模型基线：允许用户选择生成基线（图/视频模型组合），随能力注册表扩展
ALTER TABLE story_projects
  ADD COLUMN IF NOT EXISTS model_baseline TEXT NOT NULL DEFAULT 'Seedance 2.5 / Kling 2.1';

COMMIT;
