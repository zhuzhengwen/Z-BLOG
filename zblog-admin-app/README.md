# Z-BLOG 手机端 App

两件事：**在手机上管站**，以及**一套社交**。

- **管站** —— 写文章、改文章、存草稿、置顶、传图片、删文章，以及导航菜单、
  文章标签、相册、音乐歌单、收藏链接、门户应用、用户审核、站点设置、个人信息。
  与网页后台基本一致，只有「页面搭建器」是 PC 独占。
- **社交** —— 朋友圈、通讯录、私信、加好友、别人的空间和文章页。
  对应后端 `/api/me/social/**`，任意登录用户都能用。

浏览端（门户、博客、照片墙）不在这个项目里：App 里点「博客」是拿 web-view
打开服务端的 `/blog.html`，所以**博客的手机端样式就是 App 里看到的样式**。
那个 web-view 不共享原生这边的登录态（原生走 Bearer token，webview 没有
会话 cookie），所以在 App 里看博客是访客身份，文章底下会显示「去登录」——
这是预期行为，不是 bug。

## 它连的是什么

必须连**自建的 Spring Boot 后端**（仓库里的 `server/`），不能直连 GitHub Issues：
管理操作要写库，GitHub 那条只读通道做不到。

认证走 **Bearer token**，不是网页后台那套 session cookie：打包成 APK 后
`uni.request` 既没有 cookie jar，也读不到 `XSRF-TOKEN`，session 那套在 App 里跑不通。

```
App  ──POST /api/admin/app/login (账号密码)──►  服务端
     ◄──────── token（明文只返回这一次）────────
App  ──Authorization: Bearer <token>─────────►  /api/admin/**
```

令牌在服务端只存 SHA-256 哈希，有效期 90 天，退出登录即吊销。

## 跑起来

### 1. 服务端先就绪

```bash
cd server
mvn spring-boot:run
```

首次启动会自动执行 Flyway 脚本，建出 `app_tokens`（App 令牌）、
`menus`（导航菜单）、`photos`（相册）和 `post_menus`（文章的菜单归属）四张表。

没设过密码就先设一个（Git Bash）：

```bash
ZBLOG_ADMIN_PASSWORD="你的密码" java -jar target/zblog-server.jar --set-password
```

### 2. App 跑起来

**用 HBuilderX 打开本目录**，运行到浏览器 / 模拟器 / 真机，或发行成 APK。

`npm run dev:h5` 这条路在本机跑不通 —— `package.json` 里 pin 的那批
DCloud 依赖已经从 npm 上撤了，装不下来。构建一律走 HBuilderX。

本地 H5 要登录时，请先在 HBuilderX **发行 → 网站 H5**，再在本目录运行
`npm run preview:h5`，打开 `http://127.0.0.1:8767/`。这个预览服务把
`/api` 同源转发到 `http://101.37.18.126`，避开浏览器对本地地址的跨域限制。
如需连接其他后端，可先设置环境变量 `ZBLOG_PREVIEW_API`。仅运行到浏览器的
HBuilderX 开发服务没有此代理，登录可能被跨域规则拦住。

### 3. 登录

服务器地址填**手机能访问到的地址**：

| 场景 | 填什么 |
|------|--------|
| 电脑浏览器调试 | `localhost:8080` |
| 手机真机调试 | 电脑的局域网 IP，如 `192.168.1.5:8080` |
| 正式部署 | 你的域名，如 `https://blog.example.com` |

真机上填 `localhost` 一定连不上 —— 那指的是手机自己。

## 真机注意事项

**Android 明文 HTTP**：Android 9+ 默认禁止 http。`manifest.json` 里已经开了
`usesCleartextTraffic: true` 供局域网调试用；正式发版建议换 https 域名，
然后把这个开关关掉。

**图标**：已经配好了。母图是 `static/app-icon.svg`，从它渲出的整套 PNG 放在
`unpackage/res/icons/`（17 个尺寸），`manifest.json` 直接指向那些文件。
`unpackage/` 在 `.gitignore` 里（构建产物），换台机器克隆后要先在 HBuilderX 的
「图标配置」里用 `static/app-icon-1024.png` 点一次自动生成，再打包。

**局域网连不上**时依次排查：手机和电脑是否同一个 Wi-Fi、电脑防火墙是否放行 8080、
服务端是否监听 `0.0.0.0`（默认是）。设置页里有「测试连接」可以直接验证。

## 目录

底部三个标签（消息 / 通讯录 / 朋友圈）加一页「我的」——
管站的入口都在「我的」页和它的左侧抽屉里。

