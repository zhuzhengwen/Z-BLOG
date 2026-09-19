-- 公告的有效期：到点自动不再显示，站长不必记着回来手动下架。
--
-- NULL = 不设期限，一直挂到手动下架（老数据就是这个语义，所以不给默认值）。
-- 前台的条件因此变成「active 且（没设期限 或 还没到期）」。
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP(6);

-- 前台那条查询按 (active, expires_at, created_at) 走，索引跟着换一版
DROP INDEX IF EXISTS idx_announcement_active;
CREATE INDEX idx_announcement_live ON announcements (active, expires_at, created_at DESC);
