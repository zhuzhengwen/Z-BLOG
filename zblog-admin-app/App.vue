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
page {
  background-color: #eef2f3;
  color: #16232b;
  font-family: -apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
  font-size: 15px;
}

/* 滚动条在移动端没有存在感，藏掉更干净 */
::-webkit-scrollbar { display: none; }
</style>