```
pages/login          登录（服务器地址 + 账号密码）

── 社交 ───────────────────────────────────────────────
pages/tab-messages   会话列表；未读数、最近一条
pages/tab-contacts   通讯录：好友、待处理的好友请求
pages/tab-moments    朋友圈：好友动态、点赞评论
pages/tab-me         我的：头像栏、抽屉、各管理入口
pages/chat           聊天：文字/图片/窗口抖动、乐观发送、点头像进资料页
pages/add-friend     搜人、加好友
pages/user-profile   某人的资料卡（自己进去按「我」渲染）
pages/user-space     某人的空间：他的文章流
pages/article        文章详情（原生渲染，不是 web-view）

── 管站 ───────────────────────────────────────────────
pages/posts          文章列表：搜索、全部/已发布/草稿、下拉刷新、上拉翻页
                     点卡片进编辑；长按或点 ⋯ 出菜单（发布/转草稿、置顶、删除）
pages/editor         编辑器：标题、Markdown 正文、编辑↔预览、工具条、
                     相册选图上传、标签、显示在哪些菜单下、置顶、
                     存草稿/发布、未保存提醒
pages/menus          导航菜单：增删改、排序、显示/隐藏；标签型或链接型
pages/labels         文章标签：改名、配色、写描述；删除前提示还有多少篇在用
pages/photos         相册：多选上传、按相册筛选、大图预览、改信息、删除
pages/music          音乐：歌单增删排序，站长还能审核用户投稿
pages/links          收藏链接
pages/apps           门户应用：增删改、分组、排序
pages/users          用户审核：放行、停用
pages/site-settings  站点设置
pages/profile        个人信息：昵称、头像、简介、所在地、网站，以及改密码
pages/settings       账号、服务器地址、测试连接、退出登录
pages/webview        内嵌浏览器（博客、照片墙、外链应用都走它）

utils/auth.js     服务器地址 + 令牌的存取，登录/退出
utils/request.js  带令牌的请求封装，401 自动踢回登录页；图片上传
utils/me.js       「我的」共享状态：资料、是否站长、门户应用分组
utils/markdown.js 预览用的极简 Markdown 渲染（正文一律转义，不执行 HTML）
utils/format.js   相对时间、摘要、字数、轻触震动
utils/theme.js    主题色 + 深色判断，把主色注入成 CSS 变量
utils/icons.js    内联 SVG 图标 + 图标色阶（tone），深色自动翻转
```

## 外观怎么改

一句话：**颜色不要写死在页面里，改令牌**。

```
App.vue        明/暗两套色值（:root/page 两块）—— 换配色改这里
uni.scss       令牌名 → CSS 变量的映射，页面里只写 $ink / $surface / $primary…
theme.json     原生外壳（启动底色、系统导航栏）的明暗取值
utils/theme.js 用户选的主题色 → 运行时写到根节点，覆盖 App.vue 的默认主色
```

- **深色跟随系统**，没有 App 内开关：再加一个和系统打架的设置只会更糟。
- **主色一族是活的**：`$primary / $primary-deep / $primary-tint / $on-primary`
  会被用户在设置页选的颜色覆盖，深色下还会自动提亮（墨黑放暗底上看不见）。
  压在主色块上的文字一律用 `$on-primary`，它会按主色亮度自动黑白切换。
- **脚本里取色走色阶**：`this.$tone('faint')` / `this.$icon('search', 'faint')`，
  别在 JS 里写 hex —— 那批颜色 CSS 令牌够不到，写死就不会跟着深色翻转。
- **占位头像按账号取色**：`avatarBg(login)` 内联给底色（utils/avatar.js）。
  以前一律刷品牌主色，消息列表就成了一整列一模一样的黑方块——扫一眼谁也
  认不出谁。同一个人在哪一页都是同一支色，字母固定白。
- **固定色块上的白字例外**：红角标、彩色分类图标这些底色在明暗下都不变，
  它们的前景就该老老实实写 `#fff`。

## 已知取舍

- **工具条按光标插入**：App 端拿不到 textarea 的实时选区，所以加粗/引用这些
  是在光标处插入标记，而不是包裹选中文字。
- **预览是简化版 Markdown**：只覆盖标题、强调、引用、列表、代码块、图片、链接。
  表格等复杂语法在预览里不渲染，但正文照常保存，博客前台显示正常。
- **列表状态切换要先取全文**：列表接口返回的字段里 body 会参与提交，
  直接 PUT 会把正文清空，所以改状态时先 GET 整篇再提交。
