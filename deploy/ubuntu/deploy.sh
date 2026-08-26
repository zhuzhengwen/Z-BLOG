#!/usr/bin/env bash
# ============================================================
# Z-BLOG jar 更新部署脚本（在服务器上执行）
#
# 用法:
#   1. 在本机打包并上传:
#      mvn -f server/pom.xml clean package -DskipTests
#      scp server/target/zblog-server-2.0.0.jar root@服务器IP:/opt/zblog/
#   2. 在服务器上执行:
#      sudo bash /opt/zblog/deploy.sh
#
# 脚本行为: 校验 jar -> 归属 zblog 用户 -> 重启服务 -> 健康检查
# ============================================================
set -euo pipefail

JAR="/opt/zblog/zblog-server-2.0.0.jar"
HEALTH_URL="http://127.0.0.1:8080/health"

[[ -f "$JAR" ]] || { echo "找不到 $JAR，请先上传 jar" >&2; exit 1; }
chown zblog:zblog "$JAR"

if ! systemctl is-active --quiet zblog; then
  echo "zblog 服务未运行，请先安装 systemd 服务（见 install.sh 输出第 3 步）" >&2
  exit 1
fi

echo "==> 重启服务"
systemctl restart zblog

echo "==> 等待启动并健康检查"
for i in $(seq 1 30); do
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    echo "健康检查通过: $HEALTH_URL"
    exit 0
  fi
  sleep 2
done

echo "健康检查超时，请查看日志: journalctl -u zblog -n 50" >&2
exit 1
