-- 评论支持回复：parent_id 指向被回复的那条评论（NULL = 顶层评论）。
--
-- 只存一层直接引用：「回复的回复」也指向被回复的那条，前端展示时把整串
-- 挂回顶层评论下平铺成一层（微信朋友圈的做法），不递归展开。
-- ON DELETE CASCADE：顶层评论删掉时，下面的回复一并消失。
ALTER TABLE comments
    ADD COLUMN parent_id BIGINT REFERENCES comments (id) ON DELETE CASCADE;

CREATE INDEX idx_comments_parent ON comments (parent_id);
