-- 门户图标从 emoji 换成单色线性图标
--
-- V7 预置的三个应用用的是 emoji。emoji 的长相由系统字体决定 —— 同一个站在
-- Windows、macOS、安卓上是三种风格，粗细和留白都不一样，几个图标拼在一起
-- 像一面贴纸墙。改成 js/icons.js 里那套统一线宽的描边图标，颜色由 CSS 继承，
-- 亮暗模式和各应用主色都能自动跟着变。
--
-- icon 列的语义因此扩了一档，现在按这个顺序解析（见 portal.js#iconHtml）：
--   以 / 或 http 开头  → 当图片地址
--   命中 icons.js 的名字 → 渲染那个 SVG
--   其它              → 原样输出，也就是 emoji
-- 老数据里的 emoji 一个都不会坏，只是不再是默认。
--
-- 单独开一个版本而不是改 V7：V7 已经在跑着的库上应用过了，
-- 改它的内容会让 Flyway 的校验和对不上，启动直接失败。

UPDATE apps SET icon = 'note'  WHERE app_key = 'blog'   AND icon = '📝';
UPDATE apps SET icon = 'image' WHERE app_key = 'photos' AND icon = '🖼️';
UPDATE apps SET icon = 'user'  WHERE app_key = 'me'     AND icon = '👤';
