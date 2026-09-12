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

改完跑 `mvn test`，118 个测试全过就说明没漏。

---

## 单体结构

前端和后端在同一个 Maven 模块里，前端就放在 Spring Boot 的标准静态资源目录下：

```
server/src/main/
├── java/com/zblog/…              后端
└── resources/
    ├── db/migration/             Flyway 脚本
    └── static/                   ← 前端全在这里，Boot 直接对外提供
        ├── index.html            门户首页（应用图标网格）
        ├── blog.html             博客（SPA，门户里的一个应用）
        ├── photos.html           照片墙独立页
        ├── config.js             前端配置（apiBase: '/'，同源）
        ├── css/style.css
        ├── js/                   api / render / blocks / app …
        └── admin/                后台管理界面
```

`java -jar zblog-server.jar` 起来就是完整的博客：页面、接口、后台、上传目录全在一个进程里，
不需要另外部署静态文件，也不必配 nginx 转发。

> 早期版本把页面放在仓库根目录，构建时用 `maven-resources-plugin` 复制进 jar，
> 为的是和 GitHub Pages 那套静态站共用一份前端。代价是**改完源文件不重新构建就看不到效果**，
> 排查起来极其费解，而且两边其实早就各自演化了。现在已经取消，前端只有 `static/` 这一份。

**改完前端要让运行中的服务看到，得让 Maven 把 `resources/` 刷进 `target/classes/`：**

```bash
# 重启服务（自带这一步）
mvn spring-boot:run

# 或者服务不重启，只刷静态资源 —— 改 HTML/CSS/JS 时够用
mvn process-resources
```

改了 Java 代码则必须重启。

---

## 前台接口（已经不是 GitHub 兼容层了）

v1 迁到 v2 时，后端曾经把自己**伪装成 api.github.com**（`/repos/{owner}/{repo}/issues`、
`Link` 分页头、`search` 的查询语法…），图的是前端一行不用改。数据早就不在 GitHub 了，
那层壳只会让每个读代码的人先问一句「我们跟 GitHub 什么关系」，**现在已经拆掉**。

现在就是普通 REST，分页信息放在响应体里（不用再读 `Link` 头，CORS 里也就不必额外暴露它）：

| 端点 | 说明 |
|---|---|
| `GET /api/posts` | 文章列表。`u`（谁的空间）、`state`、`label`、`menu`、`q`、`page`、`perPage`、`sort`、`direction`；响应体带 `items` / `total` / `hasNext` |
| `GET /api/posts/{number}` | 文章详情 |
| `GET /api/posts/{number}/comments` | 评论（只给已审核的） |
| `GET /api/posts/{number}/likers` | 点赞的人 |
| `GET /api/labels` | 标签 |
| `GET /api/site/config` `/menus` `/photos` `/profile` `/pages` `/pages/{slug}` `/apps` `/music` | 站点侧的公开只读数据 |
| `GET /api/auth/me` | 当前登录者；未登录返回 200 + `login: null`（不是 401） |

写操作在另外两组下：站长走 `/api/admin/**`，任意登录用户走 `/api/me/**`
（自己的文章、相册、音乐投稿，以及点赞评论 `/api/me/social/posts/{n}/…`）。

---

## 快速开始

### 0. JDK

要 **JDK 8**，而且 `mvn` 必须看到的是 JDK 而不是 JRE。本机 PATH 上的 `java` 是
JRE，直接跑 `mvn` 会报「没有编译器」（`No compiler is provided in this environment`），
所以命令前面显式带上 `JAVA_HOME`：

```bash
JAVA_HOME="C:Program FilesJavajdk1.8.0_341" mvn -o test
```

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

配置文件只有 `src/main/resources/application.yml` 一个（原来的 `application-local.yml` 已合并进来，
开发和生产共用）。本地开发默认连本机 PostgreSQL 的 `postgres/postgres`，通常**不用改任何东西**。

如果你的本机 PostgreSQL 密码不是 `postgres`，建议用环境变量覆盖（不写进仓库）：

```powershell
# PowerShell
$env:DB_USER="postgres"; $env:DB_PASSWORD="你的密码"; mvn spring-boot:run
```

```bash
# Git Bash / Linux
DB_USER=postgres DB_PASSWORD="你的密码" mvn spring-boot:run
```

### 3. 启动（表会自动建）

```bash
cd server
mvn spring-boot:run
```

Flyway 会在首次启动时执行 `V1__init.sql` 建好全部表。
访问 http://localhost:8080/health 应返回 `{"ok":true}`。

### 4. 把 GitHub 上的文章搬过来

先停掉上一步的进程（端口会冲突），然后：

```bash
cd server
mvn spring-boot:run -Dspring-boot.run.arguments=--migrate
```

会拉取全部 issues、标签、评论和站长信息写进库，跑完自己停下。**幂等**，重复跑不会产生
重复数据，中途被 GitHub 限流了直接重跑即可。原 issue 编号会被保留，所以旧链接
`#/post/12` 迁移后依然有效。

没配 token 的话限流是 60次/小时。文章多的话去 GitHub 生成一个只读 token，
用环境变量 `ZBLOG_GITHUB_TOKEN` 传进去。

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

