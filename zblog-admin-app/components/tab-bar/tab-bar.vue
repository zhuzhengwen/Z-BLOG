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
      <text class="tabbar__label" :class="{ 'tabbar__label--on': active === t.key }"
        :style="active === t.key ? { color: primary } : null">{{ t.label }}</text>
    </view>
  </view>
</template>

<script>
import { store } from '../../utils/store.js'
import { tapFeedback } from '../../utils/format.js'
import { iconUri } from '../../utils/icons.js'
import { effectivePrimary } from '../../utils/theme.js'

const ROUTES = {
  messages: '/pages/tab-messages/tab-messages',
  contacts: '/pages/tab-contacts/tab-contacts',
  moments:  '/pages/tab-moments/tab-moments',
}

const ICON = { messages: 'message', contacts: 'contacts', moments: 'moments' }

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
      ],
      // 选中态图标 / 文字色跟着用户在设置里挑的主题色走
      primary: effectivePrimary(),
    }
  },
  computed: {
    unread()   { return store.unread },
    requests() { return store.requests },
  },
  mounted() {
    // 设置页改了主题就立刻广播过来，不用等页面重进
    this._onThemeChange = () => { this.primary = effectivePrimary() }
    uni.$on('theme:change', this._onThemeChange)
  },
  beforeDestroy() {
    uni.$off('theme:change', this._onThemeChange)
  },
  methods: {
    iconOf(key) {
      return iconUri(ICON[key], this.active === key ? this.primary : this.$tone('faint'))
    },
    go(t) {
      if (t.key === this.active) return
      tapFeedback()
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
  /* 半透明 + 模糊：内容从底下透出来一点，才像原生底栏而不是一块贴上去的白板。
     不支持 backdrop-filter 的环境退回不透明面色，绝不会变成一层灰纱。 */
  background: $surface;
  border-top: 1rpx solid $hairline;
  box-shadow: $shadow-up;
}
/* #ifdef H5 */
.tabbar {
  background: rgba(var(--c-surface-rgb, 255, 255, 255), .88);
  backdrop-filter: saturate(180%) blur(20rpx);
}
/* #endif */

.tabbar__item {
  flex: 1;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 10rpx 0 8rpx;
  gap: 4rpx;
}
/* 按下只压一点点：整块变淡会让人以为点错了 */
.tabbar__item--press .tabbar__icon-wrap { transform: scale(.9); }

.tabbar__icon-wrap {
  position: relative; width: 56rpx; height: 48rpx;
  display: flex; align-items: center; justify-content: center;
  transition: transform $dur-base $ease-spring;
}
/* 选中态：图标上浮 + 轻微放大，带一点弹性 */
.tabbar__icon-wrap--on { transform: translateY(-2rpx) scale(1.1); }
.tabbar__icon { width: 46rpx; height: 46rpx; }

.tabbar__label { font-size: 21rpx; color: $text-faint; transition: color $dur-base; }
/* --on 只加粗；颜色由父组件按主题色内联注入，避免这里写死一支颜色 */
.tabbar__label--on { font-weight: 600; }

/* 未读数角标：药丸形，贴一圈面色描边把它从图标上「抬」起来 */
.tabbar__badge {
  position: absolute; top: -6rpx; right: -14rpx;
  min-width: 32rpx; height: 32rpx; padding: 0 9rpx; border-radius: $radius-pill;
  background: $like;
  display: flex; align-items: center; justify-content: center;
  border: 3rpx solid $surface;
  box-sizing: border-box;
}
.tabbar__badge-text { font-size: 20rpx; color: #fff; font-weight: 700; line-height: 1; }

/* 小红点 */
.tabbar__dot {
  position: absolute; top: 0; right: -4rpx;
  width: 16rpx; height: 16rpx; border-radius: 50%;
  background: $like; border: 3rpx solid $surface; box-sizing: border-box;
}
</style>
