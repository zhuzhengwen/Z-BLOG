-- 站点公告：站长发一条，前台博客顶部横幅和 App 朋友圈顶部卡片各显示最新的一条。
--
-- 只有站长能写（接口在 /api/admin/announcements，权限同其它站点级设置），
-- 读是公开的：/api/site/announcement 不需要登录，游客也看得到。
--
-- active 是「这条现在还挂着吗」：下架不等于删除 —— 过期的公告留着有据可查，
-- 站长哪天想重新挂出来也只是把开关拨回去。前台只取 active 的最新一条。
CREATE TABLE announcements (
    id         BIGSERIAL PRIMARY KEY,
    title      VARCHAR(255) NOT NULL DEFAULT '',
    -- 正文按纯文本处理：公告就一两句话，用不着 Markdown，也免了前台再过一遍消毒
    body       VARCHAR(2000) NOT NULL DEFAULT '',
    active     BOOLEAN      NOT NULL DEFAULT TRUE,
    author_id  BIGINT       REFERENCES users (id) ON DELETE SET NULL,
    created_at TIMESTAMP(6) NOT NULL,
    updated_at TIMESTAMP(6) NOT NULL
);

-- 前台每次只查「active 的最新一条」，这个索引正好够用
CREATE INDEX idx_announcement_active ON announcements (active, created_at DESC);
