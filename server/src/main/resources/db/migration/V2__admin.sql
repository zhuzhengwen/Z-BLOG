-- 后台管理所需的结构调整

-- 文章来源：
--   'github' = 由 --migrate 从 GitHub Issues 导入，迁移器可以覆盖它
--   'local'  = 在后台创建或编辑过，迁移器必须绕开，否则重跑迁移会冲掉你的修改
ALTER TABLE posts ADD COLUMN source VARCHAR(16) NOT NULL DEFAULT 'github';

CREATE INDEX idx_posts_source ON posts (source);
