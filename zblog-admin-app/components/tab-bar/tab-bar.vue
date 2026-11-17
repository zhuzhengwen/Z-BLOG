<template>
  <view class="tabbar" :style="{ paddingBottom: 'env(safe-area-inset-bottom)' }">
    <view
      v-for="t in tabs" :key="t.key"
      class="tabbar__item"
      hover-class="tabbar__item--press" :hover-stay-time="40"
      @click="go(t)">
      <view class="tabbar__icon-wrap">
        <image class="tabbar__icon" :src="iconOf(t.key)" mode="widthFix" />
      </view>
      <text class="tabbar__label" :class="{ 'tabbar__label--on': active === t.key }"
        :style="active === t.key ? { color: primary } : null">{{ t.label }}</text>
    </view>
  </view>
</template>

<script>
import { tapFeedback } from '../../utils/format.js'
import { iconUri } from '../../utils/icons.js'
import { effectivePrimary } from '../../utils/theme.js'

const ROUTES = {
  home: '/pages/home/home',
  me: '/pages/tab-me/tab-me',
}

const ICON = { home: 'grid', me: 'user' }

export default {
  name: 'TabBar',
  props: {
    active: { type: String, default: 'home' },
  },
  data() {
    return {
      tabs: [
        { key: 'home', label: '应用' },
        { key: 'me', label: '我的' },
      ],
      // 选中态图标 / 文字色跟着用户在设置里挑的主题色走
      primary: effectivePrimary(),
    }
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
      if (t.key === this.active) {
        const pages = getCurrentPages()
        const route = ROUTES[t.key].slice(1)
        if (!pages.length || pages[pages.length - 1].route === route) return
        const index = pages.findIndex(page => page.route === route)
        if (index >= 0) uni.navigateBack({ delta: pages.length - 1 - index })
        else uni.reLaunch({ url: ROUTES[t.key] })
        return
      }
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
  background: $surface;
  border-top: 1rpx solid $hairline;
  box-shadow: $shadow-up;
}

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
.tabbar__icon { width: 37rpx; height: 37rpx; }

.tabbar__label { font-size: 24rpx; color: $text-dim; transition: color $dur-base; }
/* #ifdef H5 */
.tabbar__item { min-height: 44px; box-sizing: border-box; }
/* #endif */
</style>
