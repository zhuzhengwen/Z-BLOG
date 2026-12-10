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
          <view v-else class="avatar avatar--empty" :style="{ background: avatarBg(login) }"><text class="avatar__letter">{{ initial }}</text></view>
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

        <text class="group-label">更多资料</text>
        <view class="group">
          <view class="item">
            <text class="item__label">学校</text>
            <input class="item__input" v-model="form.school" placeholder="毕业 / 在读院校" placeholder-class="ph">
          </view>
          <view class="item">
            <text class="item__label">公司</text>
            <input class="item__input" v-model="form.company" placeholder="工作单位" placeholder-class="ph">
          </view>
          <view class="item">
            <text class="item__label">职位</text>
            <input class="item__input" v-model="form.jobTitle" placeholder="担任的角色" placeholder-class="ph">
          </view>
          <view class="item item--last">
            <text class="item__label">爱好</text>
            <input class="item__input" v-model="form.hobbies" placeholder="逗号分隔，如 摄影, 篮球" placeholder-class="ph">
          </view>
        </view>

        <text class="group-label">个人照片</text>
        <view class="photos">
          <view v-for="(u, i) in form.photos" :key="i" class="photos__cell">
            <image class="photos__img" :src="fullUrl(u)" mode="aspectFill" @click="previewPhoto(i)" />
            <view class="photos__del" @click.stop="removePhoto(i)"><text class="photos__del-x">×</text></view>
          </view>
          <view v-if="form.photos.length < 12" class="photos__add" hover-class="photos__add--press"
            :hover-stay-time="60" @click="addPhotos">
            <text class="photos__add-plus">＋</text>
            <text class="photos__add-text">{{ photoUploading ? '上传中…' : '添加' }}</text>
          </view>
        </view>
        <text class="group-hint">这些会显示在你博客的「关于我」页，最多 12 张。</text>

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
import { avatarBg, initialOf } from '../../utils/avatar.js'

