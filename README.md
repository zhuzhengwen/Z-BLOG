# Z-BLOG

> 一个自托管的个人站点：门户 + 博客 + 照片墙 + 后台 + 手机管理端，
> 打包成**一个 jar**，配一个 PostgreSQL 就能跑起来。

**在线站点**：由你自己的服务器提供 —— 本分支不再依赖 GitHub Pages。

---

## 这个分支是什么

`v2-springboot` 是**前后端一体的单体**：

```
java -jar zblog-server-2.0.0.jar
   └── 门户首页 / 博客 / 照片墙 / 后台管理 / 接口 / 上传目录   全在这一个进程里
```

不需要单独部署静态文件，也不必配 nginx 转发静态资源 —— nginx 只做 TLS 和反代。

### 和老版本（`main` 分支）的关系

老版本是「GitHub Issues 当数据库 + GitHub Pages 托管」的纯静态站：写文章＝开 Issue，
零成本但也零控制权 —— 不能上传图片、不能有注册用户、不能有后台。

v2 把数据搬进了自己的 PostgreSQL，换来的是：后台管理、图片上传、多用户、
评论点赞、页面搭建器、手机 App。代价是你得自己管一台服务器和数据库备份
（**记得配 `pg_dump` 定时任务**，以前这活是 GitHub 替你干的）。

老站的文章可以一条命令搬过来，见 [server/README.md](server/README.md) 的 `--migrate`。

---

## 功能一览

### 门户（`/`）

- 应用图标网格：每个「应用」一个磁贴，按应用类型分组、组间可排序
- 应用类型有三种：**博客**、**相册**、**网址**（外链或站内任意地址）
- 登录 / 注册（是否开放注册、注册页提示语都在后台配）
- 站长名片、贡献热力图、最近发布
- 每个注册用户都有自己的空间：`/?u=登录名`

### 博客（`/blog.html`）

- 原生 JS 单页应用，hash 路由，无构建工具
- **巨幕开场**：光球 / 光环 / 细网格 / 星点 / 鼠标柔光斑 / 标题逐字亮起，
  滚一下、点「开始阅读」、或按空格 / PageDown / ↓ / Esc 落幕
- **桌面三栏外壳**（≥1201px）：整页不滚，左栏（名片 + 站点信息）、中列（正文）、
  右栏（最近照片 / 标签 / 链接 / 音乐）各滚各的，内容靠近顶栏与页脚时自己淡出
- ≤1200px 退回整页滚动的堆叠版式；≤768px 是手机版（汉堡抽屉）
- 文章列表、分类菜单、标签筛选、分页；顶栏搜索：输入＝就地过滤本页，回车＝搜全站
- 文章详情：Markdown + 代码高亮、图片灯箱、点赞人头像墙、评论；
  **登录后可以点赞和评论**，未登录显示去门户登录的入口
- 照片墙（`#/photos`）、关于我（`#/about`）、搭建页面（`#/p/{slug}`）
- 背景音乐播放器：歌单、上一首 / 下一首、进度可拖、网易云外链那种版式；
  是否「打开即播」由后台开关决定（浏览器拦截自动播放时，首次点击 / 滚动会自动接上）
- 暗黑模式（跟随系统、刷新不闪烁）、主题色拾色器，偏好存 `localStorage`

### 照片墙（`/photos.html`）

按年月筛选、灯箱预览；数据是「相册里上传的照片」和「带图文章正文里的图」的并集。

### 后台（`/admin`）

左侧菜单分两组：

| 组 | 里面有什么 |
|---|---|
| **应用** | 每个应用自己的管理页。博客＝文章 / 栏目菜单 / 标签管理 / 图片管理 / 关于我；相册＝照片；网址＝没有内容要管 |
| **站点** | 用户（注册审核、停用）、音乐（歌单 + 用户投稿审核 + 自动播放开关）、页面（区块搭建器）、应用类型、门户外观、登录与注册、备案信息、站点信息 |

- 文章编辑器：Markdown 实时预览、工具条、`Ctrl+S` 保存、图片**直接粘贴**上传、
  草稿态、置顶、勾选显示在哪些菜单下
- 页面搭建器：左区块库 / 中画布 / 右属性面板，自带 8 个区块；
  `slug=home` 的页面一旦发布就接管站点首页
- 区块类型只定义在 `js/blocks.js` 一处，前台和后台共用；后端完全不认识区块类型

