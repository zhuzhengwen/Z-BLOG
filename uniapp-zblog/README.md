# Z-BLOG UniApp 手机端

基于 UniApp + Vue2，支持编译为 **H5 网页** 和 **Android APK**。

自 v2 起，数据来源可切换：既能直连 GitHub Issues，也能走自建的 Spring Boot 后端
（见 [`../server/README.md`](../server/README.md)）。

---

## 先配置数据来源

编辑 `config.js` 的 `apiBase`：

```js
apiBase: '',                          // 直连 GitHub（受 60次/小时 限流）
apiBase: 'http://192.168.1.5:8080',   // 走自建后端
```

**真机调试有两个坑，先看清楚：**

1. **不能填 `localhost`**。手机上的 `localhost` 指手机自己，连不到你电脑。
   要填电脑在局域网里的 IP（Windows 上 `ipconfig` 看 IPv4 地址），
   并确认电脑防火墙放行了 8080 端口。

2. **Android 9+ 默认禁止明文 HTTP**。正式发版请用 `https://` 域名。
   局域网 `http://` 调试若被拦，在 HBuilderX 的 manifest.json 可视化界面
   「App 常用其他设置」里打开明文传输开关。
   （这个配置项的 JSON 键名各 HBuilderX 版本不一致，所以没有写死在仓库里。）

切到自建后端后，「设置 GitHub Token」入口会自动隐藏 —— 那是为绕开 GitHub 限流用的，
自建后端不存在这个问题。

---

## 快速开始

### 方式一：HBuilderX（推荐，打 APK 只能走这条）

1. 下载安装 [HBuilderX](https://www.dcloud.io/hbuilderx.html)
2. 打开 `uniapp-zblog/` 整个目录
3. 按上面说明改 `config.js`
4. **运行 → 运行到浏览器** → H5 预览
5. **运行 → 运行到手机或模拟器** → 真机调试
6. **发行 → 原生 App 云打包** → 生成 APK

### 方式二：命令行（vue-cli，只能出 H5）

```bash
cd uniapp-zblog
npm install
npm run dev:h5      # H5 开发预览
npm run build:h5    # H5 生产构建
```

---

## 功能

| 页面   | 功能                               |
|--------|------------------------------------|
| 首页   | 文章列表 + 分类筛选 + 下拉刷新 + 上拉加载更多 |
| 照片墙 | 双列瀑布流 + 原生全屏预览            |
| 分类   | 分类卡片 + 运行时间统计             |
| 搜索   | 关键词搜索                          |
| 详情   | Markdown 渲染 + 图片预览            |
| 我的   | 站长信息 + 主题色 + 背景音乐         |

---

## 打包 APK

1. 在 HBuilderX 中，菜单 **发行 → 原生 App 云打包**
2. 选择 Android 平台，填写包名（如 `com.yourname.zblog`）
3. 使用公共测试证书或自有证书
4. 等待云端打包完成，下载 APK 安装即可

> 打包前记得把 `config.js` 的 `apiBase` 换成公网可访问的 `https://` 地址，
> 否则装到别人手机上会连不上你的局域网 IP。
