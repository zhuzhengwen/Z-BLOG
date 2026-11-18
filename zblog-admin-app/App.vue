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
  --c-bg: #f5f7fa;          --c-surface: #ffffff;      --c-surface-2: #eef2f7;
  --c-surface-rgb: 255, 255, 255;  /* 半透明底栏/浮层要按面色调透明度，单独留一支 */
  --c-surface-elev: #ffffff;  /* 浮层/弹层：暗色下比 surface 亮一档，靠明度分层 */
  --c-surface-press: #f6f8fb; --c-border: #dce3ec;     --c-avatar-empty: #edf2f8;
  --c-hairline: #e8edf3;
  --c-ink: #202b3b;         --c-text-dim: #56657a;     --c-text-faint: #65748a;  --c-text-mute: #6b788b;
  --c-primary: #345f91;     --c-primary-deep: #284b75; --c-primary-rgb: 52, 95, 145;
  --c-primary-tint: rgba(52, 95, 145, .10);
  --c-on-primary: #ffffff;  /* 主色块上的文字/图标；暗色下主色转亮，这里翻成深色 */
  --c-ok: #16a34a;          --c-warn: #d97706;         --c-danger: #dc2626;      --c-like: #ef4444;
  --c-online: #22c55e;      --c-online-rgb: 34, 197, 94;  /* 在线绿：与 ok 语义不同，单列一支 */

  /* 骨架屏：底色 + 扫光。暗色下白扫光要压到几乎不可见，否则整屏刺眼 */
  --c-skeleton: #e7edee;    --c-sheen: rgba(255, 255, 255, .55);
  /* 遮罩：抽屉 / 弹层背后压暗 */
  --c-scrim: rgba(12, 22, 26, .42);

  /* 高度阶梯：暗色里阴影几乎不可见，改用「更亮的面 + 描边」表达层级，
     两套值因此不同；组件统一引 $shadow-sm/$shadow-md 就能自动适配 */
  --e-1: 0 2rpx 8rpx rgba(24, 42, 66, .035);
  --e-2: 0 12rpx 36rpx rgba(24, 42, 66, .10);
  --e-up: 0 -2rpx 12rpx rgba(24, 42, 66, .025);

  background-color: var(--c-bg);
  color: var(--c-ink);
  font-family: -apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
  font-size: 15px;
}

@media (prefers-color-scheme: dark) {
  :root, page {
    --c-bg: #111720;        --c-surface: #19212d;      --c-surface-2: #232e3d;
    --c-surface-rgb: 25, 33, 45;
    --c-surface-elev: #222d3c;
    --c-surface-press: #242f3e; --c-border: #364356;   --c-avatar-empty: #242f3e;
    --c-hairline: #2c3849;
    --c-ink: #e9eef6;       --c-text-dim: #b0bdce;     --c-text-faint: #99a8bc;  --c-text-mute: #8c9bb0;
    --c-primary: #9abce8;   --c-primary-deep: #b0cbef; --c-primary-rgb: 154, 188, 232;
    --c-primary-tint: rgba(154, 188, 232, .14);
    --c-on-primary: #111720;
    --c-ok: #4ec78a;        --c-warn: #e0a45b;         --c-danger: #f0817f;      --c-like: #f56b6b;
    --c-online: #4ec78a;    --c-online-rgb: 78, 199, 138;

    --c-skeleton: #232831;  --c-sheen: rgba(255, 255, 255, .06);
    --c-scrim: rgba(0, 0, 0, .62);

    --e-1: 0 4rpx 18rpx rgba(0, 0, 0, .16);
    --e-2: 0 10rpx 34rpx rgba(0, 0, 0, .28);
    --e-up: 0 -4rpx 24rpx rgba(0, 0, 0, .16);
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
/* Appearance only: shared by native WebViews and H5, without changing geometry. */
button, uni-button, input, textarea { -webkit-tap-highlight-color: transparent; }
button:focus-visible, uni-button:focus-visible, [role="button"]:focus-visible {
  outline: 2px solid var(--c-primary);
  outline-offset: 2px;
}
input:focus-visible, textarea:focus-visible {
  outline: 2px solid var(--c-primary);
  outline-offset: 1px;
}
::selection { background: var(--c-primary-tint); color: var(--c-ink); }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
</style>
