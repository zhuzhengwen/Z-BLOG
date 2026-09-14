<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">站点设置</text>
        <view class="save-btn" hover-class="save-btn--press" :hover-stay-time="60" @click="save">
          <text class="save-btn__text">{{ saving ? '…' : '保存' }}</text>
        </view>
      </view>
    </view>

    <scroll-view class="body" scroll-y :style="{ paddingTop: topbarH + 'px' }">
      <view class="body__inner">

        <view v-if="loading" class="state"><text class="state__text">加载中…</text></view>

        <template v-else>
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

          <!-- 门户外观 -->
          <text class="group-label">门户背景</text>
          <view class="group group--pad">
            <view class="cover-box" hover-class="cover-box--press" :hover-stay-time="60" @click="pickBg">
              <image v-if="appearance.bgImage" class="cover-box__img" :src="fullUrl(appearance.bgImage)" mode="aspectFill" />
              <view v-else class="cover-box__empty"><text class="cover-box__empty-text">＋ 选择背景图</text></view>
              <view class="cover-box__mask"><text class="cover-box__mask-text">{{ uploading ? '上传中…' : '轻触更换' }}</text></view>
            </view>
            <view v-if="appearance.bgImage" class="clear-row" hover-class="clear-row--press" @click="clearBg">
              <text class="clear-row__text">清除背景图</text>
            </view>
            <view class="slider-row">
              <text class="slider-row__label">压暗强度</text>
              <slider class="slider" :value="appearance.bgDim" :min="0" :max="100" :step="5"
                :activeColor="$ink" block-size="20" @change="appearance.bgDim = $event.detail.value" />
              <text class="slider-row__val">{{ appearance.bgDim }}%</text>
            </view>
            <text class="hint">背景越亮越需要压暗，文字才看得清。没有背景图时这项不生效。</text>
          </view>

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

          <view style="height: 80rpx"></view>
        </template>
      </view>
    </scroll-view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'

export default {
  data() {
    return {
      auth: { allowRegister: false, notice: '' },
      appearance: { bgImage: '', bgDim: 40 },
      beian: { icp: '', police: '', policeCode: '' },
      loading: true, saving: false, uploading: false,
      statusBarHeight: 20, topbarH: 120,
    }
  },
  onLoad() {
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
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },

    async load() {
      this.loading = true
      try {
        const [a, ap, b] = await Promise.all([
          api.getPortalAuth(), api.getPortalAppearance(), api.getBeian(),
        ])
        this.auth = { allowRegister: !!a.allowRegister, notice: a.notice || '' }
        this.appearance = { bgImage: ap.bgImage || '', bgDim: typeof ap.bgDim === 'number' ? ap.bgDim : 40 }
        this.beian = { icp: b.icp || '', police: b.police || '', policeCode: b.policeCode || '' }
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally {
        this.loading = false
        this.$nextTick(() => this.measure())
      }
    },

    pickBg() {
      if (this.uploading) return
      uni.chooseImage({
        count: 1, sizeType: ['compressed'],
        success: async ({ tempFilePaths }) => {
          const p = tempFilePaths && tempFilePaths[0]
          if (!p) return
          this.uploading = true
          uni.showLoading({ title: '上传中…', mask: true })
          try {
            // addToAlbum:false —— 站点背景图不是相册照片，别顺手往相册里塞一条
            const data = await api.uploadImage(p, { addToAlbum: false })
            this.appearance.bgImage = data.url
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
          } finally { uni.hideLoading(); this.uploading = false }
        },
      })
    },
    clearBg() { this.appearance.bgImage = '' },

    async save() {
      if (this.saving) return
      this.saving = true
      try {
        await Promise.all([
          api.updatePortalAuth({ allowRegister: this.auth.allowRegister, notice: this.auth.notice }),
          api.updatePortalAppearance({ bgImage: this.appearance.bgImage, bgDim: this.appearance.bgDim }),
          api.updateBeian({ icp: this.beian.icp, police: this.beian.police, policeCode: this.beian.policeCode }),
        ])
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
  background: #fff; border-bottom: 1rpx solid $border; padding: 0 16rpx 12rpx; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: $ink; }
.save-btn { min-width: 96rpx; height: 62rpx; border-radius: 31rpx; padding: 0 24rpx;
  background: linear-gradient(180deg, #6b7cf0 0%, #3a48b8 100%);
  display: flex; align-items: center; justify-content: center; }
.save-btn--press { opacity: .85; }
.save-btn__text { font-size: 26rpx; font-weight: 600; color: #fff; }

.body { flex: 1; height: 0; }
.body__inner { padding: 20rpx 24rpx; }

.state { padding: 120rpx 0; text-align: center; }
.state__text { font-size: 26rpx; color: $text-faint; }

.group-label { display: block; font-size: 23rpx; color: $text-faint; margin: 30rpx 8rpx 12rpx; }
.group { background: #fff; border: 1rpx solid $border; border-radius: $radius-lg; overflow: hidden; }
.group--pad { padding: 24rpx; }

.item { display: flex; flex-direction: row; align-items: center; gap: 16rpx;
  padding: 24rpx 26rpx; border-bottom: 1rpx solid $surface-2; }
.item--last { border-bottom: none; }
.item--col { flex-direction: column; align-items: stretch; gap: 14rpx; }
.item__main { flex: 1; display: flex; flex-direction: column; gap: 6rpx; }
.item__title { font-size: 27rpx; font-weight: 600; color: $ink; }
.item__sub { font-size: 21rpx; color: $text-faint; }

.input { height: 84rpx; background: #f0f4f4; border-radius: $radius-sm; padding: 0 22rpx; font-size: 26rpx; color: $ink; }
.ta { min-height: 96rpx; background: #f0f4f4; border-radius: $radius-sm; padding: 18rpx 22rpx; font-size: 26rpx; color: $ink; width: 100%; box-sizing: border-box; }
.ph { color: #a3b1b4; }

.cover-box { position: relative; width: 100%; height: 280rpx; border-radius: $radius-md; overflow: hidden; background: $avatar-empty; }
.cover-box--press { opacity: .9; }
.cover-box__img { width: 100%; height: 100%; }
.cover-box__empty { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #eef2ff, #f5f3ff); }
.cover-box__empty-text { font-size: 26rpx; color: #4a8f97; }
.cover-box__mask { position: absolute; left: 0; right: 0; bottom: 0; padding: 12rpx 0;
  background: rgba(0,0,0,.28); display: flex; align-items: center; justify-content: center; }
.cover-box__mask-text { font-size: 22rpx; color: #fff; }

.clear-row { margin-top: 14rpx; padding: 12rpx 0; }
.clear-row--press { opacity: .6; }
.clear-row__text { font-size: 23rpx; color: $danger; }

.slider-row { display: flex; flex-direction: row; align-items: center; gap: 16rpx; margin-top: 20rpx; }
.slider-row__label { font-size: 24rpx; color: #465a61; flex-shrink: 0; }
.slider { flex: 1; }
.slider-row__val { font-size: 23rpx; color: $text-faint; width: 70rpx; text-align: right; }

.hint { display: block; font-size: 21rpx; color: $text-faint; line-height: 1.6; margin-top: 12rpx; }
</style>
