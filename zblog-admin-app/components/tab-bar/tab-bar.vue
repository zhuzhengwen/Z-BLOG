<template>
  <view class="tabbar" :style="{ paddingBottom: 'calc(env(safe-area-inset-bottom))' }">
    <view
      v-for="t in tabs" :key="t.key"
      class="tabbar__item"
      hover-class="tabbar__item--press" :hover-stay-time="40"
      @click="go(t)">
      <view class="tabbar__icon-wrap">
        <text class="tabbar__icon" :class="{ 'tabbar__icon--on': active === t.key }">{{ t.icon }}</text>
        <!-- 消息未读角标 -->
        <view v-if="t.key === 'messages' && unread > 0" class="tabbar__badge">
          <text class="tabbar__badge-text">{{ unread > 99 ? '99+' : unread }}</text>
        </view>
        <!-- 通讯录：有待处理好友请求时一个小红点 -->
        <view v-else-if="t.key === 'contacts' && requests > 0" class="tabbar__dot"></view>
      </view>
      <text class="tabbar__label" :class="{ 'tabbar__label--on': active === t.key }">{{ t.label }}</text>
    </view>
  </view>
</template>

<script>
import { store } from '../../utils/store.js'

const ROUTES = {
  messages: '/pages/tab-messages/tab-messages',
  contacts: '/pages/tab-contacts/tab-contacts',
  moments:  '/pages/tab-moments/tab-moments',
  me:       '/pages/tab-me/tab-me',
}

export default {
  name: 'TabBar',
  props: {
    // 当前高亮哪个 tab：messages | contacts | moments | me
    active: { type: String, default: 'messages' },
  },
  data() {
    return {
      tabs: [
        { key: 'messages', label: '消息',   icon: '💬' }, // 💬
        { key: 'contacts', label: '通讯录', icon: '👥' }, // 👥
        { key: 'moments',  label: '朋友圈', icon: '🌐' }, // 🌐
        { key: 'me',       label: '我的',   icon: '👤' }, // 👤
      ],
    }
  },
  computed: {
    unread()   { return store.unread },
    requests() { return store.requests },
  },
  methods: {
    go(t) {
      if (t.key === this.active) return
      // tab 之间用 reLaunch：不堆页面栈，行为接近原生 switchTab
      uni.reLaunch({ url: ROUTES[t.key] })
    },
  },
}
</script>

<style lang="scss" scoped>
.tabbar {
  position: fixed;
  left: 0; right: 0; bottom: 0;
  z-index: 100;
  display: flex; flex-direction: row;
  background: #ffffff;
  border-top: 1rpx solid #e4e8ee;
  box-shadow: 0 -2rpx 20rpx rgba(15, 23, 42, .04);
}
.tabbar__item {
  flex: 1;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 12rpx 0 10rpx;
  gap: 4rpx;
}
.tabbar__item--press { background: #f8fafc; }

.tabbar__icon-wrap { position: relative; width: 56rpx; height: 48rpx;
  display: flex; align-items: center; justify-content: center; }
.tabbar__icon { font-size: 40rpx; filter: grayscale(1); opacity: .55; }
.tabbar__icon--on { filter: none; opacity: 1; }

.tabbar__label { font-size: 21rpx; color: #94a3b8; }
.tabbar__label--on { color: #2563eb; font-weight: 600; }

/* 未读数角标 */
.tabbar__badge {
  position: absolute; top: -6rpx; right: -10rpx;
  min-width: 32rpx; height: 32rpx; padding: 0 8rpx; border-radius: 16rpx;
  background: #f43f5e;
  display: flex; align-items: center; justify-content: center;
  border: 2rpx solid #fff;
}
.tabbar__badge-text { font-size: 20rpx; color: #fff; font-weight: 600; line-height: 1; }

/* 小红点 */
.tabbar__dot {
  position: absolute; top: -2rpx; right: -2rpx;
  width: 16rpx; height: 16rpx; border-radius: 50%;
  background: #f43f5e; border: 2rpx solid #fff;
}
</style>
