#!/usr/bin/env bash
# ============================================================
# Z-BLOG Ubuntu 一键环境安装脚本
#
# 用法:
#   sudo bash install.sh
#   可选变量（按需在命令前加）:
#     ZBLOG_DB_PASSWORD=xxx     数据库密码（不填则随机生成并写入 /etc/zblog.env）
#     ZBLOG_ADMIN_PASSWORD=xxx  后台管理员密码（不填则安装完手动执行 --set-password）
#     ZBLOG_ALLOWED_ORIGINS=xxx 允许跨域的来源，如 https://blog.example.com
#
# 本脚本会安装: Java 8(自动识别 Ubuntu 版本选择安装源), PostgreSQL, Nginx, certbot
# 并创建: 数据库/用户, 运行用户 zblog, 目录 /opt/zblog, 环境变量文件 /etc/zblog.env
# ============================================================
set -euo pipefail

# ---- 可配置项 -------------------------------------------------
DB_NAME="zblog"
DB_USER="zblog"
DB_PASSWORD="${ZBLOG_DB_PASSWORD:-}"

# 非 root 直接退出
if [[ $EUID -ne 0 ]]; then
  echo "请用 root 运行: sudo bash install.sh" >&2
  exit 1
fi

echo "==> 检测系统版本"
. /etc/os-release
echo "   $PRETTY_NAME"
# 取主版本号，如 24.04 -> 24
UBUNTU_MAJOR="${VERSION_ID%%.*}"

export DEBIAN_FRONTEND=noninteractive

echo "==> 更新软件源"
apt-get update -y

echo "==> 安装 Java 8"
if [[ "$UBUNTU_MAJOR" -le 22 ]]; then
  # Ubuntu 20.04 / 22.04：官方源自带 openjdk-8
  apt-get install -y openjdk-8-jre-headless
else
  # Ubuntu 24.04+：官方源已移除 JDK8，改用 Adoptium Temurin
  apt-get install -y wget gnupg ca-certificates lsb-release
  mkdir -p /etc/apt/keyrings
  wget -qO - https://packages.adoptium.net/artifactory/api/gpg/key/public \
    | gpg --dearmor -o /etc/apt/keyrings/adoptium.gpg
  echo "deb [signed-by=/etc/apt/keyrings/adoptium.gpg] https://packages.adoptium.net/artifactory/deb $(lsb_release -cs) main" \
    > /etc/apt/sources.list.d/adoptium.list
  apt-get update -y
  apt-get install -y temurin-8-jre
fi
java -version

echo "==> 安装 PostgreSQL / Nginx / certbot"
apt-get install -y postgresql postgresql-contrib nginx certbot python3-certbot-nginx
systemctl enable --now postgresql
systemctl enable --now nginx

echo "==> 创建数据库与用户"
if [[ -z "$DB_PASSWORD" ]]; then
  # 随机生成 20 位字母数字密码，避免特殊字符破坏 SQL
  DB_PASSWORD="$(tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 20)"
  echo "   已生成数据库密码: $DB_PASSWORD"
fi

# 建角色（不存在才建），密码只允许字母数字，避免引号转义问题
sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
   IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${DB_USER}') THEN
      CREATE ROLE ${DB_USER} LOGIN PASSWORD '${DB_PASSWORD}';
   END IF;
END
\$\$;
SQL

if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
  sudo -u postgres createdb -O "${DB_USER}" "${DB_NAME}"
fi

echo "==> 创建运行用户与目录"
id -u zblog &>/dev/null || useradd -r -s /usr/sbin/nologin zblog
mkdir -p /opt/zblog/uploads
chown -R zblog:zblog /opt/zblog

echo "==> 生成 /etc/zblog.env"
cat > /etc/zblog.env <<ENV
# Z-BLOG 运行环境变量（由 install.sh 生成，改完需 systemctl restart zblog）
DATABASE_URL=jdbc:postgresql://localhost:5432/${DB_NAME}
DB_USER=${DB_USER}
DB_PASSWORD=${DB_PASSWORD}
# 允许跨域的前端来源，逗号分隔；生产环境务必填你的站点域名，留空=允许所有
ALLOWED_ORIGINS=${ZBLOG_ALLOWED_ORIGINS:-}
PORT=8080
ENV
chmod 600 /etc/zblog.env

echo
echo "============================================================="
echo " 环境安装完成！接下来:"
echo
echo " 1. 上传 jar（在本机执行）:"
echo "    scp server/target/zblog-server-2.0.0.jar root@服务器IP:/opt/zblog/"
echo
echo " 2. 设置后台管理员密码:"
if [[ -n "${ZBLOG_ADMIN_PASSWORD:-}" ]]; then
  echo "    sudo -u zblog bash -c 'cd /opt/zblog && ZBLOG_ADMIN_PASSWORD=\"${ZBLOG_ADMIN_PASSWORD}\" java -jar zblog-server-2.0.0.jar --set-password'"
else
  echo "    sudo -u zblog bash -c 'cd /opt/zblog && ZBLOG_ADMIN_PASSWORD=\"你的后台密码\" java -jar zblog-server-2.0.0.jar --set-password'"
fi
echo
echo " 3. 安装 systemd 服务:"
echo "    sudo cp deploy/ubuntu/zblog.service /etc/systemd/system/zblog.service"
echo "    sudo systemctl daemon-reload && sudo systemctl enable --now zblog"
echo "    sudo systemctl status zblog"
echo
echo " 4. 配置 Nginx（有域名时再用 certbot 签发 HTTPS）:"
echo "    sudo cp deploy/ubuntu/nginx.conf /etc/nginx/sites-available/zblog"
echo "    sudo ln -s /etc/nginx/sites-available/zblog /etc/nginx/sites-enabled/"
echo "    sudo nginx -t && sudo systemctl reload nginx"
echo "    sudo certbot --nginx -d 你的域名"
echo
echo " 5. 防火墙（只放行 22/80/443）:"
echo "    sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable"
echo
echo " 6. 数据库备份 cron（可选）:"
echo "    sudo crontab -e   # 加入: 0 3 * * * bash /opt/zblog/backup.sh"
echo
echo " 数据库密码已保存在 /etc/zblog.env (chmod 600)"
echo "============================================================="
