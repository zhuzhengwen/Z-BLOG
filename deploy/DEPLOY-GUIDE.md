# Z-BLOG 阿里云部署 + GitHub Actions 自动部署指南

> 目标：推送代码到 GitHub 后，自动打包并部署到阿里云服务器，零人工干预。

---

## 目录

- [架构概览](#架构概览)
- [第 1 步：阿里云控制台配置](#第-1-步阿里云控制台配置)
- [第 2 步：服务器环境初始化](#第-2-步服务器环境初始化)
- [第 3 步：生成 SSH 密钥对](#第-3-步生成-ssh-密钥对)
- [第 4 步：GitHub 仓库配置 Secrets](#第-4-步github-仓库配置-secrets)
- [第 5 步：推送代码触发自动部署](#第-5-步推送代码触发自动部署)
- [日常运维](#日常运维)
- [故障排查](#故障排查)
- [安全加固建议](#安全加固建议)

---

## 架构概览

```
本地开发 ──git push──▶ GitHub 仓库
                          │
                    GitHub Actions
                          │
                  ┌───────┴───────┐
                  │ 1. 拉取代码    │
                  │ 2. JDK 8 编译  │
                  │ 3. mvn package │
                  └───────┬───────┘
                          │
                   SCP 上传 jar
                          │
                          ▼
              ┌──────────────────────┐
              │   阿里云 ECS 服务器    │
              │                      │
              │  Nginx (80/443)      │
              │    └─▶ Spring Boot   │
              │         (8080)       │
              │    └─▶ PostgreSQL    │
              │         (5432)       │
              └──────────────────────┘
```

**自动部署触发条件：** 推送到 `main` 或 `v2-springboot` 分支，且修改了 `server/`、`deploy/` 或 workflow 文件。

---

## 第 1 步：阿里云控制台配置

### 1.1 购买 ECS 实例

- **推荐配置：** 2 核 2G 以上（Java 8 + PostgreSQL 最低需求）
- **操作系统：** Ubuntu 20.04 / 22.04 / 24.04（脚本已适配）
- **系统盘：** 40G 以上

### 1.2 配置安全组

进入 **ECS 控制台 → 实例 → 安全组 → 配置规则**，添加以下入方向规则：

| 优先级 | 协议 | 端口范围 | 授权对象 | 说明 |
|--------|------|----------|----------|------|
| 1 | TCP | 22 | 0.0.0.0/0 | SSH 远程登录 |
| 1 | TCP | 80 | 0.0.0.0/0 | HTTP |
| 1 | TCP | 443 | 0.0.0.0/0 | HTTPS |

> ⚠️ **不要放行 8080 端口**，应用只通过 Nginx 反向代理对外暴露。

### 1.3 记录服务器信息

后续步骤需要用到，先记下来：

| 信息 | 你的值 | 备注 |
|------|--------|------|
| 公网 IP | ____________ | ECS 实例详情页 |
| SSH 端口 | 22 | 没改过就是 22 |
| 登录用户名 | root | 默认 |
| 域名（可选） | ____________ | 没有先用 IP |

---

## 第 2 步：服务器环境初始化

> 以下操作全部在阿里云服务器上通过 SSH 执行，**只需执行一次**。

### 2.1 本地连接服务器

```powershell
ssh root@你的服务器IP
```

### 2.2 上传部署脚本

在本地 PowerShell 中执行：

```powershell
scp -r C:\Users\Administrator\Desktop\Z-BLOG\deploy\ubuntu root@你的服务器IP:/opt/
```

### 2.3 执行一键安装脚本

回到服务器 SSH 终端：

```bash
ZBLOG_DB_PASSWORD=你的数据库密码 \
ZBLOG_ADMIN_PASSWORD=你的后台密码 \
ZBLOG_ALLOWED_ORIGINS=https://你的域名 \
sudo bash /opt/ubuntu/install.sh
```

> 如果暂时没有域名，`ZBLOG_ALLOWED_ORIGINS` 填 `http://你的服务器IP` 即可。

脚本自动完成：
- [x] 安装 Java 8（根据 Ubuntu 版本自动选源）
- [x] 安装 PostgreSQL，创建 `zblog` 数据库和用户
- [x] 安装 Nginx + certbot
- [x] 创建系统用户 `zblog`（无登录权限）
- [x] 生成环境变量文件 `/etc/zblog.env`（权限 600）
- [x] 创建工作目录 `/opt/zblog/uploads`

### 2.4 安装 systemd 服务

```bash
sudo cp /opt/ubuntu/zblog.service /etc/systemd/system/zblog.service
sudo systemctl daemon-reload
sudo systemctl enable zblog
```

> 这里只 `enable` 不 `start`，因为还没有 jar 包，第一次部署由 GitHub Actions 完成。

### 2.5 配置 Nginx

**有域名的情况（推荐）：**

```bash
# 替换域名
sudo sed -i 's/example.com/你的域名/g' /opt/ubuntu/nginx.conf

# 安装站点配置
sudo cp /opt/ubuntu/nginx.conf /etc/nginx/sites-available/zblog
sudo ln -s /etc/nginx/sites-available/zblog /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default

# 检查并重载
sudo nginx -t && sudo systemctl reload nginx

# 签发 HTTPS 证书（确保域名已解析到本服务器 IP）
sudo certbot --nginx -d 你的域名
```

**没有域名的情况：**

```bash
# 把 server_name 改为服务器 IP
sudo sed -i 's/example.com/你的服务器IP/g' /opt/ubuntu/nginx.conf

sudo cp /opt/ubuntu/nginx.conf /etc/nginx/sites-available/zblog
sudo ln -s /etc/nginx/sites-available/zblog /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx

# 跳过 certbot，后续绑定域名后再签证书
```

### 2.6 配置防火墙

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

输入 `y` 确认即可。验证：

```bash
sudo ufw status
```

应该看到：

```
Status: active
To                         Action      From
--                         ------      ----
OpenSSH                    ALLOW       Anywhere
Nginx Full                 ALLOW       Anywhere
```

### 2.7 配置数据库备份（建议）

```bash
sudo cp /opt/ubuntu/backup.sh /opt/zblog/backup.sh
sudo crontab -e
```

添加一行（每天凌晨 3 点自动备份，保留 14 天）：

```
0 3 * * * bash /opt/zblog/backup.sh
```

---

## 第 3 步：生成 SSH 密钥对

> GitHub Actions 需要通过 SSH 连接服务器，需要一对专用密钥。

在**服务器上**执行：

```bash
# 生成 Ed25519 密钥对（无密码短语）
ssh-keygen -t ed25519 -C "github-actions-deploy" -f ~/.ssh/github_deploy -N ""

# 将公钥加入授权列表
cat ~/.ssh/github_deploy.pub >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys

# 查看私钥内容（下一步要用）
cat ~/.ssh/github_deploy
```

> ⚠️ 复制私钥时，**包含 `-----BEGIN` 和 `-----END` 那两行，完整复制**。

---

## 第 4 步：GitHub 仓库配置 Secrets

### 4.1 进入 Secrets 设置页

打开你的 GitHub 仓库 → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**

### 4.2 逐个添加 Secret

| Secret 名称 | 值 | 示例 |
|---|---|---|
| `SERVER_HOST` | 阿里云服务器公网 IP | `47.100.xxx.xxx` |
| `SERVER_USER` | SSH 登录用户名 | `root` |
| `SERVER_SSH_KEY` | 上一步生成的私钥**完整内容** | `-----BEGIN OPENSSH PRIVATE KEY-----` ... |
| `SERVER_PORT` | SSH 端口（可选，默认 22） | `22` |

> 💡 **SERVER_PORT** 如果是默认的 22 可以不添加。

### 4.3 验证

添加完成后，Secrets 页面应该显示 3-4 个条目：

```
SERVER_HOST     Updated just now
SERVER_SSH_KEY  Updated just now
SERVER_USER     Updated just now
```

---

## 第 5 步：推送代码触发自动部署

### 5.1 正常开发流程

```powershell
# 在本地修改代码后
cd C:\Users\Administrator\Desktop\Z-BLOG
git add .
git commit -m "feat: 新功能"
git push
```

### 5.2 查看部署状态

打开 GitHub 仓库 → **Actions** 标签页，可以看到：

- 🟡 **黄色圆圈** — 正在构建部署
- ✅ **绿色对勾** — 部署成功
- ❌ **红色叉号** — 部署失败（点击查看日志排查）

### 5.3 自动部署流程详情

GitHub Actions 会自动执行以下步骤：

```
1. 检出代码
2. 配置 JDK 8 (Temurin)
3. Maven 打包（跳过测试）
4. SCP 上传 jar 到服务器 /opt/zblog/
5. SSH 远程执行：
   a. 修改 jar 文件归属为 zblog 用户
   b. systemctl restart zblog
   c. 循环健康检查（最多 60 秒）
6. 健康检查通过 → ✅ 部署成功
   健康检查失败 → ❌ 部署失败，输出最近 30 行日志
```

### 5.4 触发条件

只有以下文件变更时才会触发部署，避免浪费构建资源：

- `server/**` — 后端代码
- `deploy/**` — 部署脚本
- `.github/workflows/deploy.yml` — CI/CD 配置

修改 README、前端静态文件等**不会**触发部署。

---

## 日常运维

### 查看服务状态

```bash
sudo systemctl status zblog
```

### 查看应用日志

```bash
# 最近 100 行
sudo journalctl -u zblog -n 100

# 实时跟踪
sudo journalctl -u zblog -f
```

### 手动重启服务

```bash
sudo systemctl restart zblog
```

### 修改后台管理员密码

```bash
sudo -u zblog bash -c 'cd /opt/zblog && ZBLOG_ADMIN_PASSWORD="新密码" java -jar zblog-server-2.0.0.jar --set-password'
```

### 修改环境变量

```bash
sudo nano /etc/zblog.env    # 编辑
sudo systemctl restart zblog # 重启生效
```

### 查看数据库备份

```bash
ls -lh /opt/zblog/backups/
```

### 续签 HTTPS 证书

certbot 会自动续签，手动测试：

```bash
sudo certbot renew --dry-run
```

---

## 故障排查

### Actions 构建失败：Maven 报错

**现象：** GitHub Actions 日志中 Maven 编译失败

**排查：**
1. 打开 Actions → 失败的 Job → 展开 "Maven 打包" 步骤
2. 查看具体的编译错误信息
3. 本地先执行 `mvn clean package -DskipTests` 确认能通过

### Actions 部署失败：SSH 连接超时

**现象：** `ssh: connect to host xxx port 22: Connection timed out`

**排查：**
1. 确认阿里云安全组已放行 22 端口
2. 确认服务器防火墙 `sudo ufw status` 有 OpenSSH
3. 确认 GitHub Secret `SERVER_HOST` 是正确的公网 IP
4. 确认 `SERVER_SSH_KEY` 是完整的私钥（包含首尾标记行）

### Actions 部署失败：健康检查超时

**现象：** `❌ 健康检查超时`

**排查：**
```bash
# SSH 到服务器
sudo journalctl -u zblog -n 50    # 查看启动日志
sudo systemctl status zblog       # 查看服务状态

# 常见原因：
# 1. 数据库连接失败 → 检查 /etc/zblog.env 中的 DATABASE_URL 和密码
# 2. 端口被占用 → sudo lsof -i :8080
# 3. jar 包损坏 → 删除后重新触发 Actions
# 4. 内存不足 → free -h 查看，Java 8 默认会用 1/4 物理内存
```

### 应用启动后访问 502 Bad Gateway

**现象：** Nginx 返回 502

**排查：**
```bash
# 确认后端在运行
curl http://127.0.0.1:8080/health

# 如果 curl 失败，看后端日志
sudo journalctl -u zblog -n 50

# 如果 curl 成功但 Nginx 502，检查 Nginx 配置
sudo nginx -t
sudo cat /etc/nginx/sites-enabled/zblog
```

### 磁盘空间不足

```bash
# 查看磁盘使用
df -h

# 清理旧备份（只保留最近 7 天）
find /opt/zblog/backups/ -name "*.sql.gz" -mtime +7 -delete

# 清理 systemd 旧日志（只保留最近 3 天）
sudo journalctl --vacuum-time=3d
```

---

## 安全加固建议

### 1. 修改 SSH 端口（防暴力扫描）

```bash
sudo nano /etc/ssh/sshd_config
# 修改 Port 22 为其他端口，如 Port 2222
sudo systemctl restart sshd
```

> 改完后记得：阿里云安全组放行新端口、GitHub Secret 更新 `SERVER_PORT`。

### 2. 禁用 SSH 密码登录

确认密钥登录正常后：

```bash
sudo nano /etc/ssh/sshd_config
# PasswordAuthentication no
sudo systemctl restart sshd
```

### 3. 安装 fail2ban（防暴力破解）

```bash
sudo apt-get install -y fail2ban
sudo systemctl enable --now fail2ban
```

### 4. 定期更新系统

```bash
sudo apt-get update && sudo apt-get upgrade -y
```

### 5. 生产环境必须配置 ALLOWED_ORIGINS

编辑 `/etc/zblog.env`，将 `ALLOWED_ORIGINS` 设置为你的实际域名，**不要留空**：

```
ALLOWED_ORIGINS=https://你的域名
```

---

## 检查清单

完成部署后，逐项确认：

- [ ] 阿里云安全组已放行 22 / 80 / 443
- [ ] `install.sh` 执行成功，Java / PostgreSQL / Nginx 已安装
- [ ] systemd 服务已 enable
- [ ] Nginx 配置已生效（`nginx -t` 通过）
- [ ] HTTPS 证书已签发（有域名时）
- [ ] 防火墙已启用（`ufw status` 确认）
- [ ] GitHub Secrets 已配置（SERVER_HOST / SERVER_USER / SERVER_SSH_KEY）
- [ ] SSH 密钥对已生成并授权
- [ ] 推送代码后 Actions 绿勾 ✅
- [ ] 浏览器访问正常
- [ ] 数据库备份 cron 已设置
- [ ] `/etc/zblog.env` 中 `ALLOWED_ORIGINS` 已填写域名
