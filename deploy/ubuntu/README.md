# Z-BLOG Ubuntu 部署指南

面向 **Ubuntu 20.04 / 22.04 / 24.04** 的一键部署方案。Java 8 的安装源会根据系统版本自动选择（≤22.04 用官方源，≥24.04 用 Adoptium Temurin）。

## 目录

| 文件 | 作用 |
|---|---|
| `install.sh` | 一键安装 Java 8 + PostgreSQL + Nginx + certbot，建库建用户 |
| `zblog.service` | systemd 服务模板（开机自启、崩溃自动拉起） |
| `zblog.env.example` | 运行环境变量模板（数据库、跨域白名单） |
| `nginx.conf` | Nginx 反向代理 + HTTPS 模板 |
| `backup.sh` | 数据库定时备份脚本（保留 14 天） |
| `deploy.sh` | jar 更新 + 重启 + 健康检查脚本 |
| `uptime-kuma.sh` | 装 Uptime Kuma：宕机探测、历史在线率、证书到期提醒 |
| `nginx-kuma.conf` | Uptime Kuma 的反代模板（子域名版） |

## 整体流程

### 第 0 步：本地打包（Windows）

```powershell
cd c:/Users/Administrator/Desktop/Z-BLOG/server
mvn clean package -DskipTests
# 产物: target\zblog-server-2.0.0.jar
```

### 第 1 步：上传脚本和 jar 到服务器

```powershell
scp -r c:/Users/Administrator/Desktop/Z-BLOG/deploy/ubuntu root@服务器IP:/opt/
scp c:/Users/Administrator/Desktop/Z-BLOG/server/target/zblog-server-2.0.0.jar root@服务器IP:/opt/zblog/
```

> 没有 `scp` 也可以用 lrzsz：服务器上 `cd /opt && rz` 上传整个 `ubuntu` 目录，再 `cd /opt/zblog && rz` 上传 jar。

### 第 2 步：服务器上执行安装脚本

```bash
# 进入服务器 SSH 后执行（一次即可）
sudo bash /opt/ubuntu/install.sh
```

建议在命令前带上变量，避免随机密码还要去翻：

```bash
ZBLOG_DB_PASSWORD=你的数据库密码 \
ZBLOG_ADMIN_PASSWORD=你的后台密码 \
ZBLOG_ALLOWED_ORIGINS=https://你的域名 \
sudo bash /opt/ubuntu/install.sh
```

脚本会自动完成：装 Java 8 / PostgreSQL / Nginx → 建 `zblog` 库和用户 → 创建运行用户 `zblog` → 生成 `/etc/zblog.env`（chmod 600）。

### 第 3 步：设置后台密码 + 安装服务

```bash
# 后台密码（install.sh 若已带 ZBLOG_ADMIN_PASSWORD 可跳过）
sudo -u zblog bash -c 'cd /opt/zblog && ZBLOG_ADMIN_PASSWORD="你的后台密码" java -jar zblog-server-2.0.0.jar --set-password'

# systemd 服务
sudo cp /opt/ubuntu/zblog.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now zblog
sudo systemctl status zblog

# 验证
curl http://127.0.0.1:8080/health   # 应返回 {"ok":true}
```

### 第 4 步：Nginx + HTTPS

**有域名**（推荐）：

```bash
sudo sed -i 's/example.com/你的域名/g' /opt/ubuntu/nginx.conf
sudo cp /opt/ubuntu/nginx.conf /etc/nginx/sites-available/zblog
sudo ln -s /etc/nginx/sites-available/zblog /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d 你的域名      # 自动签 HTTPS 并续期
```

**没有域名**（先用 IP 访问）：

```bash
# 把 nginx.conf 里的 server_name 改成服务器 IP 即可，跳过 certbot
# 或直接用 IP:8080 访问（需在 ALLOWED_ORIGINS 留空/填 IP）
```

### 第 5 步：防火墙

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

### 第 6 步：数据库备份（必做）

```bash
sudo cp /opt/ubuntu/backup.sh /opt/zblog/backup.sh
sudo crontab -e
# 加入一行：
0 3 * * * bash /opt/zblog/backup.sh
```

## 日常更新

```powershell
# 本地
cd server && mvn clean package -DskipTests
scp target/zblog-server-2.0.0.jar root@服务器IP:/opt/zblog/
```

```bash
# 服务器
sudo bash /opt/zblog/deploy.sh
```

## 常用运维命令

```bash
sudo systemctl status zblog          # 服务状态
sudo journalctl -u zblog -n 100      # 最近日志
sudo systemctl restart zblog         # 重启
sudo -u zblog bash -c 'cd /opt/zblog && ZBLOG_ADMIN_PASSWORD="新密码" java -jar zblog-server-2.0.0.jar --set-password'   # 改后台密码
```

## 注意事项

- **`ALLOWED_ORIGINS` 生产环境必须填你的域名**，留空等于允许任意网站跨域读接口
- **不要用 postgres 超级用户跑应用**（脚本已用独立 `zblog` 用户）
- Java 8 已停公开维护，务必放在 Nginx 后只暴露 443；后续建议升级 JDK 17
- `/etc/zblog.env` 含密码，权限是 600，别随意改宽

## 监控

监控分两层，缺一不可：

| 看什么 | 靠谁 | 在哪看 |
|---|---|---|
| 此刻的 CPU / 内存 / 磁盘 / 数据库 / 服务运行时长 | 博客进程自己（`/api/admin/status`） | 后台 → 站点 → 运行状态 |
| 有没有挂、历史在线率、证书还有几天到期 | Uptime Kuma（独立进程） | Kuma 自己的面板 |

**为什么非要两层**：后台那一页跑在博客进程里，服务一挂它跟着打不开 ——
报不了自己的死。宕机判定必须由另一个进程来做。

```bash
sudo bash uptime-kuma.sh
```

脚本用 Docker 起 Kuma、只绑 `127.0.0.1:3001`，并打印出「怎么打开」和「该加哪几条
监控项」。其中最关键的一条是 **`/api/health`**：它会真的连一次数据库，
「进程还在、库挂了」时回 503。只探首页发现不了这种情况 —— 页面照样 200。

### 还没覆盖的情况

Kuma 装在同一台机器上，所以**整台服务器断电、断网、被停机**时它也一起没了，
发不出任何信号。要覆盖这一类，探针得放到机器外面：另一台 VPS，或者
GitHub Actions 定时 curl `/api/health`。这一轮没做。
