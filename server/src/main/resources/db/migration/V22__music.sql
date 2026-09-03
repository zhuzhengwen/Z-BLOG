-- 音乐播放器：站长与注册用户各自的歌单，按空间隔离。
--
-- owner_id NULL = 站点公共内容（等同站长空间），沿用 photos 表那套 OwnerScope
-- 语义：查询侧「站长空间 = owner_id IS NULL OR owner_id = 站长id」。不设 NOT NULL
-- 是因为迁移跑的时候库里未必已经有站长那一行（站长由 SetPasswordRunner 后建）。
--
-- status:
--   approved 已通过——出现在该空间的播放器里
--   pending  待审核——注册用户刚上传，只有本人和站长看得到，前台播放器不放
--   rejected 站长驳回
-- 站长自己上传的直接 approved；注册用户上传一律 pending，等站长审核。
CREATE TABLE music_tracks (
    id          BIGSERIAL PRIMARY KEY,
    owner_id    BIGINT       REFERENCES users (id) ON DELETE CASCADE,
    title       VARCHAR(255) NOT NULL DEFAULT '',
    artist      VARCHAR(255) NOT NULL DEFAULT '',
    -- /uploads/... 相对地址，或站外音频的完整 URL
    url         VARCHAR(512) NOT NULL,
    -- 封面图 URL，留空前台用默认唱片图案
    cover       VARCHAR(512) NOT NULL DEFAULT '',
    sort_order  INTEGER      NOT NULL DEFAULT 0,
    status      VARCHAR(16)  NOT NULL DEFAULT 'approved',
    created_at  TIMESTAMP(6) NOT NULL
);

CREATE INDEX idx_music_owner  ON music_tracks (owner_id, sort_order, id);
CREATE INDEX idx_music_status ON music_tracks (status);

-- 每个空间「打开页面是否立刻自动播放」的开关，跟着空间主人走。默认开：
-- 升级前博客播放器本来就是进页面即自动接管，行为不变。
ALTER TABLE users ADD COLUMN IF NOT EXISTS music_autoplay BOOLEAN NOT NULL DEFAULT TRUE;
