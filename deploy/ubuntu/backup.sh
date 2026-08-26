#!/usr/bin/env bash
# ============================================================
# Z-BLOG 数据库备份脚本
#
# 用法:
#   手动:  sudo bash backup.sh
#   定时:  sudo crontab -e
#          加入: 0 3 * * * bash /opt/zblog/backup.sh
#
# 备份文件: /var/backups/zblog/zblog-YYYYMMDD_HHMMSS.sql.gz
# 保留策略: 默认保留最近 14 天，可改 RETENTION_DAYS
# ============================================================
set -euo pipefail

BACKUP_DIR="/var/backups/zblog"
RETENTION_DAYS=14
ENV_FILE="/etc/zblog.env"

[[ -f "$ENV_FILE" ]] || { echo "找不到 $ENV_FILE" >&2; exit 1; }
. "$ENV_FILE"

mkdir -p "$BACKUP_DIR"

# 从 JDBC URL 提取主机和库名
DB_HOST="$(echo "$DATABASE_URL" | sed -E 's|jdbc:postgresql://([^:/]+).*|\1|')"
DB_NAME="$(echo "$DATABASE_URL" | sed -E 's|.*/([^/?]+).*|\1|')"
DB_HOST="${DB_HOST:-localhost}"

STAMP="$(date +%Y%m%d_%H%M%S)"
FILE="$BACKUP_DIR/zblog-$STAMP.sql.gz"

# 用 PGPASSWORD 避免密码出现在命令行参数里
PGPASSWORD="$DB_PASSWORD" pg_dump -h "$DB_HOST" -U "$DB_USER" "$DB_NAME" | gzip > "$FILE"

# 清理过期备份
find "$BACKUP_DIR" -name 'zblog-*.sql.gz' -mtime "+$RETENTION_DAYS" -delete

echo "备份完成: $FILE"
