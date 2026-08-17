<script>
import { isLoggedIn } from './utils/auth.js'

export default {
  onLaunch() {
    // 首页固定是登录页；已经登录过就直接换成文章列表，省一次手动跳转
    if (isLoggedIn()) {
      uni.reLaunch({ url: '/pages/posts/posts' })
    }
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
