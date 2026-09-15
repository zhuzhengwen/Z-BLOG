<script>
import { isLoggedIn } from './utils/auth.js'
import { startNotify } from './utils/notify.js'
import { getTheme } from './utils/theme.js'

export default {
  onLaunch() {
    // Android 13+ 发通知要先要权限，best-effort 申请一次
    this.ensureNotifyPermission()
    // 首次加载读一次存储里的主题色，广播给所有已挂载的组件（tab 栏等）
    try {
      const t = getTheme()
      uni.$emit('theme:change', t)
    } catch (_) { /* 环境不支持事件总线也不影响启动 */ }
    // 首页固定是登录页；已经登录过就直接换成消息 tab（微信式首页）
    if (isLoggedIn()) {
      uni.reLaunch({ url: '/pages/tab-messages/tab-messages' })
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
   暗色镜像 Web(博客/门户)暗色调，主色转蓝 #6e9bf8（与博客暗色一致）。
   兜底=浅色 hex：万一 app-plus 不继承 page 级变量，也只是回落浅色、不崩。
   已知限制：JS 生成的图标色(iconUri/$ink 常量)不随系统深色翻转，待后续。 */
page {
  --c-bg: #eef2f3;          --c-surface: #ffffff;      --c-surface-2: #e9eff0;
  --c-surface-press: #f2f6f6; --c-border: #e2e9ea;     --c-avatar-empty: #e7edee;
  --c-ink: #16232b;         --c-text-dim: #566a71;     --c-text-faint: #869aa1;  --c-text-mute: #b9c6c8;
  --c-primary: #1a1a1a;     --c-primary-deep: #000000; --c-primary-rgb: 26, 26, 26;
  --c-primary-tint: rgba(26, 26, 26, .10);
  --c-ok: #16a34a;          --c-warn: #d97706;         --c-danger: #dc2626;      --c-like: #ef4444;

  background-color: var(--c-bg);
  color: var(--c-ink);
  font-family: -apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
  font-size: 15px;
}

@media (prefers-color-scheme: dark) {
  page {
    --c-bg: #0e1013;        --c-surface: #16191f;      --c-surface-2: #1e222a;
    --c-surface-press: #262b34; --c-border: #2b303a;   --c-avatar-empty: #262b34;
    --c-ink: #e8eaee;       --c-text-dim: #9aa2ad;     --c-text-faint: #6f7883;  --c-text-mute: #4c545e;
    --c-primary: #6e9bf8;   --c-primary-deep: #4f7fe0; --c-primary-rgb: 110, 155, 248;
    --c-primary-tint: rgba(110, 155, 248, .14);
    --c-ok: #4ec78a;        --c-warn: #e0a45b;         --c-danger: #f0817f;      --c-like: #f56b6b;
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