### 手机管理端（`zblog-admin-app/`）

uni-app 写的 App，除了在手机上管站，还带一套社交：朋友圈、通讯录、私信、加好友、
用户空间。详见 [zblog-admin-app/README.md](zblog-admin-app/README.md)。

### 账号与权限

- **站长**（`users.is_owner`）：`/api/admin/**`，管全站所有人的内容
- **注册用户**：`/api/me/**`，只管自己空间里的东西；注册后需站长审核
- 写操作要 CSRF token（网页端）或 Bearer token（App 端）

---

## 目录结构

```
Z-BLOG/
├── server/                             # 单体：一个 jar 跑起整个站点
│   ├── pom.xml
│   └── src/main/
│       ├── java/com/zblog/
│       │   ├── api/                    #   前台公开只读接口（/api/posts、/api/site/**）
│       │   ├── admin/                  #   站长后台（/api/admin/**）
│       │   ├── account/                #   注册登录、个人空间（/api/me/**）、社交
│       │   ├── domain/ repo/ config/
│       │   └── migrate/                #   --migrate / --set-password
│       └── resources/
│           ├── db/migration/           # Flyway 建表脚本
│           └── static/                 # ← 前端全在这里
│               ├── index.html          #   门户首页
│               ├── blog.html           #   博客（SPA）
│               ├── photos.html         #   照片墙独立页
│               ├── config.js           #   前端兜底配置（apiBase: '/'）
│               ├── css/style.css       #   全站样式（分节编号，节末有说明注释）
│               ├── css/vendor/         #   自托管的 highlight.js 配色
│               ├── js/
│               │   ├── api.js          #   接口封装（内存缓存 + 并发去重）
│               │   ├── render.js       #   渲染函数
│               │   ├── blocks.js       #   区块注册表（搭建器 + 前台共用）
│               │   ├── modules.js      #   应用类型注册表（门户 + 后台共用）
│               │   ├── app.js          #   博客路由、列表、搜索、评论点赞
│               │   ├── portal.js       #   门户
│               │   ├── effects.js      #   巨幕、滚动进度、入场动画
│               │   ├── music.js  photos.js  interactions.js
│               │   └── vendor/         #   自托管的 marked / DOMPurify / highlight.js
│               └── admin/              #   后台管理界面
├── zblog-admin-app/                    # 手机管理端（uni-app，HBuilderX 构建）
├── deploy/                             # 服务器部署脚本与文档
└── uploads/                            # 上传的图片（运行时生成）
```

---

## 快速开始（本地）

### 1. 准备

- **JDK 8**。`mvn` 必须看到 JDK 而不是 JRE，否则报「没有编译器」：
  ```bash
  JAVA_HOME="C:\Program Files\Java\jdk1.8.0_341" mvn -v
  ```
- **PostgreSQL**，建一个库：
  ```bash
  psql -U postgres -c "CREATE DATABASE zblog;"
  ```

### 2. 起服务（表会自动建）

```bash
cd server
mvn spring-boot:run
```

密码不是默认的 `postgres` 时用环境变量覆盖，别写进仓库：

```bash
DB_USER=postgres DB_PASSWORD="你的密码" mvn spring-boot:run
```

Flyway 首次启动会把表全建好。访问 <http://localhost:8080/health> 应返回 `{"ok":true}`。

### 3. 设一个后台密码

```bash
cd server
ZBLOG_ADMIN_PASSWORD="你的密码" java -jar target/zblog-server-2.0.0.jar --set-password
```

密码以 BCrypt 存库，明文不落库，至少 8 位。用户名就是站长的登录名。

### 4. 打开

| | |
|---|---|
| 门户 | <http://localhost:8080/> |
| 博客 | <http://localhost:8080/blog.html> |
| 后台 | <http://localhost:8080/admin> |

### 5. 跑测试

```bash
cd server
JAVA_HOME="C:\Program Files\Java\jdk1.8.0_341" mvn -o test
```

118 个集成测试，跑在 H2 的 PostgreSQL 兼容模式上，会真实执行建表脚本 ——
**不需要本机 PostgreSQL，也不需要知道数据库密码**。验证后端改动优先跑它。

---

## 使用

### 写一篇文章

后台 → 应用 → 博客 → 文章 → 新建。标题 + Markdown 正文，图片可以直接往编辑器里粘。
右侧能选标签、勾选显示在哪些栏目下、置顶、存草稿。草稿不出现在前台。

