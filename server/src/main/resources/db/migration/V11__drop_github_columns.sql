-- 去掉 posts 表上两个只为 GitHub 存在的列
--
-- source ('github' / 'local')：当年 --migrate 会把 Issues 导进来，这一列
--   用来标记「哪些行是导入的、重跑迁移可以覆盖」。迁移器已经删了，
--   库里的内容只有一个来源，这一列恒等于 'local'。
--
-- html_url：Issue 在 GitHub 上的地址，详情页那个「在 GitHub 查看」链接用。
--   自建之后它被填成站内地址，也就是「本页自己的 URL」—— 一个链接指向
--   它所在的这一页，没有任何意义。
--
-- users.html_url 【保留】：那是站长自己填的个人主页地址（可以是任何网站），
-- 不是 GitHub 的东西，门户侧栏还在显示它。

ALTER TABLE posts DROP COLUMN source;
ALTER TABLE posts DROP COLUMN html_url;
