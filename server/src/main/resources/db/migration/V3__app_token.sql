-- 手机管理 App 的登录令牌
--
-- 网页后台走 session cookie + CSRF，那套依赖浏览器；打包成 APK 的 App 里
-- 没有 cookie jar，也读不到 XSRF-TOKEN，所以单独给 App 一条 Bearer token 通道。
--
-- 只存令牌的 SHA-256，不存明文：数据库泄露也无法直接拿去登录。
CREATE TABLE app_tokens (
    id           BIGSERIAL PRIMARY KEY,
    -- SHA-256 十六进制，固定 64 字符
    token_hash   VARCHAR(64)  NOT NULL UNIQUE,
    -- 冗余存登录名，校验时不必再联表
    login        VARCHAR(64)  NOT NULL,
    -- 方便在设置页里认出"这台是谁"，纯展示用
    device       VARCHAR(128) NOT NULL DEFAULT '',
    created_at   TIMESTAMP(6) NOT NULL,
    last_used_at TIMESTAMP(6),
    expires_at   TIMESTAMP(6) NOT NULL
);

CREATE INDEX idx_app_tokens_login ON app_tokens (login);
CREATE INDEX idx_app_tokens_expires ON app_tokens (expires_at);
