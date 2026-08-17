-- 文章与菜单的直接归属关系
--
-- 在这之前，「一篇文章出现在哪个菜单下」完全由标签推导：菜单绑一个标签名，
-- 文章带上那个标签就会出现。够用，但绑死了两件本不相干的事 ——
-- 想把某篇文章挂到「随笔」菜单下，就必须给它打上「随笔」标签，
-- 哪怕这个标签在文章页上显示出来毫无意义。
--
-- 这张表让归属可以单独指定。查询是【并集】语义：
--   文章显示在某菜单下  =  显式挂在该菜单  OR  带有该菜单绑定的标签
-- 所以老文章一篇都不会掉出来，新加的显式归属只是额外的一条路径。
CREATE TABLE post_menus (
    post_id BIGINT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    menu_id BIGINT NOT NULL REFERENCES menus (id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, menu_id)
);

-- 按菜单查文章要走这个方向
CREATE INDEX idx_post_menus_menu ON post_menus (menu_id);
