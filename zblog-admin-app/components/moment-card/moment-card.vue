<template>
  <view class="card">
    <view class="card__body" hover-class="card--press" :hover-stay-time="60" @click="$emit('open', m)">
      <view class="card__head">
        <view class="card__head-main" @click.stop="$emit('open-author', m)">
          <image v-if="m.authorAvatar" class="card__avatar" :src="fullUrl(m.authorAvatar)" mode="aspectFill" />
          <view v-else class="card__avatar card__avatar--empty" :style="{ background: avatarBg(m.authorLogin) }"><text class="card__letter">{{ initial(m.authorName) }}</text></view>
          <view class="card__who">
            <text class="card__author">{{ m.authorName }}</text>
            <text class="card__time">{{ relative(m.createdAt) }}</text>
          </view>
        </view>
        <!-- 自己的文章：右上角三个点，编辑 / 删除 -->
        <view v-if="isMine" class="card__more" hover-class="card__more--press" :hover-stay-time="60"
          @click.stop="showPostMenu">
          <text class="card__more-dots">⋯</text>
        </view>
      </view>
      <text class="card__title">{{ m.title }}</text>
      <text v-if="m.excerpt" class="card__excerpt">{{ m.excerpt }}</text>

      <!-- 正文里的配图：直接铺一排缩略图，点图预览，不必点进文章 -->
      <view v-if="m.images && m.images.length" class="card__imgs"
        :class="{ 'card__imgs--one': m.images.length === 1 }">
        <image v-for="(img, i) in m.images" :key="i" class="card__img"
          :src="fullUrl(img)" mode="aspectFill" @click.stop="previewImages(i)" />
      </view>

      <view v-if="(m.menuTitles && m.menuTitles.length) || (m.labels && m.labels.length)" class="card__tags">
        <text v-for="mt in m.menuTitles" :key="'mn'+mt" class="tag tag--menu">{{ mt }}</text>
        <text v-for="lb in m.labels" :key="'lb'+lb" class="tag tag--label"># {{ lb }}</text>
      </view>
    </view>

    <!-- 互动条：点赞 + 评论 -->
    <view class="actions">
      <view class="actions__btn" hover-class="actions__btn--press" :hover-stay-time="60"
        @click.stop="toggleLike">
        <image class="actions__ic" :class="{ 'actions__ic--liked': m.liked }"
          :src="heartIcon(m.liked)" mode="widthFix" />
        <text class="actions__label" :class="{ 'actions__label--liked': m.liked }">
          {{ m.likeCount > 0 ? m.likeCount : '赞' }}
        </text>
      </view>
      <view class="actions__sep"></view>
      <view class="actions__btn" :class="{ 'actions__btn--on': m.commentsOpen }"
        hover-class="actions__btn--press" :hover-stay-time="60"
        @click.stop="toggleComments">
        <image class="actions__ic" :src="m.commentsOpen ? commentIconOn : commentIcon" mode="widthFix" />
        <text class="actions__label" :class="{ 'actions__label--on': m.commentsOpen }">
          {{ m.commentCount > 0 ? m.commentCount : '评论' }}
        </text>
      </view>
    </view>

    <!-- 评论区：内联展开在卡片内。再点一次收起 -->
    <view v-if="m.commentsOpen" class="cpanel">
      <view v-if="m.commentsLoading && !(m.comments && m.comments.length)" class="cpanel__tip">
        <text class="cpanel__tip-text">加载中…</text>
      </view>
      <view v-else-if="!tree.length" class="cpanel__tip">
        <text class="cpanel__tip-text">还没有评论，来说两句吧</text>
      </view>
      <view v-else class="cmts">
        <view v-for="c in tree" :key="c.id" class="cmt">
          <image v-if="c.author && c.author.avatarUrl" class="cmt__avatar"
            :src="fullUrl(c.author.avatarUrl)" mode="aspectFill" />
          <view v-else class="cmt__avatar cmt__avatar--empty" :style="{ background: avatarBg(c.author && c.author.login) }">
            <text class="cmt__letter">{{ initial(c.author && c.author.name) }}</text>
          </view>
          <view class="cmt__main">
            <view class="cmt__top">
              <text class="cmt__name">{{ c.author ? c.author.name : '匿名' }}</text>
              <text class="cmt__time">{{ relative(c.createdAt) }}</text>
            </view>
            <text class="cmt__body" selectable>{{ c.body }}</text>
            <view class="cmt__act" hover-class="cmt__act--press" :hover-stay-time="60"
              @click="startReply(c)">
              <image class="cmt__act-ic" :src="replyIcon" mode="widthFix" />
              <text class="cmt__act-text">回复</text>
            </view>

            <!-- 回复区：挂在顶层评论下平铺一层（微信朋友圈做法） -->
            <view v-if="c.replies.length" class="replies">
              <view v-for="r in c.replies" :key="r.id" class="reply"
                hover-class="reply--press" :hover-stay-time="60" @click="startReply(r)">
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

      <!-- 输入行 -->
      <view class="cpanel__compose">
        <view v-if="m.replyTo" class="reply-hint">
          <text class="reply-hint__text">回复 @{{ (m.replyTo.author && m.replyTo.author.name) || '匿名' }}</text>
          <text class="reply-hint__x" @click="cancelReply">×</text>
        </view>
        <view class="cpanel__row">
          <input class="cpanel__input" v-model="m.draft"
            :placeholder="m.replyTo
              ? '回复 @' + ((m.replyTo.author && m.replyTo.author.name) || '匿名') + '…'
              : '说点什么…'"
            placeholder-class="ph" confirm-type="send" :adjust-position="true" :cursor-spacing="24"
            @confirm="submitComment" />
          <view class="cpanel__send" :class="{ 'cpanel__send--on': m.draft && m.draft.trim() }"
            hover-class="cpanel__send--press" :hover-stay-time="60" @click="submitComment">
            <text class="cpanel__send-text">发送</text>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { relativeDate } from '../../utils/format.js'
