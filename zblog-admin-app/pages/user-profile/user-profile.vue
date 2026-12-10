<template>
  <view class="page">

    <!-- 透明返回栏，浮在封面上 -->
    <view class="navbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
        <text class="nav-btn__icon">‹</text>
      </view>
    </view>

    <scroll-view class="body" scroll-y>
      <view class="body__inner">

        <view v-if="loading" class="tip" :style="{ paddingTop: (statusBarHeight + 160) + 'px' }"><text class="tip__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load"><text class="state__btn-text">重试</text></view>
        </view>

        <block v-else-if="user">
          <!-- 封面墙 -->
          <view class="cover">
            <image v-if="user.coverUrl" class="cover__img" :src="fullUrl(user.coverUrl)" mode="aspectFill" />
            <view v-else class="cover__img cover__img--grad"></view>
          </view>

          <!-- 资料白卡 -->
          <view class="pcard">
            <view class="pcard__row">
              <image v-if="user.avatarUrl" class="pcard__ava" :src="fullUrl(user.avatarUrl)" mode="aspectFill" />
              <view v-else class="pcard__ava pcard__ava--empty" :style="{ background: avatarBg(login) }"><text class="pcard__letter">{{ initial(user.name) }}</text></view>
              <view class="pcard__id">
                <text class="pcard__name">{{ user.name }}</text>
                <text class="pcard__sub">昵称：{{ user.name }}</text>
                <text class="pcard__sub">账号：{{ user.login }}</text>
              </view>
              <view class="pcard__stat">
                <text class="pcard__stat-num">{{ user.postCount }}</text>
                <text class="pcard__stat-label">篇文章</text>
              </view>
            </view>

            <!-- 个性签名：有 bio 才出现 -->
            <text v-if="user.bio" class="pcard__sign">{{ user.bio }}</text>

            <!-- 资料标签行：所在地/单位/职位/学校/爱好，拿到啥拼啥 -->
            <text v-if="infoLine" class="pcard__tags">{{ infoLine }}</text>
          </view>

          <!-- 入口组 -->
          <view class="group">
            <view v-if="user.relation === 'self'" class="item" hover-class="item--press" :hover-stay-time="60" @click="editProfile">
              <image class="item__ic" :src="ic('user', $ink)" mode="widthFix" />
              <text class="item__label">编辑资料</text>
              <text class="item__hint">头像 · 签名 · 照片</text>
              <text class="item__arrow">›</text>
            </view>
            <view class="item" hover-class="item--press" :hover-stay-time="60" @click="openSpace">
              <image class="item__ic" :src="ic('moments', '#f59e0b')" mode="widthFix" />
              <text class="item__label">{{ whose }} 的空间</text>
              <text class="item__hint">动态 · 背景墙</text>
              <text class="item__arrow">›</text>
            </view>
            <view class="item" hover-class="item--press" :hover-stay-time="60" @click="openUserBlog">
              <image class="item__ic" :src="ic('note', $ink)" mode="widthFix" />
              <text class="item__label">{{ whose }} 的博客</text>
              <text class="item__hint">{{ user.postCount }} 篇文章</text>
              <text class="item__arrow">›</text>
            </view>
            <view class="item" :class="{ 'item--last': !user.blog }" hover-class="item--press" :hover-stay-time="60" @click="openUserPhotos">
              <image class="item__ic" :src="ic('image', '#10b981')" mode="widthFix" />
              <text class="item__label">{{ whose }} 的相册</text>
              <text class="item__hint">查看照片</text>
              <text class="item__arrow">›</text>
            </view>
            <view v-if="user.blog" class="item item--last" hover-class="item--press" :hover-stay-time="60" @click="openBlog">
              <image class="item__ic" :src="ic('link', '#06b6d4')" mode="widthFix" />
              <text class="item__label">网站</text>
              <text class="item__hint item__hint--link">{{ user.blog }}</text>
            </view>
          </view>

          <!-- 精选照片：放在底部操作按钮上方那块空白区（QQ 风，横向铺缩略图） -->
          <view v-if="user.photos && user.photos.length" class="group">
            <view class="phead">
              <image class="phead__ic" :src="ic('image', '#10b981')" mode="widthFix" />
              <text class="phead__label">精选照片</text>
              <text class="phead__count">{{ user.photos.length }} 张</text>
            </view>
            <scroll-view class="phstrip" scroll-x>
              <view class="phstrip__track">
                <image v-for="(p, i) in user.photos" :key="i" class="phshot"
                  :src="fullUrl(p)" mode="aspectFill" @click="previewPhoto(i)" />
              </view>
            </scroll-view>
          </view>

          <view style="height: 200rpx"></view>
        </block>
      </view>
    </scroll-view>

    <!-- 底部操作条：跟着关系变（QQ 风） -->
    <view v-if="user" class="footer" :style="{ paddingBottom: 'calc(20rpx + env(safe-area-inset-bottom))' }">
      <block v-if="user.relation === 'friend'">
        <view class="fbtn fbtn--ghost" hover-class="fbtn--press" :hover-stay-time="60" @click="confirmRemove">
          <text class="fbtn__text fbtn__text--ghost">删除好友</text>
        </view>
        <view class="fbtn fbtn--primary" hover-class="fbtn--press" :hover-stay-time="60" @click="chat">
          <text class="fbtn__text fbtn__text--primary">发消息</text>
        </view>
      </block>
      <view v-else-if="user.relation === 'none'" class="fbtn fbtn--primary fbtn--wide" hover-class="fbtn--press" :hover-stay-time="60" @click="add">
        <text class="fbtn__text fbtn__text--primary">加为好友</text>
      </view>
      <view v-else-if="user.relation === 'pending_in'" class="fbtn fbtn--primary fbtn--wide" hover-class="fbtn--press" :hover-stay-time="60" @click="acceptReq">
        <text class="fbtn__text fbtn__text--primary">接受好友请求</text>
      </view>
      <view v-else-if="user.relation === 'pending_out'" class="fbtn fbtn--dim fbtn--wide">
        <text class="fbtn__text fbtn__text--dim">已发送申请，等待通过</text>
      </view>
      <view v-else-if="user.relation === 'self'" class="fbtn fbtn--primary fbtn--wide" hover-class="fbtn--press" :hover-stay-time="60" @click="openSpace">
        <text class="fbtn__text fbtn__text--primary">进入我的空间</text>
      </view>
    </view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'
