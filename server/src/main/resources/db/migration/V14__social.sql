-- 社交层：好友关系 + 一对一私信
--
-- 门户早就是多用户了（users 表里 owner + 一堆 reader），但用户之间此前没有任何
-- 联系方式。手机 App 要做成「微信式」：通讯录加好友、朋友圈看好友的文章、私信聊天。
-- 这一步只加两张表，鉴权与接口全部挂在既有的 /api/me/**（任意登录用户）之下，
-- 不动 SecurityConfig。

-- ── 好友关系 ────────────────────────────────────────────────
--
-- 一条边表示「requester 向 addressee 发起过好友请求」。
--   status='pending'  等对方接受
--   status='accepted' 双方是好友（方向不再有意义，查询时两端都要看）
-- 拒绝 / 删好友都是直接删行，不留 'rejected'：留着只会让「再次添加」变复杂。
-- 唯一约束建在有序对 (requester, addressee) 上，配合 Service 里「先查反向再插入」
-- 避免 A→B、B→A 两条并存。
CREATE TABLE friendships (
    id            BIGSERIAL PRIMARY KEY,
    requester_id  BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    addressee_id  BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    status        VARCHAR(16)  NOT NULL DEFAULT 'pending',
    created_at    TIMESTAMP(6) NOT NULL,
    updated_at    TIMESTAMP(6) NOT NULL,
    CONSTRAINT uq_friendship_pair UNIQUE (requester_id, addressee_id),
    CONSTRAINT ck_friendship_not_self CHECK (requester_id <> addressee_id)
);

-- 「我」既可能是 requester 也可能是 addressee，两个方向都要能快速查
CREATE INDEX idx_friendship_requester ON friendships (requester_id, status);
CREATE INDEX idx_friendship_addressee ON friendships (addressee_id, status);

-- ── 私信 ────────────────────────────────────────────────────
--
-- read_at 为空表示收件人还没读过；总未读数、会话红点都靠它。
CREATE TABLE messages (
    id           BIGSERIAL PRIMARY KEY,
    sender_id    BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    recipient_id BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    body         TEXT         NOT NULL,
    created_at   TIMESTAMP(6) NOT NULL,
    read_at      TIMESTAMP(6)
);

-- 查某人的总未读（轮询接口每几秒打一次，必须走索引）
CREATE INDEX idx_messages_unread ON messages (recipient_id, read_at);
-- 拉一段会话：两人之间按时间排
CREATE INDEX idx_messages_pair ON messages (sender_id, recipient_id, created_at);
CREATE INDEX idx_messages_pair_rev ON messages (recipient_id, sender_id, created_at);
