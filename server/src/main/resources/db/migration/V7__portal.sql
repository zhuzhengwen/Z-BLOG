-- 门户化：图标网格首页 + 多用户空间
--
-- 在这之前，这个站是「一个博客」：首页就是文章列表，users 表虽然多行但
-- SecurityConfig 只放行 is_owner=true 那一行登录，其他人只是评论作者的姓名载体。
--
-- 现在改成「一个装了若干应用的门户」：
--   apps  —— 首页上的图标，每个图标是一个应用（博客、相册、外链、搭建页面、我的）
--   users —— 加上角色和审核状态，注册的人也能登录，各自有自己的空间
--   photos / pages —— 加 owner_id，内容归属到人
--
-- posts 不需要新字段：author_id 本来就 NOT NULL，它就是归属。


-- ── 1. 用户：角色与审核状态 ──────────────────────────────

-- 'owner'  站长，能进后台改站点配置
-- 'reader' 注册用户，只能管自己空间里的内容
--
-- is_owner 这个布尔列保留不动：GithubCompatController 的 /users/:login
-- 和文章作者展示都还在读它，role 是它的超集，两者由 UserService 一起维护。
ALTER TABLE users ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT 'reader';

-- 'active'   可登录
-- 'pending'  已注册待站长审核，登录会被拒并提示"等待审核"
-- 'rejected' 站长驳回，同样不能登录
--
-- 默认给 active 而不是 pending：这一列是后加的，存量行（评论作者）
-- 本来就没有密码、根本登不进来，把它们标成 pending 只会让审核列表里
-- 平白多出一堆历史评论者。审核只对「从注册接口进来的新账号」生效，
-- 那条路径在 AuthService 里显式写 pending。
ALTER TABLE users ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'active';

-- 注册时间已有 created_at；这里只补一个审核动作的记录，方便站长回溯
ALTER TABLE users ADD COLUMN reviewed_at TIMESTAMP(6);

UPDATE users SET role = 'owner' WHERE is_owner = TRUE;

-- 审核列表按状态过滤 + 按注册时间倒序
CREATE INDEX idx_users_status ON users (status, created_at DESC);


-- ── 2. 应用：首页图标网格 ────────────────────────────────

-- 和 menus 的区别，这两张表很容易搞混，写清楚：
--   menus 是【博客内部】的栏目导航（文章/图片/思考…），点了在博客里筛文章
--   apps  是【门户首页】的应用图标，点了离开门户进入某个应用
-- 换句话说 menus 属于 blog 这一个 app 的内部结构，层级低一层。
CREATE TABLE apps (
    id          BIGSERIAL PRIMARY KEY,

    -- 路由用的稳定标识，前台 /a/{app_key}；建后不改，改了旧链接就断
    app_key     VARCHAR(32)  NOT NULL UNIQUE,

    -- 图标下面显示的名字
    title       VARCHAR(64)  NOT NULL,

    -- 应用类型，决定「点了去哪、后台出哪个配置面板、config 里能放什么」。
    -- 类型的定义不在数据库里，而在前端 js/modules.js —— 门户渲染器和
    -- 后台配置面板共用同一份，和 blocks.js 是同一个套路，两边不会对不上。
    -- 内置：blog / photos / page / link / me
    module      VARCHAR(32)  NOT NULL,

    -- emoji、或 /uploads/... 图片地址，前端按是不是以 / 或 http 开头区分
    icon        VARCHAR(255) NOT NULL DEFAULT '',
    -- 十六进制且【不带 #】，与 labels.color、menus.color 同一约定
    color       VARCHAR(8)   NOT NULL DEFAULT '64748b',
    description VARCHAR(255),

    -- 该应用实例自己的配置，形状由 module 决定，服务端只当字符串存取
    config      TEXT         NOT NULL DEFAULT '{}',

    -- 谁能在门户上看到这个图标：
    --   'public' 所有人（默认）
    --   'user'   登录后才出现
    --   'owner'  只有站长看得到
    visibility  VARCHAR(16)  NOT NULL DEFAULT 'public',

    sort_order  INTEGER      NOT NULL DEFAULT 0,
    enabled     BOOLEAN      NOT NULL DEFAULT TRUE,

    created_at  TIMESTAMP(6) NOT NULL,
    updated_at  TIMESTAMP(6) NOT NULL
);

CREATE INDEX idx_apps_order ON apps (sort_order, id);

-- 预置三个：博客（就是现在这个站）、相册、我的。
-- sort_order 留出间隔，往中间插一个不必全表重排。
-- 「我的」固定 module='me'，AppService 不允许删除它 —— 删了就没有登录入口了。
INSERT INTO apps (app_key, title, module, icon, color, description, config, visibility, sort_order, enabled, created_at, updated_at) VALUES
    ('blog',   '博客', 'blog',   '📝', '2563eb', '文章与笔记', '{"perPage":10,"showSidebar":true}', 'public', 10, TRUE, now(), now()),
    ('photos', '相册', 'photos', '🖼️', '0ea5e9', '照片墙',     '{"columns":3}',                    'public', 20, TRUE, now(), now()),
    ('me',     '我的', 'me',     '👤', '64748b', '登录 / 注册', '{"allowRegister":true}',           'public', 90, TRUE, now(), now());


-- ── 3. 内容归属 ──────────────────────────────────────────

-- 可空：NULL 表示「站点公共内容」，也就是站长的空间。
-- 不设 NOT NULL 是因为迁移跑的时候库里未必已经有站长那一行 ——
-- 站长是 GithubMigrationRunner / SetPasswordRunner 建的，时机在这之后。
-- 查询侧统一按「站长空间 = owner_id IS NULL OR owner_id = 站长id」处理，
-- 见 OwnerScope。
ALTER TABLE photos ADD COLUMN owner_id BIGINT REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE pages  ADD COLUMN owner_id BIGINT REFERENCES users (id) ON DELETE CASCADE;

-- 存量内容全部归到站长名下（如果这会儿已经有站长了）
UPDATE photos SET owner_id = (SELECT id FROM users WHERE is_owner = TRUE ORDER BY id LIMIT 1);
UPDATE pages  SET owner_id = (SELECT id FROM users WHERE is_owner = TRUE ORDER BY id LIMIT 1);

CREATE INDEX idx_photos_owner ON photos (owner_id, sort_order, id);
CREATE INDEX idx_pages_owner  ON pages  (owner_id, id);

-- pages.slug 暂时【保持全局唯一】。
--
-- 「每人都能有自己的 home 页」需要把唯一性降到 (owner_id, slug)，但页面搭建器
-- 这一版仍然只有站长能用，降下来没有任何人受益，却要先 DROP 掉 V6 建的那个
-- 唯一约束 —— 而它的名字在 PostgreSQL 上是 pages_slug_key，在测试用的 H2 上
-- 是自动生成的，一句 SQL 覆盖不了两边。
-- owner_id 列先加上，等页面搭建器开放给注册用户时再连同唯一性一起改。
