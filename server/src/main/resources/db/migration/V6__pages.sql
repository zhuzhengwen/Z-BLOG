-- 可搭建的页面
--
-- 在这之前，首页长什么样、栏目页有哪些板块，全写死在 js/app.js 的模板字符串里。
-- 想在首页加一段公告、把照片墙挪到文章列表上面，都得改代码重新部署。
--
-- 这张表把「页面由哪些区块按什么顺序组成、每个区块什么参数」存成 JSON，
-- 前台按 JSON 渲染，后台拖着改。区块类型的定义（有哪些字段、怎么渲染）
-- 不在数据库里，而在 js/blocks.js —— 前台渲染器和后台属性面板共用同一份，
-- 两边永远不会对不上。
CREATE TABLE pages (
    id          BIGSERIAL PRIMARY KEY,
    -- 路由用：前台 #/p/{slug}；'home' 是保留 slug，命中它就接管首页
    slug        VARCHAR(64)  NOT NULL UNIQUE,
    title       VARCHAR(128) NOT NULL,
    description VARCHAR(255),
    -- 区块树：[{ id, type, props: {...}, visible }]
    layout      TEXT         NOT NULL DEFAULT '[]',
    -- 未发布的页面只有后台看得到，前台按老逻辑走
    published   BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMP(6) NOT NULL,
    updated_at  TIMESTAMP(6) NOT NULL
);

-- 预置一份首页草稿：区块和现在的首页大致对应（欢迎区 + 文章列表），
-- 但【不发布】—— 升级后前台一切照旧，站长进后台看到这份草稿，
-- 改顺手了再点发布，首页才交给搭建器接管。
INSERT INTO pages (slug, title, description, layout, published, created_at, updated_at) VALUES (
    'home',
    '首页',
    '站点首页。发布后接管前台首页，未发布时前台仍按原来的文章列表渲染。',
    '[{"id":"b1","type":"hero","visible":true,"props":{"title":"Z-BLOG","subtitle":"记录与分享","align":"center","height":"medium"}},{"id":"b2","type":"post-list","visible":true,"props":{"source":"all","limit":10,"layout":"card","showPager":true}}]',
    FALSE,
    now(), now()
);
