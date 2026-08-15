# Z-BLOG v2 后端（Spring Boot 单体）

把博客数据从 GitHub Issues 搬到 PostgreSQL，同时**保持前端一行不改**。

技术栈：Spring Boot 3.4 + Java 21 + Spring Data JPA + Flyway + PostgreSQL。

## 它是怎么做到不改前端的

后端把自己伪装成 GitHub API —— 返回的 JSON 字段和 GitHub Issues API 完全一致。
前端只需要在 `config.js` 里把 `apiBase` 指过来，`js/render.js`、`js/app.js` 那 5000+ 行
（暗夜模式、巨幕、照片墙、音乐播放器）继续照常工作。

已实现的兼容端点：

| 端点 | 前端调用处 |
|---|---|
| `GET /repos/{owner}/{repo}/issues` | `api.js` `getIssues()` |
| `GET /repos/{owner}/{repo}/issues/{number}` | `api.js` `getIssue()` |
| `GET /repos/{owner}/{repo}/issues/{number}/comments` | `api.js` `getComments()` |
| `GET /repos/{owner}/{repo}/labels` | `api.js` `getLabels()` |
| `GET /repos/{owner}/{repo}` | `api.js` `getRepoInfo()` |
| `GET /users/{login}` | `api.js` `getUser()` |
| `GET /search/issues` | `api.js` `getTotalCount()` / `searchIssues()` |

分页同样通过 `Link` 响应头返回，并已在 CORS 里 `exposedHeaders` 暴露 —— 少了这一步，
跨域访问时前端读不到分页信息，「下一页」会永远置灰。

---

## ⚠️ 先解决 JDK 问题

本项目编译目标是 **Java 17**。这个版本不是随便定的：

- 系统默认的 `java` 是 **1.8**，跑不了 Spring Boot 3（要求 17+）
- 而 **JDK 25/26 也不行** —— Spring Boot 3.4.1 锁定的 Lombok 1.18.36
  不认识新版 javac 的内部结构，会抛：
  ```
  java.lang.ExceptionInInitializerError
  com.sun.tools.javac.code.TypeTag :: UNKNOWN
  ```

本机已装好可用的 JDK 17，命令行这样跑：

```bash
JAVA_HOME="C:/Users/Administrator/.jdks/ms-17.0.18" mvn test
```

**IDEA 里必须做同样的设置**，否则 IDE 编译会报上面那个错（Maven 命令行能过、
IDE 却报错，就是这个原因）：

1. `File → Project Structure → Project` → **SDK** 选 `ms-17.0.18`，
   **Language level** 选 17
2. `File → Settings → Build, Execution, Deployment → Build Tools → Maven → Runner`
   → **JRE** 选同一个
3. `File → Invalidate Caches / Restart`

嫌每次带 `JAVA_HOME` 前缀麻烦的话，把它设成系统环境变量。

---

## 快速开始

### 1. 准备 PostgreSQL

本机还没装。二选一：

**A. Docker**

```bash
docker run -d --name zblog-pg -p 5432:5432 -e POSTGRES_DB=zblog -e POSTGRES_USER=zblog -e POSTGRES_PASSWORD=zblog postgres:16
```

**B. 装 Windows 版 PostgreSQL 16**

去 https://www.postgresql.org/download/windows/ 下载安装，然后建库建用户：

```sql
CREATE USER zblog WITH PASSWORD 'zblog';
CREATE DATABASE zblog OWNER zblog;
```

### 2. 启动（表会自动建）

```bash
cd server
JAVA_HOME="C:/Program Files/Android/Android Studio/jbr" mvn spring-boot:run
```

Flyway 会在首次启动时执行 `V1__init.sql` 建好全部表。
访问 http://localhost:8080/health 应返回 `{"ok":true}`。

连接信息不对的话用环境变量覆盖，别改进代码里：

```bash
DATABASE_URL=jdbc:postgresql://localhost:5432/zblog DB_USER=zblog DB_PASSWORD=你的密码 mvn spring-boot:run
```

### 3. 把 GitHub 上的文章搬过来

```bash
cd server
JAVA_HOME="C:/Program Files/Android/Android Studio/jbr" mvn spring-boot:run -Dspring-boot.run.arguments=--migrate
```

会拉取全部 issues、标签、评论和站长信息写进库，跑完自己停下。**幂等**，重复跑不会产生
重复数据，中途被 GitHub 限流了直接重跑即可。原 issue 编号会被保留，所以旧链接
`#/post/12` 迁移后依然有效。

没配 token 的话限流是 60次/小时，文章多的话配一个会快很多：

```bash
GITHUB_TOKEN=ghp_xxx mvn spring-boot:run -Dspring-boot.run.arguments=--migrate
```

### 4. 前端切过来

编辑根目录 `config.js`：

```js
apiBase: 'http://localhost:8080',
```

刷新页面。此时博客已经完全跑在你自己的数据库上，不再有任何 GitHub 请求。
想切回去，把 `apiBase` 改回空字符串即可 —— 两种模式随时可逆。

---

## 测试

```bash
cd server
JAVA_HOME="C:/Program Files/Android/Android Studio/jbr" mvn test
```

20 个集成测试，跑在 H2 的 PostgreSQL 兼容模式上，会真实执行 `V1__init.sql`，
所以建表脚本和实体映射是一起被验证的，不需要本地装 PostgreSQL。

测试断言的依据全部来自前端真实调用点，比如「label.color 不能带 `#`」对应
`render.js:306`，「头像 URL 必须自带查询串」对应 `render.js:401` 那句
`${issue.user.avatar_url}&s=40`。改动 DTO 前先看一眼这些用例。

---

## 部署到服务器

```
nginx (443, 证书 + 静态文件)
  ├── /            → 前端静态文件（index.html / js / css）
  └── /api/        → 反代到 127.0.0.1:8080
```

打包成可执行 jar：

```bash
mvn clean package
java -jar target/zblog-server-2.0.0.jar
```

生产环境务必用环境变量把这几个配上：

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` / `DB_USER` / `DB_PASSWORD` | 数据库连接 |
| `ALLOWED_ORIGINS` | 你的域名，逗号分隔。**留空等于允许任意站点跨域读你的接口** |
| `SITE_URL` | 博客地址，用于生成文章链接 |

**记得配数据库备份。** 这是从 GitHub 搬到自己服务器后你新接手的责任 —— 以前 GitHub 帮你兜底，
现在没人兜了。最省事的做法是一条 `pg_dump` 定时任务。

---

## 后续（尚未实现）

当前完成的是「读」的部分：博客能完全脱离 GitHub 展示内容。还缺：

- 后台登录 + Markdown 编辑器（`users.password_hash` 字段已预留）
- 图片上传
- 访客评论提交接口（`comments.approved` 审核字段已预留）
- 草稿 / 定时发布（`posts.state`、`posts.pinned`、`posts.views` 字段已预留）

在此之前，写文章仍然在 GitHub Issues 上进行，然后重跑 `--migrate` 同步。
