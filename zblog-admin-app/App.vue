<script>
import { isLoggedIn } from './utils/auth.js'
import { startNotify } from './utils/notify.js'
import { applyThemeVars } from './utils/theme.js'

export default {
  onLaunch(options) {
    // Android 13+ 发通知要先要权限，best-effort 申请一次
    this.ensureNotifyPermission()
    // 读一次存储里的主题色，注入成 CSS 变量（各页 onLoad 还会各自再注一次）
    applyThemeVars()
    // 首页固定是登录页；已有登录态直接进入功能首页。
    //
    // 但这一跳原来是无条件的，于是把深链接也一并抹掉了：
    // 浏览器里打开 /app/#/pages/family/family 会被弹回应用首页，刷新页面
    // 同样丢失当前位置，等于这个 H5 版的每一页都不能收藏、不能发给家人。
    // 只有「启动路径就是登录页」时才跳转 —— 那才是真正需要接管的情况。
    const entry = (options && options.path) || ''
    const atEntry = !entry || entry === 'pages/login/login' || entry === '/pages/login/login'
    if (isLoggedIn()) {
      if (atEntry) uni.reLaunch({ url: '/pages/home/home' })
      startNotify()
    }
  },
  onShow() {
    // 从后台回到前台：确保轮询在跑
    if (isLoggedIn()) startNotify()
  },
  onHide() {
    // 退到后台【不再停表】：正是后台时才需要往通知栏推提醒。
    // 系统会自行节流后台定时器，杀进程后收不到属预期（要离线推送才行）。
  },
  methods: {
    ensureNotifyPermission() {
      // #ifdef APP-PLUS
      try {
        const main = plus.android.runtimeMainActivity()
        const Build = plus.android.importClass('android.os.Build')

        // Android 8.0 (API 26+)：创建通知渠道，否则通知会被静默丢弃
        if (Build && Build.VERSION && Build.VERSION.SDK_INT >= 26) {
          const NotificationChannel = plus.android.importClass('android.app.NotificationChannel')
          const NotificationManager = plus.android.importClass('android.app.NotificationManager')
          const IMPORTANCE_HIGH = 4 // NotificationManager.IMPORTANCE_HIGH
          const channel = new NotificationChannel('moyu_msg', '消息通知', IMPORTANCE_HIGH)
          channel.setDescription('好友私信、好友请求、互动提醒')
          channel.enableVibration(true)
          const nm = main.getSystemService('notification')
          nm.createNotificationChannel(channel)
        }

        // Android 13+ (API 33+)：运行时请求通知权限
        if (Build && Build.VERSION && Build.VERSION.SDK_INT >= 33) {
          plus.android.requestPermissions(
            ['android.permission.POST_NOTIFICATIONS'],
            () => {}, () => {})
        }
      } catch (e) { /* iOS 或老系统无需处理 */ }
      // #endif
    },
  },
}
</script>

<style>
/* ── 全站配色令牌：明/暗两套，跟随系统深色自动切换 ──────────────
   uni.scss 里的 $ink/$bg/$surface… 都编译成 var(--c-x, 浅色兜底)，
   值在这里定义。改全站配色 = 改这两块。
   暗色镜像 Web(博客/门户)暗色调。
   兜底=浅色 hex：万一 app-plus 不继承 page 级变量，也只是回落浅色、不崩。

   主色（--c-primary 一族）是唯一「会被运行时覆盖」的一组：用户在设置页挑的
   主题色由 utils/theme.js#applyThemeVars() 写到 documentElement 上，优先级
   高于这里的默认值 —— 换主题于是真的换全站，不再只换底 tab。
   :root 与 page 两个选择器都写：app-plus / H5 / 小程序三端命中其一即可。 */