export default {
  data() {
    return {
      login: '',
      owner: false,   // 只有站长才展示「主页链接」字段（普通注册用户没有门户头像跳转的场景）
      form: {
        name: '', avatarUrl: '', bio: '', location: '', blog: '', htmlUrl: '',
        school: '', company: '', jobTitle: '', hobbies: '', photos: [],
      },
      currentPassword: '',
      newPassword: '',
      saving: false,
      uploading: false,
      photoUploading: false,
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
    avatarBg,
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
          school: p.school || '',
          company: p.company || '',
          jobTitle: p.jobTitle || '',
          hobbies: p.hobbies || '',
          photos: Array.isArray(p.photos) ? p.photos.slice() : [],
        }
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },

    /**
     * 站长走 /api/admin/upload，注册用户走 /api/me/upload —— 否则非站长会 403。
     * addToAlbum:false —— 头像和个人照片不是相册照片（个人照片单独存在 user.photos），
     * 不传 false 的话这两处上传会顺手往相册里塞一条，表现为相册里凭空多出重复图。
     */
    uploadOne(path) {
      return this.owner
        ? api.uploadImage(path, { addToAlbum: false })
        : api.uploadImageMe(path, { addToAlbum: false })
    },

    pickAvatar() {
      if (this.uploading) return
      uni.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        success: async ({ tempFilePaths }) => {
          this.uploading = true
          try {
            const data = await this.uploadOne(tempFilePaths[0])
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

    // ── 个人照片 ──────────────────────────────────────────
    addPhotos() {
      if (this.photoUploading) return
      const room = 12 - this.form.photos.length
      if (room <= 0) { uni.showToast({ title: '最多 12 张', icon: 'none' }); return }
      uni.chooseImage({
        count: room,
        sizeType: ['compressed'],
        success: async ({ tempFilePaths }) => {
          this.photoUploading = true
          uni.showLoading({ title: '上传中…', mask: true })
          try {
            for (const path of tempFilePaths) {
              if (this.form.photos.length >= 12) break
              const data = await this.uploadOne(path)
              if (data && data.url) this.form.photos.push(data.url)
            }
            uni.showToast({ title: '已上传，别忘了保存', icon: 'none' })
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message || '上传失败', icon: 'none', duration: 2500 })
          } finally {
            uni.hideLoading()
            this.photoUploading = false
          }
        },
      })
    },
    removePhoto(i) {
      this.form.photos.splice(i, 1)
    },
    previewPhoto(i) {
      const urls = this.form.photos.map((u) => this.fullUrl(u))
      uni.previewImage({ current: urls[i], urls })
    },

    async save() {
      if (this.saving) return

      if (this.newPassword && !this.currentPassword) {
        uni.showToast({ title: '改密码要先填当前密码', icon: 'none' })
        return
      }

      // /api/me/profile 吃这些字段（服务端 SelfProfileUpdate）——
      // htmlUrl 只对站长有意义，就不下发；密码走独立的 /api/auth/me/password。
      const payload = {
        name: this.form.name,
        bio: this.form.bio,
        avatarUrl: this.form.avatarUrl,
        blog: this.form.blog,
        location: this.form.location,
        school: this.form.school,
        company: this.form.company,
        jobTitle: this.form.jobTitle,
        hobbies: this.form.hobbies,
        photos: this.form.photos,
      }

      this.saving = true
      try {
        await api.updateMyProfile(payload)

        // 「主页链接」(htmlUrl) 只有站长有，/api/me/profile 不收这个字段，
        // 单独走 /api/admin/profile 提交（后端 null 跳过语义，只发这一项，
        // 其余字段和密码都不受影响）。非站长没有这一项，跳过。
        if (this.owner) {
          await api.updateProfile({ htmlUrl: this.form.htmlUrl })
        }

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
.page { height: 100vh; display: flex; flex-direction: column; background: $bg; }

.topbar {
  background: $surface; border-bottom: 1rpx solid $hairline;
  padding-left: 16rpx; padding-right: 16rpx; flex-shrink: 0;
}
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn {
  min-width: 68rpx; height: 68rpx; border-radius: 34rpx;
  padding: 0 16rpx;
  display: flex; align-items: center; justify-content: center;
}
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.nav-btn__save { font-size: 27rpx; color: $primary; font-weight: 600; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: $ink; }

.body { flex: 1; height: 0; }
/* QQ 风：整宽分组，两边不留空 */
.body__inner { padding: 0 0 24rpx; }

.avatar-row {
  display: flex; flex-direction: row; align-items: center; gap: 24rpx;
  background: $surface; border: none; border-radius: 0;
  padding: 30rpx 32rpx;
}
.avatar { width: 120rpx; height: 120rpx; border-radius: 60rpx; background: $avatar-empty; flex-shrink: 0; }
.avatar--empty {
  display: flex; align-items: center; justify-content: center;
}
.avatar__letter { font-size: 52rpx; font-weight: 700; color: #fff; }
.avatar-row__info { flex: 1; display: flex; flex-direction: column; gap: 16rpx; }
.avatar-row__login { font-size: 30rpx; font-weight: 600; color: $ink; }
.avatar-row__btn {
  align-self: flex-start;
  padding: 12rpx 30rpx; border-radius: $radius-pill;
  background: $surface-2; border: 1rpx solid $border;
}
.avatar-row__btn--press { background: $surface-2; }
.avatar-row__btn-text { font-size: 24rpx; color: $primary; }

.group-label { display: block; font-size: 23rpx; color: $text-faint; margin: 28rpx 32rpx 12rpx; }
.group { background: $surface; border: none; border-radius: 0; overflow: hidden; }
.item {
  display: flex; flex-direction: row; align-items: center;
  padding: 24rpx 32rpx; border-bottom: 1rpx solid $hairline; gap: 20rpx;
}
.item--last { border-bottom: none; }
.item__label { font-size: 27rpx; color: $ink; width: 150rpx; flex-shrink: 0; }
.item__input { flex: 1; font-size: 27rpx; color: $ink; text-align: right; }
.item__input--wide { text-align: left; }
/* 简介：多行文本域，随内容自动长高，写多少显示多少 */
.item--column { flex-direction: column; align-items: stretch; }
.item__textarea {
  width: 100%; min-height: 110rpx; margin-top: 12rpx;
  font-size: 27rpx; color: $ink; line-height: 1.5;
}
.ph { color: $text-faint; }

.group-hint { display: block; font-size: 22rpx; color: $text-faint; line-height: 1.6; margin: 14rpx 8rpx 0; }

/* 个人照片：方格网格，每行 4 个 */
.photos { display: flex; flex-direction: row; flex-wrap: wrap; gap: 16rpx;
  background: $surface; border: 1rpx solid $border; border-radius: $radius-lg; padding: 20rpx; }
.photos__cell { position: relative; width: calc((100% - 48rpx) / 4); aspect-ratio: 1 / 1; }
.photos__img { width: 100%; height: 100%; border-radius: $radius-sm; background: $avatar-empty; }
.photos__del { position: absolute; top: -10rpx; right: -10rpx; width: 36rpx; height: 36rpx;
  border-radius: 50%; background: rgba(17, 24, 39, .78); border: 2rpx solid $surface;
  display: flex; align-items: center; justify-content: center; }
.photos__del-x { font-size: 26rpx; color: #fff; line-height: 1; margin-top: -2rpx; }
.photos__add { width: calc((100% - 48rpx) / 4); aspect-ratio: 1 / 1; border-radius: $radius-sm;
  border: 2rpx dashed $text-mute; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 6rpx; }
.photos__add--press { background: $surface-press; }
.photos__add-plus { font-size: 44rpx; color: $text-faint; line-height: 1; }
.photos__add-text { font-size: 21rpx; color: $text-faint; }

.save-btn {
  height: 96rpx; border-radius: $radius-md; margin-top: 44rpx;
  background: linear-gradient(180deg, $primary 0%, $primary-deep 100%);
  display: flex; align-items: center; justify-content: center;
}
.save-btn--press { opacity: .88; }
.save-btn__text { font-size: 30rpx; font-weight: 600; color: $on-primary; }
</style>