**文章出现在哪个栏目下**有两条路径，满足其一即可（并集）：

1. 文章带着该栏目绑定的标签
2. 在编辑器里显式勾选了该栏目

### 传照片

后台 → 应用 → 相册（或博客 → 图片管理）→ 上传，支持多选和拖拽，按相册分组。
上传时没填标题就用原始文件名当标题。前台照片墙会把它和文章正文里的图合并展示。

### 配歌单

后台 → 站点 → 音乐：上传或填直链、排序、封面；开关「打开即自动播放」。
注册用户也能投稿，站长在同一页审核。

> 浏览器默认禁止带声音的媒体在用户交互前自动播放。被拦截时播放器会显示
> 「♪ 点一下，开始听歌」，首次点击 / 滚动 / 按键就会自动接上。
> 手动暂停过一次后不再自动接管（记在 `localStorage` 的 `zblog_music_paused`）。

### 改导航

后台 → 应用 → 博客 → 栏目菜单：增删、排序、显示 / 隐藏。菜单可以指向
标签、页面（`page` 型，前台走 `#/p/{slug}`）或任意链接。

### 搭一个页面

后台 → 站点 → 页面：拖区块、配参数、保存、发布。`slug=home` 发布后接管站点首页；
想在门户放一个入口，就建一条指向 `/blog.html#/p/{slug}` 的「网址」应用。

> **「自定义 HTML」区块不转义**，写进去什么就往页面里插什么。
> 因此别把后台账号给不完全信任的人 —— 那等价于给了在前台执行任意脚本的权限。

### 门户上加一个应用

后台 → 总览 → 新建应用：选类型（博客 / 相册 / 网址）、填名称和参数、挑一个应用类型分组。
应用类型的形状定义在 `js/modules.js`，门户和后台读的是同一份。

### 外观

- 暗黑模式：顶栏月亮 / 太阳图标，跟随系统，刷新不闪烁
- 主题色：拾色器，全站由 `--primary` 派生（改色不用碰组件样式）
- 门户背景图与压暗强度：后台 → 站点 → 门户外观

---

## 部署

推送到 `v2-springboot` 且改动命中 `server/**` 时，
[GitHub Actions](.github/workflows/deploy.yml) 会自动：
打包 jar → scp 上传 → `systemctl restart zblog` → 健康检查。

需要在仓库 Secrets 里配 `SERVER_HOST` / `SERVER_USER` / `SERVER_SSH_KEY`（可选 `SERVER_PORT`）。

手动部署、systemd 单元、nginx 配置、绑域名和证书见：

- [server/README.md](server/README.md) — 后端细节、迁移、后台、认证设计
- [deploy/DEPLOY-GUIDE.md](deploy/DEPLOY-GUIDE.md) — 服务器部署步骤
- [deploy/BIND-DOMAIN.md](deploy/BIND-DOMAIN.md) — 域名与 HTTPS

生产环境务必用环境变量配好 `DATABASE_URL` / `DB_USER` / `DB_PASSWORD` /
`ALLOWED_ORIGINS` / `SITE_URL`，其中 **`ALLOWED_ORIGINS` 留空等于允许任意站点跨域读你的接口**。

---

## 技术栈

| | |
|---|---|
| 后端 | Spring Boot 2.7.18 + Java 8、Spring Data JPA、Flyway、Spring Security |
| 数据库 | PostgreSQL（测试跑 H2 的 PG 兼容模式） |
| 前端 | 原生 HTML / CSS / JavaScript，无框架、无构建工具 |
| Markdown / 高亮 / 消毒 | marked、highlight.js、DOMPurify（**均自托管**，见下） |
| 手机端 | uni-app（Vue 2），HBuilderX 构建 |
| 访客统计 | 不蒜子 |

> 前端依赖一律自托管在 `js/vendor` 和 `css/vendor`：`<head>` 里的外链样式表是
> **阻塞首屏渲染**的，而 cdnjs / Google Fonts 在国内不稳，一旦连接超时就是白屏几秒。

---

## 参考与致谢

- 灵感来源：[Gmeek](https://github.com/Meekdai/Gmeek)
- 老版本（GitHub Issues 驱动）见 `main` 分支

---

## License

MIT © 2026 Z-BLOG

（仓库里目前没有 LICENSE 文件，想正式声明的话补一个 MIT 全文即可。）
