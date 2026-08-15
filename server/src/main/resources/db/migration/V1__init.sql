-- Z-BLOG v2 初始表结构（PostgreSQL）
--
-- 设计原则：字段能对齐 GitHub Issues API 的就对齐，让后端可以零成本地
-- 伪装成 GitHub API，前端 5000+ 行代码一行不用改。

CREATE TABLE users (
    id            BIGSERIAL PRIMARY KEY,
    login         VARCHAR(64)  NOT NULL UNIQUE,
    name          VARCHAR(128),
    -- 前端会在此 URL 后面硬拼 "&s=40"，存的时候要自带查询串
    avatar_url    VARCHAR(512) NOT NULL DEFAULT '',
    bio           VARCHAR(512),
    location      VARCHAR(128),
    blog          VARCHAR(255),
    html_url      VARCHAR(512) NOT NULL DEFAULT '',
    followers     INTEGER      NOT NULL DEFAULT 0,
    public_repos  INTEGER      NOT NULL DEFAULT 0,
    is_owner      BOOLEAN      NOT NULL DEFAULT FALSE,
    password_hash VARCHAR(255),
    created_at    TIMESTAMP(6) NOT NULL,
    updated_at    TIMESTAMP(6) NOT NULL
);

CREATE TABLE labels (
    id          BIGSERIAL PRIMARY KEY,
    name        VARCHAR(64) NOT NULL UNIQUE,
    -- 十六进制且不带 #，前端会自己拼
    color       VARCHAR(8)  NOT NULL DEFAULT '64748b',
    description VARCHAR(255)
);

CREATE TABLE posts (
    id             BIGSERIAL PRIMARY KEY,
    -- 迁移时保留 GitHub 原 issue 编号，旧链接 #/post/12 才继续有效
    number         INTEGER      NOT NULL UNIQUE,
    title          VARCHAR(512) NOT NULL,
    body           TEXT         NOT NULL DEFAULT '',
    state          VARCHAR(16)  NOT NULL DEFAULT 'open',
    comments_count INTEGER      NOT NULL DEFAULT 0,
    html_url       VARCHAR(512) NOT NULL DEFAULT '',
    pinned         BOOLEAN      NOT NULL DEFAULT FALSE,
    views          INTEGER      NOT NULL DEFAULT 0,
    author_id      BIGINT       NOT NULL REFERENCES users (id),
    created_at     TIMESTAMP(6) NOT NULL,
    updated_at     TIMESTAMP(6) NOT NULL
);

CREATE INDEX idx_posts_state_created ON posts (state, created_at DESC);
CREATE INDEX idx_posts_created ON posts (created_at DESC);

CREATE TABLE post_labels (
    post_id  BIGINT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    label_id BIGINT NOT NULL REFERENCES labels (id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, label_id)
);

CREATE INDEX idx_post_labels_label ON post_labels (label_id);

CREATE TABLE comments (
    id         BIGSERIAL PRIMARY KEY,
    body       TEXT         NOT NULL DEFAULT '',
    post_id    BIGINT       NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    author_id  BIGINT       NOT NULL REFERENCES users (id),
    approved   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP(6) NOT NULL,
    updated_at TIMESTAMP(6) NOT NULL
);

CREATE INDEX idx_comments_post_created ON comments (post_id, created_at);

CREATE TABLE settings (
    -- 不叫 key / value：这俩在部分数据库里是保留字
    setting_key   VARCHAR(64) PRIMARY KEY,
    setting_value TEXT         NOT NULL DEFAULT '',
    updated_at    TIMESTAMP(6) NOT NULL
);
