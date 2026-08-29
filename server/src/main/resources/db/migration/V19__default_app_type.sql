-- 预置默认的「应用」类型，并把存量应用归进去。
--
-- 类型对站长呈现为一个现成的词表项：博客、相册这些老应用默认就是「应用」
-- 类型，门户上第一组显示「应用」标题 + 博客/相册图标，之后才是站长自建的
-- 类型（好友链接、导航链接……）各自的组。没有归类的应用（删类型后被置空、
-- 或保存时没选）垫在最后，不带标题 —— 那是兜底，不是常态。
INSERT INTO app_categories (title, sort_order) VALUES ('应用', 10);

UPDATE apps
   SET category_id = (SELECT id FROM app_categories WHERE title = '应用')
 WHERE category_id IS NULL;
