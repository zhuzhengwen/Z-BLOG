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

    <scroll-view class="body" scroll-y :scroll-into-view="scrollTarget">
      <view class="body__inner">

        <view v-if="loading" class="tip"><text class="tip__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load"><text class="state__btn-text">重试</text></view>
        </view>

        <block v-else-if="post">
          <text class="title">{{ post.title }}</text>

          <!-- 作者一行：头像 + 名字 + 副信息 -->
          <view class="meta">
            <image v-if="authorAvatar" class="meta__avatar" :src="fullUrl(authorAvatar)" mode="aspectFill" />
            <view v-else class="meta__avatar meta__avatar--empty" :style="{ background: avatarBg(authorLogin) }"><text class="meta__letter">{{ initial(authorName) }}</text></view>
            <view class="meta__col">
              <text class="meta__author">{{ authorName }}</text>
              <view class="meta__sub">
                <text class="meta__time">{{ absolute(post.createdAt) }}</text>
                <text class="meta__gap"></text>
                <text class="meta__views">{{ post.views }} 阅读</text>
              </view>
            </view>
          </view>

          <!-- 菜单 + 标签 -->
          <view v-if="menus.length || (post.labels && post.labels.length)" class="tags">
            <text v-for="mt in menus" :key="'mn'+mt" class="tag tag--menu">{{ mt }}</text>
            <text v-for="lb in post.labels" :key="'lb'+labelName(lb)" class="tag tag--label"># {{ labelName(lb) }}</text>
          </view>

          <view class="divider"></view>

          <!-- 正文 -->
          <rich-text class="content" :nodes="bodyHtml"></rich-text>
          <view class="article-actions">
            <button class="article-vote" :aria-pressed="Boolean(post.liked)" :disabled="voting" @click="vote">
              <image :src="ic('thumbs-up', $tone('primary'))" mode="aspectFit" /><text>{{ post.liked ? '已赞同' : '赞同' }}{{ post.likes ? ' · ' + post.likes : '' }}</text>
            </button>
          </view>

          <!-- 点赞的人 -->
          <view v-if="likers.length" class="likers">
            <view class="likers__head">
              <text class="likers__ic">❤</text>
              <text class="likers__title">点赞</text>
              <text class="likers__count">{{ likers.length }}</text>
            </view>
            <view class="likers__list">
              <view v-for="u in likers" :key="'lk-' + u.login" class="liker"
                hover-class="liker--press" :hover-stay-time="60" @click="openUser(u.login)">
                <image v-if="u.avatarUrl" class="liker__avatar" :src="fullUrl(u.avatarUrl)" mode="aspectFill" />
                <view v-else class="liker__avatar liker__avatar--empty" :style="{ background: avatarBg(u.login) }"><text class="liker__letter">{{ initial(u.name) }}</text></view>
                <text class="liker__name">{{ u.name || u.login }}</text>
              </view>
            </view>
          </view>

          <!-- 评论 -->
          <view class="comments" id="article-comments">
            <view class="comments__head">
              <text class="comments__title">评论</text>
              <text class="comments__count">{{ commentTotal }}</text>
            </view>

            <view v-if="commentsLoading" class="comments__tip"><text class="comments__tip-text">加载中…</text></view>
            <view v-else-if="!commentTree.length" class="comments__tip"><text class="comments__tip-text">还没有评论，快来抢沙发</text></view>

            <view v-else class="cmts">
              <view v-for="c in commentTree" :key="c.id" class="cmt">
                <image v-if="c.author && c.author.avatarUrl" class="cmt__avatar"
                  :src="fullUrl(c.author.avatarUrl)" mode="aspectFill" @click="openUser(c.author.login)" />
                <view v-else class="cmt__avatar cmt__avatar--empty" :style="{ background: avatarBg(c.author && c.author.login) }" @click="openUser(c.author && c.author.login)">
                  <text class="cmt__letter">{{ initial(c.author && c.author.name) }}</text>
                </view>
                <view class="cmt__main">
                  <view class="cmt__top">
                    <text class="cmt__name">{{ c.author ? c.author.name : '匿名' }}</text>
                    <text class="cmt__time">{{ relative(c.createdAt) }}</text>
                  </view>
                  <text class="cmt__body" selectable>{{ c.body }}</text>

                  <!-- 回复平铺一层 -->
                  <view v-if="c.replies.length" class="replies">
                    <view v-for="r in c.replies" :key="r.id" class="reply">
                      <view class="reply__row">
                        <text class="reply__name">{{ r.author ? r.author.name : '匿名' }}</text>
                        <text v-if="r.replyTo" class="reply__to">回复 @{{ r.replyTo }}</text>
                      </view>
                      <text class="reply__body" selectable>{{ r.body }}</text>
                      <text class="reply__time">{{ relative(r.createdAt) }}</text>
                    </view>
                  </view>
                </view>
              </view>
            </view>
            <view class="comment-form">
              <textarea v-model="comment" maxlength="500" aria-label="写评论" placeholder="写评论" :disabled="sending" />
              <button :disabled="sending || !comment.trim()" @click="sendComment">发表评论</button>
            </view>
          </view>
        </block>

        <view style="height: 80rpx"></view>
      </view>
    </scroll-view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'
