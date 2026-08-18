-- 「我的」不再是一个应用
--
-- 门户上「我的」挪到了顶栏，和「登录」并排；图标网格里只放真正的功能应用。
-- 后台的应用列表同理 —— 站长在那儿看到的应该是「博客」「相册」这些他要管的东西，
-- 而不是一个点进去没有任何内容可管的登录入口。
--
-- 但它身上挂着两个配置（开不开放注册、注册页提示语），这两件事本来也不属于
-- 某个应用：账号是全站的，换个应用不会换一批用户。所以搬到 settings 里，
-- 成为站点级设置，后台在「站点」区管理。

-- 先把配置搬走，再删行，顺序不能反。
--
-- config 是 TEXT，这里不解析 JSON 而是做子串匹配：解析 JSON 的语法
-- PostgreSQL 和测试用的 H2 写法不一样，一句 SQL 覆盖不了两边。
-- 前端写这个字段用的是 JSON.stringify，不会有多余空格，匹配是可靠的；
-- 万一匹配不上，落到默认值 true（也就是开放注册），和迁移前的默认一致。
INSERT INTO settings (setting_key, setting_value, updated_at)
SELECT 'portal.allow_register',
       CASE WHEN config LIKE '%"allowRegister":false%' THEN 'false' ELSE 'true' END,
       now()
FROM apps WHERE module = 'me';

-- 提示语没搬：它存在 JSON 里，取出来同样要解析 JSON。这个字段是纯展示文案，
-- 站长在后台重填一次的成本远低于为它写两套方言 SQL。
INSERT INTO settings (setting_key, setting_value, updated_at)
VALUES ('portal.register_notice', '', now());

-- 站里一个 me 应用都没有时（比如全新安装还没跑过 V7 的种子），
-- 上面那条 SELECT 不会插入任何行，这里补一个默认值。
INSERT INTO settings (setting_key, setting_value, updated_at)
SELECT 'portal.allow_register', 'true', now()
WHERE NOT EXISTS (SELECT 1 FROM settings WHERE setting_key = 'portal.allow_register');

DELETE FROM apps WHERE module = 'me';
