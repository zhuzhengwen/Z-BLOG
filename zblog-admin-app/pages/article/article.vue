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
.body__inner { padding: 32rpx 36rpx; }

.title { display: block; font-size: 44rpx; font-weight: 800; color: #16232b; line-height: 1.35; }

.meta { display: flex; flex-direction: row; align-items: center; gap: 12rpx; margin-top: 24rpx; flex-wrap: wrap; }
.meta__avatar { width: 56rpx; height: 56rpx; border-radius: 14rpx; background: #e7edee; }
.meta__avatar--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #12808c 0%, #0c626c 100%); }
.meta__letter { font-size: 26rpx; font-weight: 700; color: #fff; }
.meta__author { font-size: 25rpx; color: #12808c; font-weight: 600; }
.meta__dot { font-size: 22rpx; color: #b9c6c8; }
.meta__time, .meta__views { font-size: 23rpx; color: #869aa1; }

.tags { display: flex; flex-direction: row; flex-wrap: wrap; gap: 12rpx; margin-top: 22rpx; }
.tag { font-size: 22rpx; padding: 6rpx 18rpx; border-radius: 99rpx; }
.tag--menu { background: rgba(18, 128, 140, .1); color: #12808c; }
.tag--label { background: #e9eff0; color: #566a71; }

.divider { height: 1rpx; background: #e7edee; margin: 30rpx 0 8rpx; }

.content { font-size: 30rpx; color: #22333b; line-height: 1.8; }

.tip { padding: 80rpx 0; text-align: center; }
.tip__text { font-size: 25rpx; color: #869aa1; }
.state { padding: 120rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: #869aa1; text-align: center; line-height: 1.6; }
.state__btn { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: 99rpx; background: #fff; border: 1rpx solid #e2e9ea; }
.state__btn--press { background: #e9eff0; }
.state__btn-text { font-size: 26rpx; color: #12808c; }
</style>
