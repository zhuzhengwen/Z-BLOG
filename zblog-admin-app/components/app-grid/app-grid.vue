<template>
  <view class="app-grid" :class="{ 'app-grid--launcher': launcher }">
    <button v-for="item in items" :key="item.id || item.title" class="app-grid__button"
      role="button" tabindex="0" :aria-label="item.title + (item.unread && unread ? '，有未读消息' : '')"
      hover-class="app-grid__button--press" :hover-stay-time="80"
      @click="$emit('open', item)" @keydown.enter.prevent="$emit('open', item)" @keydown.space.prevent="$emit('open', item)">
      <view class="app-grid__icon" :style="iconStyle(item)">
        <image :src="icon(item.icon, colors(item)[1])" mode="aspectFit" />
        <text v-if="item.unread && unread" class="app-grid__badge">{{ unread > 99 ? '99+' : unread }}</text>
      </view>
      <text class="app-grid__label">{{ item.title }}</text>
    </button>
  </view>
</template>

<script>
import { iconUri } from '../../utils/icons.js'
import { store } from '../../utils/store.js'
import { isDark } from '../../utils/theme.js'

const LIGHT = {
  blue: ['#e5f0ff', '#255fab'],
  violet: ['#eee8fc', '#6843af'],
  green: ['#e0f4ea', '#1d7253'],
  orange: ['#ffeddf', '#a55226'],
}
const DARK = {
  blue: ['#22394f', '#a8ceff'],
  violet: ['#3d3055', '#d5befa'],
  green: ['#223d35', '#a2dcc3'],
  orange: ['#482f27', '#f6bd98'],
}

export default {
  props: {
    items: { type: Array, required: true },
    tone: { type: String, default: 'blue' },
    launcher: Boolean,
  },
  computed: { unread() { return store.unread } },
  methods: {
    icon: iconUri,
    colors(item) { return (isDark() ? DARK : LIGHT)[item.tone || this.tone] },
    iconStyle(item) { return { backgroundColor: this.colors(item)[0] } },
  },
}
</script>

<style lang="scss" scoped>
.app-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 30rpx 10rpx; }
.app-grid__button { display: flex; flex-direction: column; align-items: center; justify-content: flex-start;
  gap: 13rpx; margin: 0; padding: 10rpx 0; min-width: 0; background: transparent; color: $ink;
  border-radius: 18rpx; line-height: 1.35; font-weight: 400; }
.app-grid__button::after { border: 0; }
.app-grid__button:focus-visible { outline: 2px solid $primary; outline-offset: -2px; }
.app-grid__icon { display: flex; align-items: center; justify-content: center; position: relative;
  width: 90rpx; height: 90rpx; border-radius: 26rpx; transition: transform $dur-fast $ease-out; }
.app-grid__icon image { width: 43rpx; height: 43rpx; }
.app-grid--launcher .app-grid__icon { width: 116rpx; height: 116rpx; border-radius: 32rpx; }
.app-grid--launcher .app-grid__icon image { width: 56rpx; height: 56rpx; }
.app-grid__button--press .app-grid__icon { transform: scale(.94); }
.app-grid__label { max-width: 100%; font-size: 26rpx; overflow-wrap: anywhere; }
.app-grid--launcher .app-grid__label { font-size: 28rpx; font-weight: 500; }
.app-grid__badge {
  position: absolute; top: -6rpx; right: -10rpx; min-width: 32rpx; height: 32rpx;
  padding: 0 6rpx; box-sizing: border-box; line-height: 32rpx; text-align: center;
  border-radius: $radius-pill; background: $danger; color: #fff; font-size: 20rpx;
}
@media (hover: hover) { .app-grid__button:hover .app-grid__icon { transform: translateY(-2px); } }
@media (prefers-reduced-motion: reduce) { .app-grid__icon { transition: none; } }
</style>
