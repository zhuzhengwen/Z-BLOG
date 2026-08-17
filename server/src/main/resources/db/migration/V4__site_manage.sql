-- 后台可自定义的站点内容：菜单、相册
--
-- 在这之前，导航菜单写死在前端 config.js 的 categories 里，相册靠扫描
-- 带 image 标签的文章正文提图。两者都改不动 —— 站长要加一个栏目就得改代码重新部署。
-- 这里把它们落到库里，后台改完前台立刻生效。
--
-- 标签和个人信息不需要新表：labels 表已经有 name/color/description，
-- 站长信息就是 users 里 is_owner 的那一行，后台直接改现有行即可。

CREATE TABLE menus (
    id          BIGSERIAL PRIMARY KEY,
    -- 导航上显示的文字
    title       VARCHAR(64)  NOT NULL,
    -- 'label' = 按标签筛文章（value 存标签名，等价于原 categories）
    -- 'link'  = 外链或站内页面（value 存 URL）
    kind        VARCHAR(16)  NOT NULL DEFAULT 'label',
    target      VARCHAR(255) NOT NULL DEFAULT '',
    -- emoji 或任意短字符，前端原样渲染
    icon        VARCHAR(32)  NOT NULL DEFAULT '',
    -- 十六进制且【不带 #】，与 labels.color 保持同一约定
    color       VARCHAR(8)   NOT NULL DEFAULT '64748b',
    description VARCHAR(255),
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    visible     BOOLEAN      NOT NULL DEFAULT TRUE
);

CREATE INDEX idx_menus_order ON menus (sort_order, id);

CREATE TABLE photos (
    id          BIGSERIAL PRIMARY KEY,
    -- /uploads/... 相对地址，或站外图片的完整 URL
    url         VARCHAR(512) NOT NULL,
    title       VARCHAR(255) NOT NULL DEFAULT '',
    -- 相册名，空字符串归入"未分组"
    album       VARCHAR(64)  NOT NULL DEFAULT '',
    description VARCHAR(512),
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    -- 拍摄时间，留空则前台按 created_at 排
    taken_at    TIMESTAMP(6),
    created_at  TIMESTAMP(6) NOT NULL
);

CREATE INDEX idx_photos_album ON photos (album, sort_order, id);
CREATE INDEX idx_photos_created ON photos (created_at DESC);

-- 预置原来 config.js 里那六个分类，升级后导航保持原样，
-- 站长再按需增删。sort_order 留出间隔，往中间插一项不必全表重排。
INSERT INTO menus (title, kind, target, icon, color, description, sort_order, visible) VALUES
    ('文章', 'label', 'article', '📝', '28a745', '长篇文章与教程',  10, TRUE),
    ('图片', 'label', 'image',   '🖼️', '0969da', '图片与摄影作品',  20, TRUE),
    ('思考', 'label', 'think',   '💡', 'd73a49', '思考与随想',      30, TRUE),
    ('笔记', 'label', 'note',    '📌', '6f42c1', '随记与短笔记',    40, TRUE),
    ('链接', 'label', 'link',    '🔗', 'e36209', '收藏的链接',      50, TRUE),
    ('音乐', 'label', 'music',   '🎵', 'ec4899', '背景音乐歌单',    60, TRUE);
