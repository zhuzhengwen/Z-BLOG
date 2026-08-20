-- 门户改成 GitHub 主页那种版式之后，预置第三个应用：「关于」
--
-- 门户左栏放个人信息，右栏放应用卡片。三个应用是一组完整的自我介绍：
--   博客 —— 写了什么
--   相册 —— 拍了什么（照片来自文章里的图 + 后台上传，是博客的另一种展示）
--   关于 —— 我是谁
--
-- 「关于」用的是已有的 page 模块，正文由页面搭建器编辑，所以这里
-- 要连页面一起建 —— 只建应用的话，图标点进去是一个 404。
--
-- 用 WHERE NOT EXISTS 而不是无条件 INSERT：这两个 slug/app_key 站长
-- 完全可能已经自己建过，撞上唯一约束会让整个升级失败。

INSERT INTO pages (slug, title, description, layout, published, created_at, updated_at)
SELECT
    'about',
    '关于',
    '自我介绍。门户上的「关于」应用指向这里。',
    '[{"id":"a1","type":"profile-card","visible":true,"props":{"showAvatar":true,"showBio":true,"showMeta":true}},{"id":"a2","type":"markdown","visible":true,"props":{"width":"narrow","content":"## 关于我\n\n这段文字在后台「站点 → 页面 → 关于」里改。\n\n可以写你在做什么、怎么联系你，或者任何想让来客第一眼看到的东西。"}}]',
    TRUE,
    now(), now()
WHERE NOT EXISTS (SELECT 1 FROM pages WHERE slug = 'about');

INSERT INTO apps (app_key, title, module, icon, color, description, config, visibility, sort_order, enabled, created_at, updated_at)
SELECT 'about', '关于', 'page', 'user', '8b5cf6', '我是谁、在做什么', '{"slug":"about"}', 'public', 30, TRUE, now(), now()
WHERE NOT EXISTS (SELECT 1 FROM apps WHERE app_key = 'about');

-- 顺手把预置那两个应用的介绍写清楚一点：GitHub 版式的卡片上，
-- 描述那一行是有位置的，V7 里那句「文章与笔记」原本是给图标 tooltip 用的。
UPDATE apps SET description = '文章、笔记与随手记的东西'
 WHERE app_key = 'blog'   AND description = '文章与笔记';
UPDATE apps SET description = '文章里的图和后台上传的照片'
 WHERE app_key = 'photos' AND description = '照片墙';
