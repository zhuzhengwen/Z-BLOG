-- 更丰富的个人资料：注册用户空间的「关于我」直接由这些字段渲染，
-- 每个人都能在 App「我的资料」里改，不再共用站长那张搭建页。
--
-- photos 存一批个人照片的 URL，用换行分隔（一张一行）。列表短、只本人读写，
-- 换行分隔比单开一张关联表省事得多，也够用。
alter table users add column if not exists school     varchar(128) not null default '';
alter table users add column if not exists company    varchar(128) not null default '';
alter table users add column if not exists job_title  varchar(128) not null default '';
alter table users add column if not exists hobbies    varchar(255) not null default '';
alter table users add column if not exists photos     text         not null default '';
