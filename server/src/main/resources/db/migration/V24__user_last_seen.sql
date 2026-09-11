-- 好友「网络状态」：记录每个账号最后一次活跃时间。
--
-- App 存活时每 9 秒轮询一次（会话/请求/互动），每个已登录用户都会持续打 /api/**，
-- AccountStatusFilter 每请求本就查一次用户行，顺手把 last_seen_at 往前推（有节流，
-- 见 filter 里的阈值），写库压力约每分钟 1 次/在线用户。
--
-- 通讯录据此判断好友「在线 / 几分钟前活跃」。可空：老账号从没上报过就是 NULL，前端按离线处理。
ALTER TABLE users ADD COLUMN last_seen_at TIMESTAMP(6);
