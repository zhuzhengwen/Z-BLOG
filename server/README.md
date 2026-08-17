# Z-BLOG v2 后端（Spring Boot 单体）

把博客数据从 GitHub Issues 搬到 PostgreSQL，同时**保持前端一行不改**。

技术栈：**Spring Boot 2.7.18 + Java 8** + Spring Data JPA + Flyway + PostgreSQL。

---

## ⚠️ 关于版本：为什么停在 Spring Boot 2.7

因为**部署服务器只有 Java 8**。Spring Boot 3.x 最低要求 Java 17，2.7 是最后一个支持
Java 8 的大版本。

代价必须说清楚：**Spring Boot 2.7.x 已于 2023 年 11 月结束开源维护**，此后发现的安全
漏洞不再有官方补丁。如果这个后端会暴露在公网上，请务必：

- 放在 nginx 后面，只开放必要端口
- 关注 [Spring Security Advisories](https://spring.io/security)，必要时手动升级单个依赖
- 有条件就尽快让服务器装上 JDK 17

### 将来升级到 Spring Boot 3 的路径

服务器能装 JDK 17 之后，逆向做一遍即可，都是机械替换：

1. `pom.xml`：parent 版本 → `3.4.1`，`java.version` → `17`，
   补上 `flyway-database-postgresql` 依赖（Flyway 10 把 PG 支持拆成独立构件了）
2. 全局替换 `javax.persistence` → `jakarta.persistence`、
   `javax.servlet` → `jakarta.servlet`
3. DTO 可以改回 `record`（更简洁，但非必须）
4. `GithubMigrationRunner` 可以从 `RestTemplate` 换回 `java.net.http.HttpClient`

改完跑 `mvn test`，20 个测试全过就说明没漏。

---

## 两套站并存

同一个仓库里现在有两套可独立运行的博客，界面完全一样，数据来源不同：

| | GitHub Pages 静态站 | Spring Boot 单体 |
|---|---|---|
| 入口 | 仓库根目录 `index.html` | `java -jar` 后访问 `http://localhost:8080` |
| 数据 | GitHub Issues API | PostgreSQL |
| 配置 | 根目录 `config.js`（`apiBase: ''`） | `server/src/main/frontend/config.js`（`apiBase: '/'`） |
| 部署 | GitHub Pages | 一个 jar，自带 Tomcat 和页面 |
| 限流 | 60次/小时 | 无 |

**页面代码只有一份。** 构建时 `maven-resources-plugin` 从仓库根目录取
`index.html` / `photos.html` / `css` / `js` 打进 jar 的 `static/`，所以两套站的
界面不会各自演化。唯一被覆盖的是 `config.js` —— 单体需要同源的 `apiBase: '/'`。

改前端样式时正常改根目录那份，重新 `mvn package` 单体就同步了。

---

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

## 快速开始

### 0. JDK

本机默认的 `java` 就是 1.8，**直接跑 `mvn` 即可，不需要设 `JAVA_HOME`**。

IDEA 里记得把 Project SDK 也设成 JDK 8（`File → Project Structure → Project`，
Language level 选 8），并检查
`Settings → Build Tools → Maven → Runner → JRE` 是同一个。
用 JDK 25/26 会报 `TypeTag :: UNKNOWN` —— 那是 Lombok 不认识新版 javac 的内部结构。

### 1. 准备 PostgreSQL

本机已装 PostgreSQL 14（`D:\pgsql`，服务 `postgresql-x64-14`）。建库：

```bash
/d/pgsql/bin/psql.exe -U postgres -c "CREATE DATABASE zblog;"
```

`psql` 不在 PATH 上，用全路径。想单独建用户的话：

```sql
CREATE USER zblog WITH PASSWORD '你的密码';
CREATE DATABASE zblog OWNER zblog;
```

### 2. 填本地配置

`src/main/resources/application-local.yml`（已在 `.gitignore` 中，可以放心写密码）：

```yaml
spring:
  datasource:
    url: jdbc:postgresql://localhost:5432/zblog
    username: postgres
    password: 你的密码
```

### 3. 启动（表会自动建）

```bash
cd server
mvn spring-boot:run -Dspring-boot.run.profiles=local
```

Flyway 会在首次启动时执行 `V1__init.sql` 建好全部表。
访问 http://localhost:8080/health 应返回 `{"ok":true}`。

### 4. 把 GitHub 上的文章搬过来

先停掉上一步的进程（端口会冲突），然后：

```bash
cd server
mvn spring-boot:run -Dspring-boot.run.profiles=local -Dspring-boot.run.arguments=--migrate
```

会拉取全部 issues、标签、评论和站长信息写进库，跑完自己停下。**幂等**，重复跑不会产生
重复数据，中途被 GitHub 限流了直接重跑即可。原 issue 编号会被保留，所以旧链接
`#/post/12` 迁移后依然有效。

没配 token 的话限流是 60次/小时。文章多的话去 GitHub 生成一个只读 token，
填进 `application-local.yml` 的 `zblog.github.token`。

### 5. 打开博客

直接访问 **http://localhost:8080** 即可 —— 页面由这个服务自己托管，
不需要 Live Server，也不需要改根目录的 `config.js`。

> 如果访问 `/` 返回 404，说明用的是没打进前端的旧 jar，
> 重新 `mvn clean package` 一次即可。

想让 GitHub Pages 那套静态站也连本地后端（一般没必要），
再去改根目录 `config.js` 的 `apiBase`。

---

## 测试

```bash
cd server
mvn test
```

20 个集成测试，跑在 H2 的 PostgreSQL 兼容模式上，会真实执行 `V1__init.sql`，
所以建表脚本和实体映射是一起被验证的，不需要本地装 PostgreSQL。

测试断言的依据全部来自前端真实调用点，比如「label.color 不能带 `#`」对应
`render.js:306`，「头像 URL 必须自带查询串」对应 `render.js:401` 那句
`${issue.user.avatar_url}&s=40`。改动 DTO 前先看一眼这些用例。

---

## 部署到服务器

jar 里已经带了前端页面，所以 nginx 只需做 TLS 终止和反代，不用再管静态文件：

```
nginx (443, 证书)
  └── /   → 反代到 127.0.0.1:8080   （页面和 API 都在这里）
```

打包成可执行 jar（自带 Tomcat 和前端页面，服务器上有 Java 8 运行时即可）：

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

## 后台管理

### 第一次使用：设置密码

密码走环境变量，避免留在命令行历史和进程列表里：

```bash
# Git Bash
ZBLOG_ADMIN_PASSWORD="你的密码" java -jar target/zblog-server-2.0.0.jar --set-password
```

```powershell
# PowerShell
$env:ZBLOG_ADMIN_PASSWORD="你的密码"; java -jar target/zblog-server-2.0.0.jar --set-password
```

密码以 BCrypt 哈希存进 `users.password_hash`，明文不落库。至少 8 位。
跑完自动退出。登录用户名就是站长的 GitHub 用户名（`zhuzhengwen`）。

也可以写进 `application-local.yml` 的 `zblog.admin.password`（该文件已被 gitignore）。

### 进入后台

正常启动服务后访问 **http://localhost:8080/admin**

功能：

| | |
|---|---|
| 文章列表 | 含草稿，支持搜索、分页、置顶标记 |
| 编辑器 | Markdown 实时预览，快捷工具条，`Ctrl+S` 保存 |
| 图片 | 点击上传或**直接粘贴**，自动插入 Markdown |
| 草稿 | 存为草稿后不出现在博客前台 |
| 菜单 | 自定义博客导航：增删、排序、显示/隐藏，可指向标签或任意链接 |
| 文章归属 | 编辑器里除了打标签，还能直接勾选这篇文章显示在哪些菜单下 |
| 标签 | 改名、配色、写描述；改名是原地修改，已用该标签的文章自动跟着变 |
| 相册 | 直接上传照片（支持拖拽、多选），按相册分组，不必先写文章 |
| 个人信息 | 昵称、头像、简介、所在地等，保存后前台立即生效；也可在这里改密码 |

顶栏的五个标签页对应这几块。手机管理 App（`zblog-admin-app/`）功能一致，
入口在「设置 → 站点管理」。

### 菜单、相册与前台的关系

- 导航菜单存在 `menus` 表，前台启动时读 `GET /api/site/config`，
  拿不到就回退到 `config.js` 里写死的 `categories`
  —— GitHub Pages 那套静态站没有后端，走的正是这条回退路径。
- 相册照片存在 `photos` 表，前台照片墙把它和「带 `image` 标签的文章正文里的图」
  合并展示，按时间倒序。
- 个人信息就是 `users` 表里 `is_owner` 的那一行，公开接口 `/users/{login}` 读的也是它。

对应的公开只读接口：`/api/site/menus`、`/api/site/photos`、`/api/site/profile`、`/api/site/config`。

### 文章出现在哪个菜单下

两条路径，**并集**关系，满足其一就会出现：

1. **靠标签**（老规矩）—— 菜单绑定一个标签名，文章带上那个标签就会出现在该菜单下
2. **显式指定** —— 编辑器里勾选菜单，关系存在 `post_menus` 表

留着第一条是因为去掉它会让所有没手动挂过菜单的老文章一夜之间从导航里消失。
加上第二条是因为「归属」和「打标签」本是两件事：想把某篇文章挂到「随笔」下，
不该被迫给它打一个在文章页上毫无意义的「随笔」标签。

查询走 `GET /repos/{owner}/{repo}/issues?menu={id}`（GitHub 没有这个参数，是本项目加的），
统计条数走搜索语法里的 `menu:{id}` 限定符。前端路由仍然是 `#/category/{标签名}`，
菜单 id 只作为查询参数补上去 —— 旧链接因此继续有效。

菜单被删除时，`post_menus` 上的 `ON DELETE CASCADE` 会清掉关联行，文章本身不受影响；
`menu={id}` 传了个已不存在的 id 则退化成不筛选，好过给用户一个空列表。

### 认证设计

用 **Session Cookie**，不用 JWT。页面和 API 同源，session 由服务端管理且
`HttpOnly`，JS 读不到；JWT 存 localStorage 反而给 XSS 留了偷 token 的口子。
单管理员博客没有跨域分发需求，JWT 只是徒增复杂度。

写操作要求 CSRF token（Spring Security 下发 `XSRF-TOKEN` cookie，
前端回传到 `X-XSRF-TOKEN` 头）。

### ⚠️ 后台编辑与 --migrate 的关系

`posts.source` 字段区分文章来源：

- `github` —— 由 `--migrate` 导入，重跑迁移会覆盖它
- `local` —— 在后台创建或编辑过，**迁移器会跳过**

所以你在后台改过的文章不会被下一次 `--migrate` 冲掉，日志里会显示
「跳过 #N（已在后台编辑过）」。

反过来说：一篇文章一旦在后台编辑，就不再跟随 GitHub Issues 更新了。

---

## 后续（尚未实现）

- 访客评论提交接口（`comments.approved` 审核字段已预留）
- 定时发布
- 上传图片的清理（删文章不会删已上传的图片）
