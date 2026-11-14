<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">{{ view === 'beian' ? '备案信息' : '登录与注册' }}</text>
        <button class="save-btn" type="default" :disabled="loading || saving || !!error"
          role="button" tabindex="0" hover-class="save-btn--press" :hover-stay-time="60"
          @click="save" @keydown.enter.prevent="save" @keydown.space.prevent="save">
          <text class="save-btn__text">{{ saving ? '…' : '保存' }}</text>
        </button>
      </view>
    </view>

    <scroll-view class="body" scroll-y :style="{ paddingTop: topbarH + 'px' }">
      <view class="body__inner">

        <view v-if="loading" class="state"><text class="state__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <text class="state__text">{{ error }}</text>
          <button class="retry" role="button" tabindex="0" @click="load"
            @keydown.enter.prevent="load" @keydown.space.prevent="load">重试</button>
        </view>

        <template v-else-if="view === 'auth'">
          <!-- 注册 -->
          <text class="group-label">注册</text>
          <view class="group">
            <view class="item">
              <view class="item__main">
                <text class="item__title">开放注册</text>
                <text class="item__sub">关掉后，登录页的注册入口不再可用</text>
              </view>
              <switch :checked="auth.allowRegister" :color="$ink" @change="auth.allowRegister = $event.detail.value" />
            </view>
            <view class="item item--col item--last">
              <text class="item__title">注册页提示语</text>
              <textarea class="ta" v-model="auth.notice" placeholder="例如：本站需站长审核，通过后即可登录"
                placeholder-class="ph" :maxlength="200" auto-height />
            </view>
          </view>
        </template>

        <template v-else>
          <!-- 备案 -->
          <text class="group-label">备案信息（页脚显示）</text>
          <view class="group">
            <view class="item item--col">
              <text class="item__title">ICP 备案号</text>
              <input class="input" v-model="beian.icp" placeholder="例如：京ICP备xxxxxxxx号" placeholder-class="ph" />
            </view>
            <view class="item item--col">
              <text class="item__title">公安备案号</text>
              <input class="input" v-model="beian.police" placeholder="例如：京公网安备xxxxxxxx号" placeholder-class="ph" />
            </view>
            <view class="item item--col item--last">
              <text class="item__title">公安备案编号</text>
              <input class="input" v-model="beian.policeCode" placeholder="备案链接里的纯数字" placeholder-class="ph" />
            </view>
          </view>

        </template>
        <view style="height: 80rpx"></view>
      </view>
    </scroll-view>
  </view>
</template>

<script>
import api from '../../utils/request.js'

export default {
  data() {
    return {
      auth: { allowRegister: false, notice: '' },
      beian: { icp: '', police: '', policeCode: '' },
      view: 'auth', loading: true, saving: false, error: '',
      statusBarHeight: 20, topbarH: 120,
    }
  },
  onLoad(query = {}) {
    if (query.view === 'beian') this.view = 'beian'
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.load()
  },
  onReady() { this.measure() },
  methods: {
    measure() {
      uni.createSelectorQuery().in(this).select('.topbar').boundingClientRect((r) => {
        if (r && r.height) this.topbarH = Math.ceil(r.height) + 12
      }).exec()
    },
    async load() {
      this.loading = true
      this.error = ''
      try {
        if (this.view === 'beian') {
          const b = await api.getBeian()
          this.beian = { icp: b.icp || '', police: b.police || '', policeCode: b.policeCode || '' }
        } else {
          const a = await api.getPortalAuth()
          this.auth = { allowRegister: a.allowRegister !== false, notice: a.notice || '' }
        }
      } catch (e) {
        this.error = e.message || '站点设置加载失败'
      } finally {
        this.loading = false
        this.$nextTick(() => this.measure())
      }
    },

    async save() {
      if (this.loading || this.saving || this.error) return
      this.saving = true
      try {
        if (this.view === 'beian') await api.updateBeian({ ...this.beian })
        else await api.updatePortalAuth({ ...this.auth })
        uni.showToast({ title: '已保存', icon: 'none' })
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally { this.saving = false }
    },

    back() { uni.navigateBack() },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: $bg; }

.topbar { position: fixed; top: 0; left: 0; right: 0; z-index: 20;
  background: $surface; border-bottom: 1rpx solid $hairline; padding: 0 16rpx 12rpx; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: $ink; }
.save-btn { min-width: 96rpx; height: 62rpx; margin: 0; border-radius: 31rpx; padding: 0 24rpx;
  background: $grad-brand;
  display: flex; align-items: center; justify-content: center; }
.save-btn--press { opacity: .85; }
.save-btn::after { border: 0; }
.save-btn[disabled] { opacity: .55; }
.save-btn__text { font-size: 26rpx; font-weight: 600; color: $on-primary; }

.body { flex: 1; height: 0; }
.body__inner { max-width: 576px; margin: 0 auto; padding: 20rpx 24rpx; }

.state { padding: 120rpx 0; text-align: center; }
.state__text { font-size: 26rpx; color: $text-faint; }
.retry { width: fit-content; margin-top: 18rpx; font-size: 26rpx; background: $surface; color: $ink; }
.retry::after { border: 0; }

.group-label { display: block; font-size: 23rpx; color: $text-faint; margin: 30rpx 8rpx 12rpx; }
.group { background: $surface; border: 1rpx solid $border; border-radius: $radius-lg; overflow: hidden; }

.item { display: flex; flex-direction: row; align-items: center; gap: 16rpx;
  padding: 24rpx 26rpx; border-bottom: 1rpx solid $surface-2; }
.item--last { border-bottom: none; }
.item--col { flex-direction: column; align-items: stretch; gap: 14rpx; }
.item__main { flex: 1; display: flex; flex-direction: column; gap: 6rpx; }
.item__title { font-size: 27rpx; font-weight: 600; color: $ink; }
.item__sub { font-size: 21rpx; color: $text-faint; }

.input { height: 84rpx; background: $surface-2; border-radius: $radius-sm; padding: 0 22rpx; font-size: 26rpx; color: $ink; }
.ta { min-height: 96rpx; background: $surface-2; border-radius: $radius-sm; padding: 18rpx 22rpx; font-size: 26rpx; color: $ink; width: 100%; box-sizing: border-box; }
.ph { color: $text-faint; }

</style>
