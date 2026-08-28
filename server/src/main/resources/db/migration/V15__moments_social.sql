-- 朋友圈交互：背景墙 + 点赞
--
-- 背景墙（cover_url）挂在 users 上，每个人自己拥有一张，只有本人能改。
-- 点赞记在独立表里：(user_id, post_id) 组合唯一，用户只能对同一篇文章点赞一次；
-- 取消赞就是删行。评论沿用既有 comments 表 —— 那里已有 author + post + approved 字段，
-- 只是此前没有「登录用户直接发评论」的入口，本次通过 SocialController 补上，不动表结构。

ALTER TABLE users
    ADD COLUMN cover_url VARCHAR(512) NOT NULL DEFAULT '';

CREATE TABLE post_likes (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    post_id    BIGINT       NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    created_at TIMESTAMP(6) NOT NULL,
    CONSTRAINT uq_post_like_user_post UNIQUE (user_id, post_id)
);

-- 「这篇文章被谁点过赞」和「我给哪些文章点过赞」两个方向都要能快查
CREATE INDEX idx_post_likes_post ON post_likes (post_id);
CREATE INDEX idx_post_likes_user ON post_likes (user_id);
