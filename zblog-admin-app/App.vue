<script>
import { isLoggedIn } from './utils/auth.js'
import { startNotify, stopNotify } from './utils/notify.js'

export default {
  onLaunch() {
    // 首页固定是登录页；已经登录过就直接换成消息 tab（微信式首页）
    if (isLoggedIn()) {
      uni.reLaunch({ url: '/pages/tab-messages/tab-messages' })
      startNotify()
    }
  },
  onShow() {
    // 从后台回到前台：恢复消息轮询
    if (isLoggedIn()) startNotify()
  },
  onHide() {
    // 退到后台：停表，别空耗电和流量
    stopNotify()
  },
}
</script>

<style>
page {
  background-color: #f4f6f9;
  color: #18212f;
  font-family: -apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
  font-size: 15px;
}

/* 滚动条在移动端没有存在感，藏掉更干净 */
::-webkit-scrollbar { display: none; }
</style>
