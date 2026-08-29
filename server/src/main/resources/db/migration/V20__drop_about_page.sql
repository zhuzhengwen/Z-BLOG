-- 「关于我」改由个人资料渲染成资料卡（前端 renderProfileAbout / #/about），
-- V13 预置的那张 about 搭建页不再需要，删掉。
--
-- 指向它的「关于我」菜单【保留】：前端 _catHref 已把该菜单重定向到 #/about，
-- 不依赖这张页面存在，所以删页不删菜单，导航照常。
delete from pages where slug = 'about';