:root, page {
  --c-bg: #e9eff1;          --c-surface: #ffffff;      --c-surface-2: #e0e8ea;
  --c-surface-rgb: 255, 255, 255;  /* 半透明底栏/浮层要按面色调透明度，单独留一支 */
  --c-surface-elev: #ffffff;  /* 浮层/弹层：暗色下比 surface 亮一档，靠明度分层 */
  --c-surface-press: #f1f5f6; --c-border: #dce4e6;     --c-avatar-empty: #e3eaec;
  --c-hairline: #e6ecec;    /* 卡内分隔线：比 border 轻一档，但白卡上必须看得见 */
  --c-ink: #16232b;         --c-text-dim: #566a71;     --c-text-faint: #869aa1;  --c-text-mute: #b9c6c8;
  --c-primary: #1a1a1a;     --c-primary-deep: #000000; --c-primary-rgb: 26, 26, 26;
  --c-primary-tint: rgba(26, 26, 26, .10);
  --c-on-primary: #ffffff;  /* 主色块上的文字/图标；暗色下主色转亮，这里翻成深色 */
  --c-ok: #16a34a;          --c-warn: #d97706;         --c-danger: #dc2626;      --c-like: #ef4444;
  --c-online: #22c55e;      --c-online-rgb: 34, 197, 94;  /* 在线绿：与 ok 语义不同，单列一支 */

  /* 骨架屏：底色 + 扫光。暗色下白扫光要压到几乎不可见，否则整屏刺眼 */
  --c-skeleton: #e7edee;    --c-sheen: rgba(255, 255, 255, .55);
  /* 遮罩：抽屉 / 弹层背后压暗 */
  --c-scrim: rgba(12, 22, 26, .42);

  /* 高度阶梯：暗色里阴影几乎不可见，改用「更亮的面 + 描边」表达层级，
     两套值因此不同；组件统一引 $shadow-sm/$shadow-md 就能自动适配 */
  --e-1: 0 4rpx 18rpx rgba(15, 40, 45, .05);
  --e-2: 0 10rpx 34rpx rgba(15, 40, 45, .10);
  --e-up: 0 -4rpx 24rpx rgba(15, 23, 42, .05);

  background-color: var(--c-bg);
  color: var(--c-ink);
  font-family: -apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
  font-size: 15px;
}

@media (prefers-color-scheme: dark) {
  :root, page {
    --c-bg: #0e1013;        --c-surface: #16191f;      --c-surface-2: #1e222a;
    --c-surface-rgb: 22, 25, 31;
    --c-surface-elev: #1d2129;
    --c-surface-press: #262b34; --c-border: #2b303a;   --c-avatar-empty: #262b34;
    --c-hairline: #262b33;
    --c-ink: #e8eaee;       --c-text-dim: #9aa2ad;     --c-text-faint: #6f7883;  --c-text-mute: #4c545e;
    --c-primary: #6e9bf8;   --c-primary-deep: #4f7fe0; --c-primary-rgb: 110, 155, 248;
    --c-primary-tint: rgba(110, 155, 248, .14);
    --c-on-primary: #0e1013;
    --c-ok: #4ec78a;        --c-warn: #e0a45b;         --c-danger: #f0817f;      --c-like: #f56b6b;
    --c-online: #4ec78a;    --c-online-rgb: 78, 199, 138;

    --c-skeleton: #232831;  --c-sheen: rgba(255, 255, 255, .06);
    --c-scrim: rgba(0, 0, 0, .62);

    --e-1: 0 4rpx 18rpx rgba(0, 0, 0, .40);
    --e-2: 0 10rpx 34rpx rgba(0, 0, 0, .55);
    --e-up: 0 -4rpx 24rpx rgba(0, 0, 0, .45);
  }
}

/* 滚动条在移动端没有存在感，藏掉更干净 */
::-webkit-scrollbar { display: none; }

/* ── 触控目标兜底：≥ 44px (WCAG 2.5.5 / Apple HIG / Material)
   uni-app 里 button 默认高度会随 size 变，图标按钮/文字链常常只有 24-32rpx
   高，手指按不准。这里给所有 button 和显式声明可点击的元素加一层最小高度。
   密集列表里想收紧的行显式加 .compact 或写死高度即可覆盖。 */
uni-button,
button,
.tap-min {
  min-height: 44px;
  min-width: 44px;
}
</style>