import { absoluteDate, relativeDate } from '../../utils/format.js'
import { renderMarkdown } from '../../utils/markdown.js'
import { iconUri } from '../../utils/icons.js'
import { avatarBg, initialOf } from '../../utils/avatar.js'

export default {
  data() {
    return {
      number: 0, menus: [], post: null, loading: false, error: '', statusBarHeight: 20,
      likers: [], comments: [], commentsLoading: false, comment: '', sending: false,
      voting: false, scrollTarget: '', openComments: false,
    }
  },
  computed: {
    authorName() { return (this.post && this.post.author && this.post.author.name) || '' },
    // 占位头像的身份色按账号取，同一作者在哪一页都是同一支色
    authorLogin() { return (this.post && this.post.author && this.post.author.login) || '' },
    authorAvatar() { return (this.post && this.post.author && this.post.author.avatarUrl) || '' },
    bodyHtml() {
      if (!this.post) return ''
      return renderMarkdown(this.post.body || '', getServer().replace(/\/$/, ''))
    },
    commentTotal() { return this.comments.length },
    /** 平铺评论 → 两层树（顶层 + 平铺回复），和朋友圈卡片一致 */
    commentTree() {
      const byId = {}
      this.comments.forEach(c => { byId[c.id] = Object.assign({}, c, { replies: [] }) })
      const tops = []
      this.comments.forEach(c => {
        const node = byId[c.id]
        const parent = c.parentId && byId[c.parentId] ? byId[c.parentId] : null
        if (!parent) { tops.push(node); return }
        let root = parent
        while (root.parentId && byId[root.parentId]) root = byId[root.parentId]
        root.replies.push(node)
      })
      return tops
    },
  },
  onLoad(query) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.number = Number(query.number)
    this.openComments = query.section === 'comments'
    const menus = decodeURIComponent(query.menus || '')
    this.menus = menus ? menus.split(',').filter(Boolean) : []
    this.load()
  },
  methods: {
    avatarBg,
    ic(name, color) { return iconUri(name, color || this.$tone('mute')) },
    back() { uni.navigateBack() },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    absolute(iso) { return absoluteDate(iso) },
    relative(iso) { return relativeDate(iso) },
    labelName(l) { return typeof l === 'string' ? l : (l && l.name) || '' },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    openUser(login) {
      if (!login || login === 'ghost') return
      uni.navigateTo({ url: '/pages/user-profile/user-profile?login=' + encodeURIComponent(login) })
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
      // 正文出来后再补点赞人和评论，两个接口失败都不影响正文阅读
      if (this.post) {
        this.loadSocial()
        if (this.openComments) this.$nextTick(() => { this.scrollTarget = 'article-comments' })
      }
    },
    async loadSocial() {
      this.commentsLoading = true
      try {
        const [likers, comments] = await Promise.all([
          api.getLikers(this.number).catch(() => []),
          api.getPublicComments(this.number).catch(() => []),
        ])
        this.likers = likers || []
        this.comments = comments || []
      } finally {
        this.commentsLoading = false
      }
    },
    async vote() {
      if (this.voting || !this.post) return
      this.voting = true
      try {
        const result = await (this.post.liked ? api.social.unlike(this.number) : api.social.like(this.number))
        this.post = { ...this.post, liked: result.liked, likes: result.likeCount }
        uni.$emit('reading:article-updated', { number: this.number, liked: result.liked, likes: result.likeCount })
        api.getLikers(this.number).then(list => { this.likers = list }).catch(() => {})
      } catch (error) {
        uni.showToast({ title: error.message || '操作失败', icon: 'none' })
      } finally {
        this.voting = false
      }
    },
    async sendComment() {
      const body = this.comment.trim()
      if (!body || this.sending) return
      this.sending = true
      try {
        const comment = await api.social.addComment(this.number, body)
        this.comment = ''
        try {
          this.comments = await api.getPublicComments(this.number)
        } catch (_) {
          if (comment && !this.comments.some(item => item.id === comment.id)) this.comments.push(comment)
        }
        uni.$emit('reading:article-updated', { number: this.number, comments: this.comments.length })
      } catch (error) {
        uni.showToast({ title: error.message || '评论失败', icon: 'none' })
      } finally {
        this.sending = false
      }
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: $surface; }

.topbar { background: $surface; border-bottom: 1rpx solid $hairline; padding: 0 16rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 400; color: $ink; }

.body { flex: 1; height: 0; }
/* 顶部多留 20rpx 给 topbar 呼吸；左右 32rpx 比正文更松一点，观感不再贴边 */
.body__inner { padding: 48rpx 32rpx 60rpx; }

.title {
  display: block; font-size: 44rpx; font-weight: 400; color: $ink;
  line-height: 1.34; letter-spacing: -0.5rpx;
}

/* 头像放大 + 作者/副信息竖排；一行装完，视觉上不再是「四段挤在一起」 */
.meta {
  display: flex; flex-direction: row; align-items: center;
  gap: 18rpx; margin-top: 40rpx;
}
.meta__avatar { width: 68rpx; height: 68rpx; border-radius: $radius-md; background: $avatar-empty; }
.meta__avatar--empty { display: flex; align-items: center; justify-content: center; }
.meta__letter { font-size: 28rpx; font-weight: 700; color: #fff; }
.meta__col { display: flex; flex-direction: column; gap: 4rpx; flex: 1; min-width: 0; }
.meta__author { font-size: 27rpx; color: $primary; font-weight: 600; }
.meta__sub { display: flex; flex-direction: row; align-items: center; }
.meta__gap { width: 2rpx; height: 20rpx; background: $border; margin: 0 16rpx; }
.meta__time, .meta__views { font-size: 22rpx; color: $text-faint; }

.tags {
  display: flex; flex-direction: row; flex-wrap: wrap; gap: 12rpx;
  margin-top: 32rpx;
}
.tag { font-size: 22rpx; padding: 8rpx 20rpx; border-radius: $radius-pill; line-height: 1.4; }
.tag--menu  { background: rgba(var(--c-primary-rgb, 26, 26, 26), .1); color: $primary; }
.tag--label { background: $surface-2; color: $text-dim; }

.divider { height: 1rpx; background: $surface-2; margin: 44rpx 0 32rpx; }

/* 正文：字号 33rpx，行高 1.85，比之前更透气；rich-text 顶层就是一个 div，宽度顶满 */
.content {
  font-size: 33rpx; color: $ink; line-height: 1.85;
  word-break: break-word;
}

/* ── 点赞的人 ─────────────────────────────────────────── */
.likers { margin-top: 56rpx; padding-top: 36rpx; border-top: 1rpx solid $hairline; }
.likers__head { display: flex; flex-direction: row; align-items: center; gap: 10rpx; margin-bottom: 22rpx; }
.likers__ic { font-size: 26rpx; color: $like; }
.likers__title { font-size: 27rpx; font-weight: 700; color: $ink; }
.likers__count { font-size: 24rpx; color: $text-faint; }
.likers__list { display: flex; flex-direction: row; flex-wrap: wrap; gap: 20rpx 28rpx; }
.liker { display: flex; flex-direction: row; align-items: center; gap: 12rpx; }
.liker--press { opacity: .6; }
.liker__avatar { width: 48rpx; height: 48rpx; border-radius: 50%; background: $avatar-empty; }
.liker__avatar--empty { display: flex; align-items: center; justify-content: center; }
.liker__letter { font-size: 22rpx; font-weight: 700; color: #fff; }
.liker__name { font-size: 25rpx; color: $text-dim; }

/* ── 评论 ─────────────────────────────────────────────── */
.comments { margin-top: 48rpx; padding-top: 36rpx; border-top: 1rpx solid $hairline; }
.comments__head { display: flex; flex-direction: row; align-items: baseline; gap: 12rpx; margin-bottom: 24rpx; }
.comments__title { font-size: 30rpx; font-weight: 400; color: $ink; }
.comments__count { font-size: 24rpx; color: $text-faint; }
.comments__tip { padding: 30rpx 0; }
.comments__tip-text { font-size: 25rpx; color: $text-faint; }
.article-actions { display: flex; margin-top: 18rpx; }
.article-actions .article-vote {
  display: flex; align-items: center; gap: 8rpx; margin: 0; padding: 0 14rpx; border-radius: 10rpx;
  background: $primary-tint; color: $primary; font-size: 26rpx;
}
.article-vote image { width: 31rpx; height: 31rpx; }
.article-vote::after, .comment-form button::after { border: 0; }
.comment-form { display: flex; flex-direction: column; align-items: flex-end; gap: 14rpx; margin: 12rpx 0 20rpx; }
.comment-form textarea {
  box-sizing: border-box; width: 100%; height: 128rpx; padding: 14rpx;
  border: 1rpx solid $border; border-radius: 12rpx; color: $ink; background: $surface; font-size: 28rpx;
}
.comment-form button { margin: 0; padding: 0 19rpx; border-radius: 10rpx; font-size: 26rpx; color: $on-primary; background: $primary; }
.comment-form button[disabled] { color: $text-dim; background: $surface-press; }

.cmts { display: flex; flex-direction: column; gap: 32rpx; }
.cmt { display: flex; flex-direction: row; gap: 18rpx; }
.cmt__avatar { width: 60rpx; height: 60rpx; border-radius: 50%; background: $avatar-empty; flex-shrink: 0; }
.cmt__avatar--empty { display: flex; align-items: center; justify-content: center; }
.cmt__letter { font-size: 24rpx; font-weight: 700; color: #fff; }
.cmt__main { flex: 1; min-width: 0; }
.cmt__top { display: flex; flex-direction: row; align-items: center; gap: 14rpx; margin-bottom: 6rpx; }
.cmt__name { font-size: 25rpx; font-weight: 600; color: $primary; }
.cmt__time { font-size: 21rpx; color: $text-faint; }
.cmt__body { display: block; font-size: 27rpx; color: $ink; line-height: 1.7; word-break: break-word; }

/* 回复：整体缩进一块浅底 */
.replies {
  margin-top: 16rpx; padding: 8rpx 18rpx;
  background: $surface-press; border-radius: $radius-sm;
  display: flex; flex-direction: column;
}
.reply { padding: 12rpx 0; }
.reply + .reply { border-top: 1rpx solid $hairline; }
.reply__row { display: flex; flex-direction: row; align-items: center; gap: 10rpx; margin-bottom: 4rpx; }
.reply__name { font-size: 24rpx; font-weight: 600; color: $primary; }
.reply__to { font-size: 21rpx; color: $text-faint; }
.reply__body { display: block; font-size: 26rpx; color: $ink; line-height: 1.65; word-break: break-word; }
.reply__time { display: block; font-size: 20rpx; color: $text-faint; margin-top: 6rpx; }

.tip { padding: 80rpx 0; text-align: center; }
.tip__text { font-size: 25rpx; color: $text-faint; }
.state { padding: 120rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: $text-faint; text-align: center; line-height: 1.6; }
.state__btn { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: $radius-pill; background: $surface; border: 1rpx solid $border; }
.state__btn--press { background: $surface-2; }
.state__btn-text { font-size: 26rpx; color: $primary; }
</style>