import { iconUri } from '../../utils/icons.js'
import { avatarBg, initialOf } from '../../utils/avatar.js'

export default {
  data() {
    return { login: '', user: null, loading: false, error: '', statusBarHeight: 20 }
  },
  computed: {
    /** 看自己写「我」，看别人写「TA」 */
    whose() { return this.user && this.user.relation === 'self' ? '我' : 'TA' },
    /** 资料标签：所在地/单位/职位/学校/爱好，拼成一行 */
    infoLine() {
      if (!this.user) return ''
      const u = this.user
      const parts = []
      if (u.location) parts.push('现居 ' + u.location)
      if (u.company) parts.push(u.company)
      if (u.jobTitle) parts.push(u.jobTitle)
      if (u.school) parts.push(u.school)
      if (u.hobbies) {
        u.hobbies.split(/[,，、]/).map((s) => s.trim()).filter(Boolean).forEach((h) => parts.push(h))
      }
      return parts.join('  ·  ')
    },
  },
  onLoad(query) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.login = decodeURIComponent(query.login || '')
    this.load()
  },
  methods: {
    avatarBg,
    ic(name, color) { return iconUri(name, color || this.$tone('mute')) },
    back() { uni.navigateBack() },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    async load() {
      this.loading = true; this.error = ''
      try {
        this.user = await api.social.userProfile(this.login)
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = false
      }
    },

    editProfile() { uni.navigateTo({ url: '/pages/profile/profile' }) },
    previewPhoto(i) {
      const urls = (this.user.photos || []).map((u) => this.fullUrl(u))
      if (!urls.length) return
      uni.previewImage({ current: urls[i], urls })
    },
    openSpace() {
      uni.navigateTo({ url: '/pages/user-space/user-space?login=' + encodeURIComponent(this.user.login)
        + '&name=' + encodeURIComponent(this.user.name || '') })
    },
    chat() {
      uni.navigateTo({ url: '/pages/chat/chat?login=' + encodeURIComponent(this.user.login) + '&name=' + encodeURIComponent(this.user.name) })
    },
    async add() {
      try {
        await api.social.addFriend(this.user.login)
        uni.showToast({ title: '已发送申请', icon: 'none' })
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },
    async acceptReq() {
      if (!this.user.requestId) return
      try {
        await api.social.accept(this.user.requestId)
        uni.showToast({ title: '已添加', icon: 'none' })
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },
    confirmRemove() {
      uni.showModal({
        title: '删除好友',
        content: `确定删除好友「${this.user.name}」？聊天记录会保留，但删除后不能再互发消息。`,
        confirmText: '删除', confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            await api.social.removeFriend(this.user.login)
            uni.showToast({ title: '已删除', icon: 'none' })
            this.load()
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
          }
        },
      })
    },
    openBlog() {
      const url = this.user.blog
      if (!url) return
      // #ifdef H5
      window.open(/^https?:\/\//i.test(url) ? url : 'http://' + url, '_blank')
      // #endif
      // #ifndef H5
      uni.setClipboardData({ data: url, success: () => uni.showToast({ title: '网址已复制', icon: 'none' }) })
      // #endif
    },

    /** 进入 TA 的博客/相册：门户端约定 ?u=login 就是对方空间 */
    openUserBlog() { this._openSpace('/blog.html', '的博客') },
    openUserPhotos() { this._openSpace('/photos.html', '的相册') },
    _openSpace(path, suffix) {
      const base = getServer().replace(/\/$/, '')
      const login = this.user && this.user.login
      if (!login) return
      const url = base + path + '?u=' + encodeURIComponent(login)
      const title = (this.user.name || login) + suffix
      // #ifdef H5
      window.open(url, '_blank')
      // #endif
      // #ifndef H5
      uni.navigateTo({
        url: '/pages/webview/webview?url=' + encodeURIComponent(url)
          + '&title=' + encodeURIComponent(title),
      })
      // #endif
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: $bg; position: relative; }

/* 透明返回栏浮在封面上 */
.navbar { position: absolute; top: 0; left: 0; right: 0; z-index: 20; padding: 0 20rpx; }
.nav-btn { width: 64rpx; height: 64rpx; border-radius: 50%; margin-top: 8rpx;
  display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.18); }
.nav-btn--press { background: rgba(0,0,0,.32); }
.nav-btn__icon { font-size: 48rpx; color: #fff; line-height: 1; margin-top: -6rpx; }

.body { flex: 1; height: 0; }
.body__inner { padding: 0; }

/* ── 封面墙 ────────────────────────────────────────────── */
.cover { width: 100%; height: 440rpx; background: $border; }
.cover__img { width: 100%; height: 440rpx; }
.cover__img--grad { background: linear-gradient(135deg, $primary 0%, #6b52c9 55%, #8b5cf6 100%); }

/* ── 资料白卡：盖住封面底部一点 ─────────────────────────── */
.pcard {
  position: relative; margin-top: -40rpx;
  background: $surface; border-radius: $radius-xl $radius-xl 0 0;
  padding: 34rpx 32rpx 26rpx;
}
.pcard__row { display: flex; flex-direction: row; align-items: center; gap: 24rpx; }
.pcard__ava {
  width: 132rpx; height: 132rpx; border-radius: 50%; flex-shrink: 0;
  background: $avatar-empty; border: 5rpx solid $surface; box-shadow: 0 6rpx 18rpx rgba(15,23,42,.12);
  margin-top: -70rpx;   /* 头像上探到封面 */
}
.pcard__ava--empty { display: flex; align-items: center; justify-content: center; }
.pcard__letter { font-size: 58rpx; font-weight: 700; color: #fff; }
.pcard__id { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.pcard__name { font-size: 38rpx; font-weight: 800; color: $ink; }
.pcard__sub { font-size: 23rpx; color: $text-faint; }
.pcard__stat { display: flex; flex-direction: column; align-items: center; flex-shrink: 0; }
.pcard__stat-num { font-size: 34rpx; font-weight: 800; color: $primary; line-height: 1.1; }
.pcard__stat-label { font-size: 20rpx; color: $text-faint; margin-top: 2rpx; }

/* 个性签名：签名一句话，稍强调 */
.pcard__sign { display: block; margin-top: 20rpx; font-size: 26rpx; color: $ink; line-height: 1.55; }
.pcard__tags { display: block; margin-top: 16rpx; font-size: 24rpx; color: $text-faint; line-height: 1.6; }

/* ── 精选照片 ──────────────────────────────────────────── */
.phead { display: flex; flex-direction: row; align-items: center; padding: 26rpx 32rpx 4rpx; gap: 16rpx; }
.phead__ic { width: 36rpx; height: 36rpx; flex-shrink: 0; }
.phead__label { flex: 1; font-size: 28rpx; font-weight: 600; color: $ink; }
.phead__count { font-size: 22rpx; color: $text-faint; }
.phstrip { width: 100%; white-space: nowrap; padding: 20rpx 0 26rpx; }
.phstrip__track { display: inline-flex; flex-direction: row; padding: 0 32rpx; gap: 16rpx; }
.phshot { width: 200rpx; height: 200rpx; border-radius: $radius-md; background: $avatar-empty; flex-shrink: 0; }

/* ── 入口组 ────────────────────────────────────────────── */
.group { background: $surface; margin-top: 8rpx; overflow: hidden; }
.item { position: relative; display: flex; flex-direction: row; align-items: center;
  padding: 28rpx 32rpx; gap: 20rpx; }
.item::after { content: ''; position: absolute; left: 92rpx; right: 0; bottom: 0; height: 1rpx; background: $surface-2; }
.item--last::after, .item:last-child::after { display: none; }
.item--press { background: $surface-press; }
.item__ic { width: 40rpx; height: 40rpx; flex-shrink: 0; }
.item__label { font-size: 28rpx; color: $ink; flex-shrink: 0; }
.item__hint { flex: 1; text-align: right; font-size: 23rpx; color: $text-faint;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item__hint--link { color: $primary; }
.item__arrow { flex-shrink: 0; font-size: 32rpx; color: $text-mute; line-height: 1; margin-left: 4rpx; }

/* ── 底部操作条 ────────────────────────────────────────── */
.footer {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 30;
  display: flex; flex-direction: row; gap: 20rpx;
  padding: 16rpx 32rpx 20rpx;
  background: rgba(255,255,255,.94);
  border-top: 1rpx solid $hairline;
}
.fbtn { flex: 1; height: 88rpx; border-radius: 44rpx;
  display: flex; align-items: center; justify-content: center; }
.fbtn--wide { flex: 1; }
.fbtn--press { opacity: .85; }
.fbtn--primary { background: linear-gradient(135deg, $primary 0%, $primary-deep 100%);
  box-shadow: 0 8rpx 20rpx rgba(58, 72, 184, .28); }
.fbtn--ghost { background: $surface-2; }
.fbtn--dim { background: $surface-2; }
.fbtn__text { font-size: 29rpx; font-weight: 600; }
.fbtn__text--primary { color: #fff; }
.fbtn__text--ghost { color: $text-dim; }
.fbtn__text--dim { color: $text-faint; }

.tip { padding: 60rpx 0; text-align: center; }
.tip__text { font-size: 25rpx; color: $text-faint; }
.state { padding: 200rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: $text-faint; text-align: center; line-height: 1.6; }
.state__btn { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: $radius-pill; background: $surface; border: 1rpx solid $border; }
.state__btn--press { background: $surface-2; }
.state__btn-text { font-size: 26rpx; color: $primary; }
</style>
