<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">个人信息</text>
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="save">
          <text class="nav-btn__save">{{ saving ? '…' : '保存' }}</text>
        </view>
      </view>
    </view>

    <scroll-view class="body" scroll-y>
      <view class="body__inner">

        <!-- 头像 -->
        <view class="avatar-row">
          <image v-if="form.avatarUrl" class="avatar" :src="fullUrl(form.avatarUrl)" mode="aspectFill" />
          <view v-else class="avatar avatar--empty"><text class="avatar__letter">{{ initial }}</text></view>
          <view class="avatar-row__info">
            <text class="avatar-row__login">{{ login }}</text>
            <view class="avatar-row__btn" hover-class="avatar-row__btn--press" @click="pickAvatar">
              <text class="avatar-row__btn-text">{{ uploading ? '上传中…' : '更换头像' }}</text>
            </view>
          </view>
        </view>

        <text class="group-label">资料</text>
        <view class="group">
          <view class="item">
            <text class="item__label">昵称</text>
            <input class="item__input" v-model="form.name" placeholder="显示在博客上的名字" placeholder-class="ph">
          </view>
          <view class="item item--column">
            <text class="item__label">简介</text>
            <textarea class="item__textarea" v-model="form.bio" placeholder="一句话介绍自己"
              placeholder-class="ph" :maxlength="500" auto-height />
          </view>
          <view class="item">
            <text class="item__label">所在地</text>
            <input class="item__input" v-model="form.location" placeholder="城市" placeholder-class="ph">
          </view>
          <view class="item" :class="{ 'item--last': !owner }">
            <text class="item__label">网站</text>
            <input class="item__input" v-model="form.blog" placeholder="https://" placeholder-class="ph">
          </view>
          <view v-if="owner" class="item item--last">
            <text class="item__label">主页链接</text>
            <input class="item__input" v-model="form.htmlUrl" placeholder="点头像跳转的地址" placeholder-class="ph">
          </view>
        </view>

        <text class="group-label">头像地址</text>
        <view class="group">
          <view class="item item--last">
            <input class="item__input item__input--wide" v-model="form.avatarUrl" placeholder="https:// 或 /uploads/…" placeholder-class="ph">
          </view>
        </view>

        <text class="group-label">修改密码</text>
        <view class="group">
          <view class="item">
            <text class="item__label">当前密码</text>
            <input class="item__input" v-model="currentPassword" password placeholder="不改就留空" placeholder-class="ph">
          </view>
          <view class="item item--last">
            <text class="item__label">新密码</text>
            <input class="item__input" v-model="newPassword" password placeholder="至少 6 位" placeholder-class="ph">
          </view>
        </view>
        <text class="group-hint">改完密码后，其他设备上的登录不受影响，但网页后台需要用新密码重新登录。</text>

        <view class="save-btn" hover-class="save-btn--press" @click="save">
          <text class="save-btn__text">{{ saving ? '保存中…' : '保存' }}</text>
        </view>

        <view style="height: 60rpx"></view>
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
      login: '',
      owner: false,   // 只有站长才展示「主页链接」字段（普通注册用户没有门户头像跳转的场景）
      form: { name: '', avatarUrl: '', bio: '', location: '', blog: '', htmlUrl: '' },
      currentPassword: '',
      newPassword: '',
      saving: false,
      uploading: false,
      statusBarHeight: 20,
    }
  },
  computed: {
    initial() { return (this.login || '?').charAt(0).toUpperCase() },
  },
  onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.load()
    // 顺手看看是不是站长，用于显隐「主页链接」字段
    api.whoami().then((w) => { this.owner = !!(w && w.user && w.user.owner) }).catch(() => {})
  },
  methods: {
    back() { uni.navigateBack() },

    fullUrl(url) {
      if (!url) return ''
      if (/^https?:\/\//i.test(url)) return url
      return getServer().replace(/\/$/, '') + url
    },

    async load() {
      // 走 /api/me/profile：站长和普通注册用户都能用；之前走的 /api/admin/profile
      // 只放站长进，非站长打开这页会拿到 403「没有权限」。
      try {
        const p = await api.getMyProfile()
        this.login = p.login || ''
        this.form = {
          name: p.name || '',
          avatarUrl: p.avatarUrl || '',
          bio: p.bio || '',
          location: p.location || '',
          blog: p.blog || '',
          htmlUrl: p.htmlUrl || '',
        }
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },

    pickAvatar() {
      if (this.uploading) return
      uni.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        success: async ({ tempFilePaths }) => {
          this.uploading = true
          try {
            const data = await api.uploadImage(tempFilePaths[0])
            this.form.avatarUrl = data.url
            uni.showToast({ title: '已上传，别忘了保存', icon: 'none' })
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
          } finally {
            this.uploading = false
          }
        },
      })
    },

    async save() {
      if (this.saving) return

      if (this.newPassword && !this.currentPassword) {
        uni.showToast({ title: '改密码要先填当前密码', icon: 'none' })
        return
      }

      // /api/me/profile 只吃这几个字段（服务端 MeProfileRequest）——
      // htmlUrl 只对站长有意义，就不下发；密码走独立的 /api/auth/me/password。
      const payload = {
        name: this.form.name,
        bio: this.form.bio,
        avatarUrl: this.form.avatarUrl,
        blog: this.form.blog,
        location: this.form.location,
      }

      this.saving = true
      try {
        await api.updateMyProfile(payload)

        if (this.newPassword) {
          await api.changeMyPassword(this.currentPassword, this.newPassword)
          this.currentPassword = ''
          this.newPassword = ''
          uni.showToast({ title: '已保存，密码也改好了', icon: 'none' })
        } else {
          uni.showToast({ title: '已保存', icon: 'none' })
        }
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally {
        this.saving = false
      }
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: #f4f6f9; }

.topbar {
  background: #fff; border-bottom: 1rpx solid #e4e8ee;
  padding-left: 20rpx; padding-right: 20rpx; flex-shrink: 0;
}
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn {
  min-width: 68rpx; height: 68rpx; border-radius: 34rpx;
  padding: 0 16rpx;
  display: flex; align-items: center; justify-content: center;
}
.nav-btn--press { background: #f1f4f8; }
.nav-btn__icon { font-size: 52rpx; color: #18212f; line-height: 1; margin-top: -6rpx; }
.nav-btn__save { font-size: 27rpx; color: #2563eb; font-weight: 600; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: #18212f; }

.body { flex: 1; height: 0; }
.body__inner { padding: 24rpx; }

.avatar-row {
  display: flex; flex-direction: row; align-items: center; gap: 24rpx;
  background: #fff; border: 1rpx solid #e4e8ee; border-radius: 24rpx;
  padding: 30rpx 28rpx;
}
.avatar { width: 120rpx; height: 120rpx; border-radius: 60rpx; background: #eef1f6; flex-shrink: 0; }
.avatar--empty {
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
}
.avatar__letter { font-size: 52rpx; font-weight: 700; color: #fff; }
.avatar-row__info { flex: 1; display: flex; flex-direction: column; gap: 16rpx; }
.avatar-row__login { font-size: 30rpx; font-weight: 600; color: #18212f; }
.avatar-row__btn {
  align-self: flex-start;
  padding: 12rpx 30rpx; border-radius: 99rpx;
  background: #f1f4f8; border: 1rpx solid #e4e8ee;
}
.avatar-row__btn--press { background: #e8edf4; }
.avatar-row__btn-text { font-size: 24rpx; color: #2563eb; }

.group-label { display: block; font-size: 23rpx; color: #94a3b8; margin: 36rpx 8rpx 14rpx; }
.group { background: #fff; border: 1rpx solid #e4e8ee; border-radius: 24rpx; overflow: hidden; }
.item {
  display: flex; flex-direction: row; align-items: center;
  padding: 24rpx 28rpx; border-bottom: 1rpx solid #f1f4f8; gap: 20rpx;
}
.item--last { border-bottom: none; }
.item__label { font-size: 27rpx; color: #18212f; width: 150rpx; flex-shrink: 0; }
.item__input { flex: 1; font-size: 27rpx; color: #18212f; text-align: right; }
.item__input--wide { text-align: left; }
/* 简介：多行文本域，随内容自动长高，写多少显示多少 */
.item--column { flex-direction: column; align-items: stretch; }
.item__textarea {
  width: 100%; min-height: 110rpx; margin-top: 12rpx;
  font-size: 27rpx; color: #18212f; line-height: 1.5;
}
.ph { color: #94a3b8; }

.group-hint { display: block; font-size: 22rpx; color: #94a3b8; line-height: 1.6; margin: 14rpx 8rpx 0; }

.save-btn {
  height: 96rpx; border-radius: 20rpx; margin-top: 44rpx;
  background: linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%);
  display: flex; align-items: center; justify-content: center;
}
.save-btn--press { opacity: .88; }
.save-btn__text { font-size: 30rpx; font-weight: 600; color: #fff; }
</style>
