-- 文章级别的「图片是否出现在相册」开关。
-- 默认 true：已有的文章图片继续出现在相册里，行为不变。
ALTER TABLE posts ADD COLUMN sync_photos BOOLEAN NOT NULL DEFAULT TRUE;
