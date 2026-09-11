-- 给标签加归属人。
--
-- 标签仍是全站共用的词表：name 全局唯一，任何作者都能「填了就建」并把已存在的
-- 标签挂到自己的文章上（见 AdminService#apply 的注释）。owner_id 只决定「谁能改
-- 这个标签的名字/颜色/描述、谁能删」——创建者本人与站长可改，别人只能用不能改。
--
-- 历史标签没有创建者，回填到站长名下，交站长统一管理。回填用子查询取 is_owner 的
-- 那一行；若此刻库里还没有站长（全新库由 SetPasswordRunner 在 Flyway 之后才建，
-- 语义同 photos/music 的 owner_id 迁移），子查询为 NULL，留作无主，站长仍能在
-- 后台看到并管理（list() 是全站视图）。用户被删时归属回落为无主（SET NULL），
-- 标签本身与它挂着的文章都保留。
ALTER TABLE labels ADD COLUMN owner_id BIGINT;

ALTER TABLE labels
    ADD CONSTRAINT fk_labels_owner FOREIGN KEY (owner_id)
    REFERENCES users (id) ON DELETE SET NULL;

UPDATE labels
   SET owner_id = (SELECT id FROM users WHERE is_owner = TRUE ORDER BY id LIMIT 1)
 WHERE owner_id IS NULL;

CREATE INDEX idx_labels_owner ON labels (owner_id);
