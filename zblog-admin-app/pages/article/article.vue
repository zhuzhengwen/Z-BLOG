<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">文章</text>
        <view class="nav-btn"></view>
      </view>
    </view>

    <scroll-view class="body" scroll-y>
      <view class="body__inner">

        <view v-if="loading" class="tip"><text class="tip__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load"><text class="state__btn-text">重试</text></view>
        </view>

        <block v-else-if="post">
          <text class="title">{{ post.title }}</text>

          <!-- 作者 + 时间 -->
          <view class="meta">
            <image v-if="authorAvatar" class="meta__avatar" :src="fullUrl(authorAvatar)" mode="aspectFill" />
            <view v-else class="meta__avatar meta__avatar--empty"><text class="meta__letter">{{ initial(authorName) }}</text></view>
            <text class="meta__author">{{ authorName }}</text>
            <text class="meta__dot">·</text>
            <text class="meta__time">{{ absolute(post.createdAt) }}</text>
            <text class="meta__dot">·</text>
            <text class="meta__views">{{ post.views }} 阅读</text>
          </view>

          <!-- 菜单 + 标签 -->
          <view v-if="menus.length || (post.labels && post.labels.length)" class="tags">
            <text v-for="mt in menus" :key="'mn'+mt" class="tag tag--menu">{{ mt }}</text>
            <text v-for="lb in post.labels" :key="'lb'+labelName(lb)" class="tag tag--label"># {{ labelName(lb) }}</text>
          </view>

          <view class="divider"></view>

          <!-- 正文 -->
          <rich-text class="content" :nodes="bodyHtml"></rich-text>
        </block>

        <view style="height: 80rpx"></view>
      </view>
    </scroll-view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'
import { absoluteDate } from '../../utils/format.js'
import { renderMarkdown } from '../../utils/markdown.js'
import { iconUri } from '../../utils/icons.js'

export default {
  data() {
    return { number: 0, menus: [], post: null, loading: false, error: '', statusBarHeight: 20 }
  },
  computed: {
    authorName() { return (this.post && this.post.author && this.post.author.name) || '' },
    authorAvatar() { return (this.post && this.post.author && this.post.author.avatarUrl) || '' },
    bodyHtml() {
      if (!this.post) return ''
      return renderMarkdown(this.post.body || '', getServer().replace(/\/$/, ''))
    },
  },
  onLoad(query) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.number = query.number
    const menus = decodeURIComponent(query.menus || '')
    this.menus = menus ? menus.split(',').filter(Boolean) : []
    this.load()
  },
  methods: {
    ic(name, color) { return iconUri(name, color || '#b9c6c8') },
    back() { uni.navigateBack() },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    absolute(iso) { return absoluteDate(iso) },
    labelName(l) { return typeof l === 'string' ? l : (l && l.name) || '' },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    async load() {
      this.loading = true; this.error = ''
      try {
        this.post = await api.getPublicPost(this.number)
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = false
      }
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: #fff; }

.topbar { background: #fff; border-bottom: 1rpx solid #e2e9ea; padding: 0 20rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: #e9eff0; }
.nav-btn__icon { font-size: 52rpx; color: #16232b; line-height: 1; margin-top: -6rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: #16232b; }

.body { flex: 1; height: 0; }
/* 左右改用 24rpx，比原来 36rpx 宽一截；rich-text 里的行本来就有内衬感，不用外壳再挤 */
.body__inner { padding: 28rpx 24rpx 40rpx; }

.title {
  display: block; font-size: 46rpx; font-weight: 800; color: #16232b;
  line-height: 1.32; letter-spacing: -0.5rpx;
  padding: 0 4rpx;
}

.meta {
  display: flex; flex-direction: row; align-items: center;
  gap: 14rpx; margin-top: 26rpx; flex-wrap: wrap;
  padding: 0 4rpx;
}
.meta__avatar { width: 56rpx; height: 56rpx; border-radius: 14rpx; background: #e7edee; }
.meta__avatar--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); }
.meta__letter { font-size: 26rpx; font-weight: 700; color: #fff; }
.meta__author { font-size: 25rpx; color: #2563eb; font-weight: 600; }
.meta__dot { font-size: 22rpx; color: #b9c6c8; }
.meta__time, .meta__views { font-size: 23rpx; color: #869aa1; }

.tags {
  display: flex; flex-direction: row; flex-wrap: wrap; gap: 10rpx;
  margin-top: 22rpx; padding: 0 4rpx;
}
.tag { font-size: 22rpx; padding: 6rpx 16rpx; border-radius: 99rpx; line-height: 1.4; }
.tag--menu  { background: rgba(37, 99, 235, .1); color: #2563eb; }
.tag--label { background: #eef1f6; color: #566a71; }

.divider { height: 1rpx; background: #eef0f4; margin: 32rpx 4rpx 20rpx; }

/* 正文：rich-text 会以最外层 <div> 承接 nodes，字号/行高在这里定；
   markdown.js 内部为块级元素补了 margin，这里控制画布宽度就够 */
.content {
  font-size: 32rpx; color: #16232b; line-height: 1.8;
  word-break: break-word;
}

.tip { padding: 80rpx 0; text-align: center; }
.tip__text { font-size: 25rpx; color: #869aa1; }
.state { padding: 120rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: #869aa1; text-align: center; line-height: 1.6; }
.state__btn { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: 99rpx; background: #fff; border: 1rpx solid #e2e9ea; }
.state__btn--press { background: #e9eff0; }
.state__btn-text { font-size: 26rpx; color: #4d5edb; }
</style>
