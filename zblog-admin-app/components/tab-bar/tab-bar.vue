<template>
  <view class="tabbar" :style="{ paddingBottom: 'env(safe-area-inset-bottom)' }">
    <view
      v-for="t in tabs" :key="t.key"
      class="tabbar__item"
      hover-class="tabbar__item--press" :hover-stay-time="40"
      @click="go(t)">
      <view class="tabbar__icon-wrap" :class="{ 'tabbar__icon-wrap--on': active === t.key }">
        <image class="tabbar__icon" :src="iconOf(t.key)" mode="widthFix" />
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
import { iconUri } from '../../utils/icons.js'

const ROUTES = {
  messages: '/pages/tab-messages/tab-messages',
  contacts: '/pages/tab-contacts/tab-contacts',
  moments:  '/pages/tab-moments/tab-moments',
  me:       '/pages/tab-me/tab-me',
}

const ICON = { messages: 'message', contacts: 'contacts', moments: 'moments', me: 'user' }

export default {
  name: 'TabBar',
  props: {
    active: { type: String, default: 'messages' },
  },
  data() {
    return {
      tabs: [
        { key: 'messages', label: '消息' },
        { key: 'contacts', label: '通讯录' },
        { key: 'moments',  label: '朋友圈' },
        { key: 'me',       label: '我的' },
      ],
    }
  },
  computed: {
    unread()   { return store.unread },
    requests() { return store.requests },
  },
  methods: {
    iconOf(key) {
      return iconUri(ICON[key], this.active === key ? '#2563eb' : '#9aa7b8')
    },
    go(t) {
      if (t.key === this.active) return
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
  background: rgba(255, 255, 255, .92);
  /* #ifdef H5 */
  backdrop-filter: saturate(180%) blur(20rpx);
  /* #endif */
  border-top: 1rpx solid #edf0f4;
  box-shadow: 0 -4rpx 24rpx rgba(15, 23, 42, .05);
}
.tabbar__item {
  flex: 1;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 12rpx 0 12rpx;
  gap: 6rpx;
}
.tabbar__item--press { opacity: .7; }

.tabbar__icon-wrap {
  position: relative; width: 52rpx; height: 46rpx;
  display: flex; align-items: center; justify-content: center;
  transition: transform .25s cubic-bezier(.34, 1.56, .64, 1);
}
/* 选中态：图标上浮 + 轻微放大，带一点弹性 */
.tabbar__icon-wrap--on { transform: translateY(-4rpx) scale(1.12); }
.tabbar__icon { width: 46rpx; height: 46rpx; }

.tabbar__label { font-size: 21rpx; color: #9aa7b8; transition: color .2s; }
.tabbar__label--on { color: #2563eb; font-weight: 600; }

/* 未读数角标 */
.tabbar__badge {
  position: absolute; top: -8rpx; right: -12rpx;
  min-width: 32rpx; height: 32rpx; padding: 0 8rpx; border-radius: 16rpx;
  background: #f43f5e;
  display: flex; align-items: center; justify-content: center;
  border: 2rpx solid #fff;
  box-shadow: 0 2rpx 8rpx rgba(244, 63, 94, .4);
}
.tabbar__badge-text { font-size: 20rpx; color: #fff; font-weight: 600; line-height: 1; }

/* 小红点 */
.tabbar__dot {
  position: absolute; top: -2rpx; right: -4rpx;
  width: 16rpx; height: 16rpx; border-radius: 50%;
  background: #f43f5e; border: 2rpx solid #fff;
}
</style>
