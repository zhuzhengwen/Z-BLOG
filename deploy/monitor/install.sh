#!/usr/bin/env bash
# ============================================================
# Z-BLOG 独立监控服务 —— 一键安装
#
#   sudo bash install.sh
#
# 做四件事：装 Node（没有的话）、把文件拷到 /opt/zblog-monitor、
# 生成 /etc/zblog-monitor.env（含随机密钥）、装 systemd 单元并启动。
# 重复执行是安全的：已有的密钥不会被覆盖。
# ============================================================
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST=/opt/zblog-monitor
ENV_FILE=/etc/zblog-monitor.env
RUN_USER="${MONITOR_USER:-zblog}"

if [[ $EUID -ne 0 ]]; then
  echo "请用 root 运行：sudo bash install.sh" >&2
  exit 1
fi

# ---- Node ---------------------------------------------------
# 服务只用 Node 自带模块，版本要求很低（10+ 就行），
# 所以直接用发行版自带的包，不折腾 NodeSource 源。
if ! command -v node >/dev/null 2>&1; then
  echo "==> 没有 node，正在安装（apt: nodejs）…"
  apt-get update -y
  apt-get install -y nodejs
fi
echo "==> node: $(node --version)"

# ---- 运行用户 -----------------------------------------------
# 复用博客那个 zblog 用户。它不存在就退回 root 跑，并提醒一句。
if ! id -u "$RUN_USER" >/dev/null 2>&1; then
  echo "！用户 $RUN_USER 不存在，改用 root 运行（不理想，但不影响功能）"
  RUN_USER=root
fi

# ---- 拷文件 -------------------------------------------------
echo "==> 安装到 $DEST"
mkdir -p "$DEST/lib"
install -m 644 "$SRC/zblog-monitor.js" "$DEST/zblog-monitor.js"
install -m 644 "$SRC/lib/collect.js"   "$DEST/lib/collect.js"
install -m 644 "$SRC/lib/page.js"      "$DEST/lib/page.js"

# ---- 配置 ---------------------------------------------------
if [[ -f "$ENV_FILE" ]]; then
  echo "==> $ENV_FILE 已存在，保留原有配置（密钥不动）"
else
  TOKEN="$(openssl rand -hex 24)"
  sed "s|^MONITOR_TOKEN=.*|MONITOR_TOKEN=${TOKEN}|" "$SRC/zblog-monitor.env.example" > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "==> 已生成 $ENV_FILE，访问密钥："
  echo
  echo "      $TOKEN"
  echo
  echo "   （这串也在 $ENV_FILE 里，丢了去那儿看）"
fi

# ---- systemd ------------------------------------------------
NODE_BIN="$(command -v node)"
sed -e "s|^User=.*|User=${RUN_USER}|" \
    -e "s|^Group=.*|Group=${RUN_USER}|" \
    -e "s|ExecStart=/usr/bin/node|ExecStart=${NODE_BIN}|" \
    "$SRC/zblog-monitor.service" > /etc/systemd/system/zblog-monitor.service

systemctl daemon-reload
systemctl enable zblog-monitor >/dev/null
systemctl restart zblog-monitor

sleep 1
if systemctl is-active --quiet zblog-monitor; then
  PORT="$(grep -E '^MONITOR_PORT=' "$ENV_FILE" | cut -d= -f2 || echo 8787)"
  TOKEN_NOW="$(grep -E '^MONITOR_TOKEN=' "$ENV_FILE" | cut -d= -f2)"
  cat <<EOF

✅ zblog-monitor 已启动（监听 127.0.0.1:${PORT}）

怎么打开，二选一：

【A】SSH 隧道（马上能看，不用配域名）
     在你自己的电脑上：
       ssh -L ${PORT}:127.0.0.1:${PORT} root@<服务器IP>
     浏览器开：
       http://localhost:${PORT}/?token=${TOKEN_NOW}

【B】挂到子域名上（长期用推荐）
     把 nginx-monitor.conf 改好域名后拷进 /etc/nginx/sites-available/，
     软链到 sites-enabled，nginx -t && systemctl reload nginx，
     再 certbot --nginx -d status.你的域名
     然后开：https://status.你的域名/?token=${TOKEN_NOW}

密钥对上一次之后会写进 cookie，之后刷新不用再带 ?token=。

常用命令：
  systemctl status zblog-monitor      看状态
  journalctl -u zblog-monitor -f      看日志
  systemctl restart zblog-monitor     改完配置重启
EOF
else
  echo "❌ 启动失败，看日志：journalctl -u zblog-monitor -n 50 --no-pager" >&2
  exit 1
fi
