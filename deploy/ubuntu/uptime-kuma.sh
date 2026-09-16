#!/usr/bin/env bash
# ============================================================
# Uptime Kuma 安装脚本（宕机探测 / 历史在线率 / 证书到期提醒）
#
#   sudo bash uptime-kuma.sh
#
# 为什么需要它：后台那一页「运行状态」跑在博客进程里，它报不了
# 「进程已经死了」—— 服务挂了那一页根本打不开。真正的宕机判定必须由
# 另一个独立进程来做，这就是 Uptime Kuma 的活。
#
# ⚠️ 它装在同一台机器上，所以「整台服务器断电/断网」这一类它同样报不出来
#    （它跟着一起没了）。要覆盖那种情况，得把探针放到机器外面去，
#    例如另一台 VPS，或 GitHub Actions 定时 curl。本脚本不做那一步。
#
# 数据存在 docker 卷 uptime-kuma 里，重装容器不会丢监控项和历史。
# ============================================================
set -euo pipefail

PORT="${KUMA_PORT:-3001}"
NAME="${KUMA_NAME:-uptime-kuma}"
IMAGE="louislam/uptime-kuma:1"

if [[ $EUID -ne 0 ]]; then
  echo "请用 root 运行：sudo bash uptime-kuma.sh" >&2
  exit 1
fi

# ---- 前置：Docker ------------------------------------------
# 不替你装 Docker：那会动到 apt 源和 systemd，属于「改变这台机器的性质」，
# 该由你自己决定。缺了就把命令打出来。
if ! command -v docker >/dev/null 2>&1; then
  cat >&2 <<'EOF'
没有找到 docker。Uptime Kuma 官方推荐用 Docker 跑（升级最省心）。

  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker

装完再执行本脚本。

不想上 Docker 的话，也可以用 Node 直接跑（需要 Node 18+，自己建 systemd 单元）：
  https://github.com/louislam/uptime-kuma/wiki/Installation#-without-docker
EOF
  exit 1
fi

# ---- 起容器 ------------------------------------------------
# 只绑 127.0.0.1：Kuma 自带登录，但它的面板没必要直接挂在公网上，
# 由 nginx 决定怎么对外（见下面的提示）。
if docker ps -a --format '{{.Names}}' | grep -qx "$NAME"; then
  echo "容器 $NAME 已存在，拉新镜像并重建（数据在卷里，不会丢）…"
  docker pull "$IMAGE"
  docker stop "$NAME" >/dev/null
  docker rm "$NAME" >/dev/null
else
  docker pull "$IMAGE"
fi

docker run -d \
  --name "$NAME" \
  --restart=unless-stopped \
  -p "127.0.0.1:${PORT}:3001" \
  -v uptime-kuma:/app/data \
  "$IMAGE"

echo
echo "✅ Uptime Kuma 已启动，监听 127.0.0.1:${PORT}（没有直接对公网开放）"
cat <<EOF

下一步，二选一：

【A】先用 SSH 隧道打开，配好了再决定要不要对外
     在你自己的电脑上执行：
       ssh -L ${PORT}:127.0.0.1:${PORT} root@<服务器IP>
     然后浏览器开 http://localhost:${PORT}

【B】挂到一个子域名上（长期用推荐这个）
     Kuma 用 WebSocket，反代必须带 Upgrade 头；它对「子路径」支持不好，
     所以用子域名而不是 /status/ 这种路径。把 deploy/ubuntu/nginx-kuma.conf
     拷到 /etc/nginx/sites-available/ 并按里面的注释改域名，然后：
       ln -s /etc/nginx/sites-available/nginx-kuma.conf /etc/nginx/sites-enabled/
       nginx -t && systemctl reload nginx
       certbot --nginx -d status.你的域名

首次打开会让你建管理员账号。建完按下面这几条加监控项：

  1) 博客首页          HTTP(s)      https://你的域名/            60s
  2) 存活探测（关键）   HTTP(s)      https://你的域名/api/health  60s
     └ 这条会连数据库：进程还在但库挂了，它回 503，Kuma 判红。
       只探首页是发现不了这种情况的 —— 页面照样 200。
  3) 证书到期          上面两条打开 "Certificate Expiry Notification" 即可
  4) 数据库端口        TCP Port     127.0.0.1:5432              120s
  5) 博客进程端口      TCP Port     127.0.0.1:8080              60s
  6) 监控服务本身      HTTP(s)      https://status.你的域名/ping  120s
     └ 独立监控服务也会挂，挂了就没人报主机指标了，顺手盯一条。

告警按需在 Settings → Notifications 里加（邮件/Webhook/Telegram 等），
这一轮没配，Kuma 默认只在面板上标红。
EOF
