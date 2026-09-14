<template>
  <view v-if="visible" class="as">
    <view class="as__mask" @click="cancel"></view>

    <view class="as__wrap" :style="{ paddingBottom: 'calc(20rpx + env(safe-area-inset-bottom))' }">
      <!-- 操作组 -->
      <view class="as__group">
        <view v-if="title" class="as__title"><text class="as__title-text">{{ title }}</text></view>
        <view v-for="(it, i) in items" :key="i"
          class="as__item" :class="{ 'as__item--top': i === 0 && !title }"
          hover-class="as__item--press" :hover-stay-time="60" @click="pick(i)">
          <text class="as__item-text" :class="{ 'as__item-text--danger': it.danger }">{{ it.text }}</text>
        </view>
      </view>

      <!-- 取消组（独立一张卡，iOS 风） -->
      <view class="as__cancel" hover-class="as__item--press" :hover-stay-time="60" @click="cancel">
        <text class="as__cancel-text">取消</text>
      </view>
    </view>
  </view>
</template>

<script>
/**
 * 自定义底部操作表，替代 uni.showActionSheet 的安卓原生样式。
 *
 * 用法（保持和原来 success:({tapIndex}) 几乎一致的调用体验）：
 *   const i = await this.$refs.sheet.open(['编辑', '删除'])
 *   if (i === 0) ...        // i === -1 表示取消
 *
 * 传字符串数组即可；文字里带「删除/移除」的项自动标红。
 * 也可传对象 { text, danger } 显式控制。
 */
export default {
  name: 'ActionSheet',
  data() {
    return { visible: false, items: [], title: '', _resolve: null }
  },
  methods: {
    open(list, opts = {}) {
      this.items = (list || []).map((it) =>
        typeof it === 'string' ? { text: it, danger: /删除|移除|注销/.test(it) } : it)
      this.title = opts.title || ''
      this.visible = true
      return new Promise((resolve) => { this._resolve = resolve })
    },
    pick(i) { this._done(i) },
    cancel() { this._done(-1) },
    _done(i) {
      this.visible = false
      const r = this._resolve
      this._resolve = null
      if (r) r(i)
    },
  },
}
</script>

<style lang="scss" scoped>
.as { position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: 300; }
.as__mask {
  position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(15, 23, 42, .45);
  animation: asFade .2s ease both;
}
@keyframes asFade { from { opacity: 0; } to { opacity: 1; } }

.as__wrap {
  position: absolute; left: 0; right: 0; bottom: 0;
  padding: 0 20rpx;
  animation: asUp .28s cubic-bezier(.22, 1, .36, 1) both;
}
@keyframes asUp { from { transform: translateY(100%); } to { transform: translateY(0); } }

.as__group {
  background: #fff; border-radius: $radius-lg; overflow: hidden;
  box-shadow: 0 10rpx 40rpx rgba(15, 23, 42, .16);
}
.as__title {
  padding: 26rpx 28rpx 22rpx; border-bottom: 1rpx solid #edf2f2;
  display: flex; align-items: center; justify-content: center;
}
.as__title-text { font-size: 23rpx; color: $text-faint; text-align: center; line-height: 1.5; }

.as__item {
  height: 108rpx;
  display: flex; align-items: center; justify-content: center;
  border-top: 1rpx solid #edf2f2;
}
.as__item--top { border-top: none; }
.as__item--press { background: #f2f4f8; }
.as__item-text { font-size: 30rpx; color: $ink; }
.as__item-text--danger { color: #ef4444; }

.as__cancel {
  margin-top: 16rpx; height: 112rpx;
  background: #fff; border-radius: $radius-lg;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 10rpx 40rpx rgba(15, 23, 42, .12);
}
.as__cancel-text { font-size: 30rpx; font-weight: 600; color: $ink; }
</style>
