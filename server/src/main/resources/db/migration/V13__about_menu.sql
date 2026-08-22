-- 「关于我」进菜单栏
--
-- 在这之前它是前端手工 append 的三个按钮（侧栏 / 顶栏 / 手机端各一个），
-- 内容取的是「随便哪一篇打了 about 标签的文章」。于是：
--   · 站长在后台菜单页看不到它，改不了名字、顺序、图标，也没法隐藏
--   · 标签必须精确写成英文 about，写「关于我」页面就是空的
--   · 存了两篇 about 时显示哪篇由排序决定，不由站长决定
--
-- 现在它和别的菜单一样是 menus 表里的一行，指向 V10 建的那个 about 页面
-- （V12 删「关于」应用时特意留下了页面，就是留给这一步的）。
-- 内容改到后台「站点 → 页面 → 关于」，用区块搭，标题和版式都归站长。

-- 页面兜底：V10 建过，但站长可能已经手动删掉了。菜单指向一个不存在的
-- 页面会是一句「页面不存在或还没发布」，那还不如把它补回来。
-- 内容与 V10 保持一致。
INSERT INTO pages (slug, title, description, layout, published, created_at, updated_at)
SELECT
    'about',
    '关于',
    '自我介绍。导航栏的「关于我」指向这里。',
    '[{"id":"a1","type":"profile-card","visible":true,"props":{"showAvatar":true,"showBio":true,"showMeta":true}},{"id":"a2","type":"markdown","visible":true,"props":{"width":"narrow","content":"## 关于我\n\n这段文字在后台「站点 → 页面 → 关于」里改。\n\n可以写你在做什么、怎么联系你，或者任何想让来客第一眼看到的东西。"}}]',
    TRUE,
    now(), now()
WHERE NOT EXISTS (SELECT 1 FROM pages WHERE slug = 'about');

-- 菜单本体。sort_order 70 接在音乐（60）后面，排最后。
-- WHERE NOT EXISTS：站长完全可能已经自己建过一条指向 about 的菜单，
-- 那就用他建的，别插第二条出来（导航上会出现两个「关于我」）。
INSERT INTO menus (title, kind, target, icon, color, description, sort_order, visible)
SELECT '关于我', 'page', 'about', '👤', '8b5cf6', '我是谁、在做什么', 70, TRUE
WHERE NOT EXISTS (SELECT 1 FROM menus WHERE kind = 'page' AND target = 'about');