import { getServer } from '../../utils/auth.js'
import { iconUri } from '../../utils/icons.js'
import { avatarBg, initialOf } from '../../utils/avatar.js'

/**
 * 朋友圈文章卡片：作者头 + 标题/正文/配图/标签 + 点赞 + 内联评论。
 *
 * 显示和互动都收在这一个组件里（点赞、评论展开、回复都直接打接口，操作挂在
 * 传进来的 m 对象上）。朋友圈页和好友空间页都用它，样式天然一致。
 * 父页只管：传 m 和 meLogin，接 @open / @open-author 做跳转，接 @deleted 从列表里抹掉。
 */
export default {
  name: 'MomentCard',
  props: {
    m: { type: Object, required: true },
    /** 当前登录者，用于判断这条是不是自己发的（自己才显示三个点） */
    meLogin: { type: String, default: '' },
  },
  computed: {
    commentIcon() { return iconUri('message-square', this.$tone('faint')) },
    commentIconOn() { return iconUri('message-square', this.$ink) },
    replyIcon() { return iconUri('reply', this.$tone('faint')) },
    isMine() { return !!this.m && this.m.authorLogin === this.meLogin },
    tree() { return this.buildTree(this.m.comments || []) },
  },
  methods: {
    avatarBg,
    heartIcon(liked) {
      return liked ? iconUri('heart', this.$tone('like'), { filled: true }) : iconUri('heart', this.$tone('faint'))
    },
    relative(iso) { return relativeDate(iso) },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },

    previewImages(i) {
      const urls = (this.m.images || []).map((u) => this.fullUrl(u))
      if (!urls.length) return
      uni.previewImage({ urls, current: urls[i] || urls[0] })
    },

    showPostMenu() {
      uni.showActionSheet({
        itemList: ['编辑文章', '删除文章'],
        itemColor: '#16232b',
        success: ({ tapIndex }) => {
          if (tapIndex === 0) {
            uni.navigateTo({ url: '/pages/editor/editor?number=' + this.m.number })
          } else if (tapIndex === 1) {
            this.confirmDeletePost()
          }
        },
      })
    },
    confirmDeletePost() {
      uni.showModal({
        title: '删除文章',
        content: '删除后不可恢复，确定删除《' + (this.m.title || '这篇文章') + '》吗？',
        confirmText: '删除', confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            await api.deleteMyPost(this.m.number)
            uni.showToast({ title: '已删除', icon: 'none' })
            this.$emit('deleted', this.m)
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message || '删除失败', icon: 'none' })
          }
        },
      })
    },

    async toggleLike() {
      const m = this.m
      const wasLiked = m.liked
      m.liked = !wasLiked
      m.likeCount = Math.max(0, (m.likeCount || 0) + (wasLiked ? -1 : 1))
      try {
        const res = wasLiked ? await api.social.unlike(m.number) : await api.social.like(m.number)
        if (res && typeof res.likeCount === 'number') {
          m.likeCount = res.likeCount
          m.liked = !!res.liked
        }
      } catch (e) {
        m.liked = wasLiked
        m.likeCount = Math.max(0, (m.likeCount || 0) + (wasLiked ? 1 : -1))
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },

    toggleComments() {
      const m = this.m
      if (m.commentsOpen) { m.commentsOpen = false; return }
      if (m.comments === undefined) {
        this.$set(m, 'comments', [])
        this.$set(m, 'commentsLoading', false)
        this.$set(m, 'commentsLoaded', false)
        this.$set(m, 'draft', '')
        this.$set(m, 'replyTo', null)
        this.$set(m, 'sending', false)
        this.$set(m, 'commentsOpen', false)
      }
      m.commentsOpen = true
      if (!m.commentsLoaded) this.loadComments()
    },
    async loadComments() {
      const m = this.m
      m.commentsLoading = true
      try {
        const list = await api.social.comments(m.number)
        m.comments = list || []
        m.commentsLoaded = true
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally { m.commentsLoading = false }
    },

    /**
     * 平铺评论 → 两层树。parentId 指向另一条回复时爬到顶层祖先，整串挂同一顶层评论下
     * 平铺展示（微信朋友圈样式）。parent 不在列表里（被删/未过审）的当顶层。
     */
    buildTree(list) {
      const byId = {}
      list.forEach(c => { byId[c.id] = Object.assign({}, c, { replies: [] }) })
      const tops = []
      list.forEach(c => {
        const node = byId[c.id]
        let pid = c.parentId
        const parent = pid && byId[pid] ? byId[pid] : null
        if (!parent) { tops.push(node); return }
        let root = parent
        while (root.parentId && byId[root.parentId]) root = byId[root.parentId]
        root.replies.push(node)
      })
      return tops
    },

    startReply(c) { this.m.replyTo = c },
    cancelReply() { this.m.replyTo = null },

    async submitComment() {
      const m = this.m
      const body = (m.draft || '').trim()
      if (!body || m.sending) return
      const target = m.replyTo
      m.sending = true
      try {
        const c = await api.social.addComment(m.number, body, target ? target.id : null)
        m.comments.push(c)
        m.draft = ''
        m.replyTo = null
        m.commentCount = (m.commentCount || 0) + 1
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally { m.sending = false }
    },
  },
}
</script>

<style lang="scss" scoped>
/* 卡片铺满整宽，两边不留空；卡与卡之间靠 8rpx 浅灰缝隙区隔（微信/QQ 信息流风） */
.card {
  background: $surface; border: none; border-radius: 0;
  margin: 0 0 8rpx; overflow: hidden;
  box-shadow: none;
  animation: cardIn .4s ease both;
}
.card__body { padding: 26rpx 32rpx; }
.card--press { background: $surface-press; }
@keyframes cardIn {
  from { opacity: 0; transform: translateY(24rpx); }
  to   { opacity: 1; transform: translateY(0); }
}

.card__head { display: flex; flex-direction: row; align-items: center; }
.card__head-main { flex: 1; min-width: 0; display: flex; flex-direction: row; align-items: center; gap: 16rpx; }
.card__more {
  width: 60rpx; height: 60rpx; border-radius: 50%; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center; margin-left: 8rpx;
}
.card__more--press { background: $surface-2; }
.card__more-dots { font-size: 44rpx; color: $text-faint; line-height: 1; }
.card__avatar { width: 72rpx; height: 72rpx; border-radius: $radius-md; background: $avatar-empty; flex-shrink: 0; }
.card__avatar--empty { display: flex; align-items: center; justify-content: center; }
.card__letter { font-size: 34rpx; font-weight: 700; color: #fff; }
.card__who { flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.card__author { font-size: 27rpx; font-weight: 600; color: $primary; }
.card__time { font-size: 21rpx; color: $text-faint; }

.card__title { display: block; font-size: 38rpx; font-weight: 700; color: $ink; line-height: 1.45; margin-top: 18rpx; }
/* 摘要保留了正文的换行（后端 SocialService#excerpt），这里按它断行；
   行数上限仍由 line-clamp 管，长的照样截住 */
.card__excerpt { display: block; font-size: 28rpx; color: $text-dim; line-height: 1.6; margin-top: 12rpx;
  white-space: pre-line;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.card__imgs { display: flex; flex-direction: row; flex-wrap: wrap; margin-top: 16rpx; }
.card__img {
  width: 32%; height: 210rpx; margin: 0 2% 2% 0;
  border-radius: $radius-sm; background: $surface-2;
}
.card__img:nth-child(3n) { margin-right: 0; }
.card__imgs--one .card__img { width: 62%; height: 340rpx; margin-right: 0; }

.card__tags { display: flex; flex-direction: row; flex-wrap: wrap; gap: 10rpx; margin-top: 16rpx; }
.tag { font-size: 21rpx; padding: 5rpx 16rpx; border-radius: $radius-pill; }
.tag--menu { background: rgba(var(--c-primary-rgb, 26, 26, 26), .1); color: $primary; font-weight: 500; }
.tag--label { background: $surface-2; color: $text-dim; }

/* 互动条 */
.actions {
  display: flex; flex-direction: row; align-items: center; justify-content: flex-end;
  padding: 14rpx 20rpx; border-top: 1rpx solid $surface-2;
}
.actions__btn {
  display: flex; flex-direction: row; align-items: center; gap: 10rpx;
  padding: 10rpx 22rpx; border-radius: $radius-pill;
}
.actions__btn--press { background: $surface-2; }
.actions__btn--on { background: rgba(var(--c-primary-rgb, 26, 26, 26), .10); }
.actions__label--on { color: $primary; font-weight: 600; }
.actions__ic { width: 38rpx; height: 38rpx; flex-shrink: 0; }
.actions__ic--liked { animation: heartPop .35s ease; }
@keyframes heartPop {
  0%   { transform: scale(.55); }
  55%  { transform: scale(1.28); }
  100% { transform: scale(1); }
}
.actions__label { font-size: 26rpx; color: $text-dim; }
.actions__label--liked { color: $like; font-weight: 600; }
.actions__sep { width: 1rpx; height: 32rpx; background: $surface-2; margin: 0 6rpx; }

/* ── 评论区（内联展开在卡片内）─────────────────────────── */
.cpanel { background: $surface-press; border-top: 1rpx solid $surface-2;
  animation: cpanelIn .22s ease both; }
@keyframes cpanelIn {
  from { opacity: 0; transform: translateY(-8rpx); }
  to   { opacity: 1; transform: translateY(0); }
}
.cpanel__tip { padding: 30rpx 28rpx; text-align: center; }
.cpanel__tip-text { font-size: 23rpx; color: $text-faint; }

.cmts { padding: 10rpx 28rpx 4rpx; }
.cmt { display: flex; flex-direction: row; gap: 16rpx; padding: 16rpx 0; align-items: flex-start; }
.cmt__avatar { width: 64rpx; height: 64rpx; border-radius: $radius-sm; background: $avatar-empty; flex-shrink: 0; }
.cmt__avatar--empty {
  display: flex; align-items: center; justify-content: center;
}
.cmt__letter { font-size: 28rpx; font-weight: 700; color: #fff; }
.cmt__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.cmt__top { display: flex; flex-direction: row; align-items: center; gap: 12rpx; }
.cmt__name { font-size: 25rpx; font-weight: 600; color: $primary; }
.cmt__time { font-size: 20rpx; color: $text-faint; }
.cmt__body { font-size: 26rpx; color: $ink; line-height: 1.5; word-break: break-word; }
.cmt__act {
  align-self: flex-start;
  display: flex; flex-direction: row; align-items: center; gap: 6rpx;
  padding: 4rpx 12rpx 4rpx 0; margin-top: 4rpx;
}
.cmt__act--press { opacity: .55; }
.cmt__act-ic { width: 24rpx; height: 24rpx; }
.cmt__act-text { font-size: 22rpx; color: $text-faint; }

.replies {
  margin-top: 12rpx; padding: 14rpx 20rpx;
  background: $surface-2; border-radius: $radius-sm;
  display: flex; flex-direction: column; gap: 14rpx;
}
.reply { display: flex; flex-direction: column; gap: 4rpx; }
.reply--press { opacity: .6; }
.reply__row { display: flex; flex-direction: row; flex-wrap: wrap; align-items: baseline; gap: 8rpx; }
.reply__name { font-size: 23rpx; font-weight: 600; color: $primary; }
.reply__to { font-size: 22rpx; color: $text-dim; }
.reply__body { font-size: 24rpx; color: $ink; line-height: 1.5; word-break: break-word; }
.reply__time { font-size: 19rpx; color: $text-mute; }

.cpanel__compose {
  display: flex; flex-direction: column; gap: 10rpx;
  padding: 16rpx 24rpx 18rpx; border-top: 1rpx solid $surface-2;
}
.cpanel__row { display: flex; flex-direction: row; align-items: center; gap: 12rpx; }
.reply-hint {
  display: flex; flex-direction: row; align-items: center; justify-content: space-between;
  background: rgba(var(--c-primary-rgb, 26, 26, 26), .08); border-radius: $radius-xs;
  padding: 8rpx 16rpx;
}
.reply-hint__text { font-size: 22rpx; color: $primary; }
.reply-hint__x {
  padding: 0 10rpx; font-size: 32rpx; color: #4a8f97; line-height: 1;
}
.cpanel__input {
  flex: 1; height: 68rpx; padding: 0 24rpx; border-radius: 34rpx;
  background: $surface; font-size: 26rpx; color: $ink;
  border: 1rpx solid $border;
}
.cpanel__send {
  padding: 0 28rpx; height: 68rpx; border-radius: 34rpx; background: $surface-2;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
  transition: background $dur-base, transform $dur-fast $ease-out;
}
.cpanel__send--on { background: $grad-brand; box-shadow: $shadow-key; }
.cpanel__send--press { transform: scale(.94); }
/* 没输入内容时按钮是浅底，白字会糊掉——弱化成静默字色，够用才亮起来 */
.cpanel__send-text { font-size: 25rpx; color: $text-mute; font-weight: 600; }
.cpanel__send--on .cpanel__send-text { color: $on-primary; }
.ph { color: $text-faint; }
</style>
