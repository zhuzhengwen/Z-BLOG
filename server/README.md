# Z-BLOG v2 后端

把博客数据从 GitHub Issues 搬到 MySQL，同时**保持前端一行不改**。

## 它是怎么做到不改前端的

后端把自己伪装成 GitHub API —— 返回的 JSON 字段和 GitHub Issues API 完全一致。
前端只需要在 `config.js` 里把 `apiBase` 指过来，`js/render.js`、`js/app.js` 那 5000+ 行
（暗夜模式、巨幕、照片墙、音乐播放器）继续照常工作。

已实现的兼容端点：

| 端点 | 前端调用处 |
|---|---|
| `GET /repos/:owner/:repo/issues` | `api.js` `getIssues()` |
| `GET /repos/:owner/:repo/issues/:number` | `api.js` `getIssue()` |
| `GET /repos/:owner/:repo/issues/:number/comments` | `api.js` `getComments()` |
| `GET /repos/:owner/:repo/labels` | `api.js` `getLabels()` |
| `GET /repos/:owner/:repo` | `api.js` `getRepoInfo()` |
| `GET /users/:login` | `api.js` `getUser()` |
| `GET /search/issues` | `api.js` `getTotalCount()` / `searchIssues()` |

分页同样通过 `Link` 响应头返回，并已在 CORS 里 `exposedHeaders` 暴露 —— 少了这一步，
跨域访问时前端读不到分页信息，「下一页」会永远置灰。

---

## 快速开始

### 1. 准备 MySQL

本机还没有 MySQL。二选一：

**A. 用 Docker（推荐，最省事）**

```bash
docker compose -f server/docker-compose.yml up -d
```

**B. 装 Windows 版 MySQL 8**

去 https://dev.mysql.com/downloads/installer/ 下载安装，装完建库：

```sql
CREATE DATABASE zblog CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
```

> 排序规则要用 `utf8mb4_0900_ai_ci`。搜索功能依赖它做大小写不敏感匹配
> （Prisma 的 `mode: 'insensitive'` 只支持 PostgreSQL，MySQL 这边靠排序规则）。

### 2. 配置环境变量

```bash
cd server
cp .env.example .env
```

编辑 `.env`，至少改 `DATABASE_URL` 的密码。

### 3. 建表

```bash
cd server
npm install
npm run db:push
```

### 4. 把 GitHub 上的文章搬过来

```bash
cd server
npm run migrate:github
```

脚本会拉取全部 issues、标签、评论和站长信息写进库。**幂等**，重复跑不会产生重复数据，
中途限流失败了直接重跑即可。原 issue 编号会被保留，所以旧链接 `#/post/12` 迁移后依然有效。

### 5. 启动

```bash
cd server
npm run dev
```

访问 http://localhost:3000/health 应返回 `{"ok":true,"db":"up"}`。

### 6. 前端切过来

编辑根目录 `config.js`：

```js
apiBase: 'http://localhost:3000',
```

刷新页面。此时博客已经完全跑在你自己的数据库上，不再有任何 GitHub 请求。
想切回去，把 `apiBase` 改回空字符串即可 —— 两种模式随时可逆。

---

## 部署到服务器

```
nginx (443, 证书 + 静态文件)
  ├── /            → 前端静态文件（index.html / js / css）
  └── /api/        → 反代到 127.0.0.1:3000
```

`.env` 里把 `ALLOWED_ORIGINS` 设成你的域名（别留空，留空等于允许任意站点跨域读你的接口），
`SITE_URL` 设成博客地址。进程用 pm2 守着：

```bash
pm2 start src/index.js --name zblog-api
```

**记得配数据库备份。** 这是从 GitHub 搬到自己服务器后你新接手的责任 —— 以前 GitHub 帮你兜底，
现在没人兜了。最省事的做法是一条 `mysqldump` 定时任务。

---

## 后续（尚未实现）

当前完成的是「读」的部分：博客能完全脱离 GitHub 展示内容。还缺：

- 后台登录 + Markdown 编辑器（`User.passwordHash` 字段已预留）
- 图片上传
- 访客评论提交接口（`Comment.approved` 审核字段已预留）
- 草稿 / 定时发布（`Post.state`、`Post.pinned`、`Post.views` 字段已预留）

在此之前，写文章仍然在 GitHub Issues 上进行，然后重跑 `npm run migrate:github` 同步。