118 个集成测试，跑在 H2 的 PostgreSQL 兼容模式上，会真实执行 `V1__init.sql`，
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

也可以设环境变量 `ZBLOG_ADMIN_PASSWORD`，或在 `application.yml` 里配 `zblog.admin.password`
（注意 `application.yml` 在仓库里，别把密码写死进去）。

### 进入后台

正常启动服务后访问 **http://localhost:8080/admin**

功能：

| | |
|---|---|
| 页面 | 区块化搭建器：左区块库、中画布、右属性面板，拖着拼页面 |
| 文章列表 | 含草稿，支持搜索、分页、置顶标记 |
| 编辑器 | Markdown 实时预览，快捷工具条，`Ctrl+S` 保存 |
| 图片 | 点击上传或**直接粘贴**，自动插入 Markdown |
| 草稿 | 存为草稿后不出现在博客前台 |
| 菜单 | 自定义博客导航：增删、排序、显示/隐藏，可指向标签或任意链接 |
| 文章归属 | 编辑器里除了打标签，还能直接勾选这篇文章显示在哪些菜单下 |
| 标签 | 改名、配色、写描述；改名是原地修改，已用该标签的文章自动跟着变 |
| 相册 | 直接上传照片（支持拖拽、多选），按相册分组，不必先写文章 |
| 个人信息 | 昵称、头像、简介、所在地等，保存后前台立即生效；也可在这里改密码 |

左侧菜单分**应用**和**站点**两组：

- **应用** —— 每个应用自己的管理页，由 `js/modules.js` 的 `adminTabs` 定义。
  博客＝文章 / 栏目菜单 / 标签管理 / 图片管理 / 关于我；相册＝照片；网址＝没有内容要管。
- **站点** —— 不属于任何单个应用的：用户（注册审核、停用）、音乐（歌单 + 用户投稿审核 +
  自动播放开关）、页面、应用类型、门户外观、登录与注册、备案信息、站点信息。

手机管理 App（`zblog-admin-app/`）覆盖其中大部分，入口在 App 的「我的」页和左侧抽屉里；
页面搭建器只做了 PC 端。

### 页面搭建器

后台「页面」那一栏是个三栏工作台：左边区块库、中间画布、右边属性面板。
点或拖一个区块进画布，在右侧配参数，保存后前台立刻是那个样子。

**区块类型定义在 `js/blocks.js`，只有这一处。** 每个区块声明三样东西：
`fields`（有哪些可配参数）、`summary`（画布上显示成什么样）、`render`（前台渲染成什么 HTML）。
后台属性面板照着 `fields` 生成表单，前台照着 `render` 出页面 —— 加一个新区块只改这一个文件，
不存在「前端加了字段后台忘了加」这种对不上的情况。**后端完全不认识区块类型**，
`pages.layout` 只校验「是不是 JSON 数组、大不大」，别的原样存取。

自带 8 个区块：欢迎横幅、提示条、富文本、自定义 HTML、文章列表、照片墙、站长名片、间距分隔线。
其中文章列表可以按「全部 / 某个菜单下 / 某个标签」取数，照片墙按相册取数 —— 数据源都接的是
前面几节那套后台数据，不必再单独配一遍。

页面有草稿态：**没发布的页面前台一律 404**。`slug` 为 `home` 的页面是保留页，
一旦发布就接管站点首页；没发布时前台仍按原来的文章列表渲染。升级后数据库里会预置一份
首页草稿（欢迎横幅 + 文章列表），改顺手了再点发布，所以升级本身不会改变前台任何东西。

菜单类型新增了 `page`，目标填页面的 slug，前台走 `#/p/{slug}`。

预览用的是 iframe 套真实前台，不做第二套渲染 —— 所见即最终效果，代价是只能看到已保存的版本，
有未保存改动时会提示一句。

两点要知道：

- **「自定义 HTML」区块不转义**，写进去什么就往页面里插什么。这是它存在的全部意义
  （嵌第三方组件），能编辑它的只有登录后台的站长本人，等价于直接改模板。
  但也因此：**别把后台账号给不完全信任的人**，那等于给了在前台执行任意脚本的权限。
- 搭建器只做了 PC 端。手机管理 App 目前仍是文章、菜单、标签、相册、个人信息那五块，
  页面搭建要在电脑上做。

### 菜单、相册与前台的关系

- 导航菜单存在 `menus` 表，前台启动时读 `GET /api/site/config`，
  拿不到就回退到 `config.js` 里写死的 `categories`
  —— GitHub Pages 那套静态站没有后端，走的正是这条回退路径。
- 相册照片存在 `photos` 表，前台照片墙把它和「带 `image` 标签的文章正文里的图」
  合并展示，按时间倒序。
- 个人信息就是 `users` 表里 `is_owner` 的那一行，公开接口 `/users/{login}` 读的也是它。

对应的公开只读接口：`/api/site/menus`、`/api/site/photos`、`/api/site/profile`、
`/api/site/pages`、`/api/site/pages/{slug}`、`/api/site/config`。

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

- 定时发布
- 上传图片的清理（删文章不会删已上传的图片）
- 游客（未登录）评论 —— 现在评论和点赞都要求先登录，走
  `/api/me/social/posts/{n}/comments`；`comments.approved` 审核字段已预留
