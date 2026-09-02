<template>
  <view class="page">

    <scroll-view class="list" scroll-y :lower-threshold="120"
      refresher-enabled :refresher-triggered="refreshing"
      @refresherrefresh="onRefresh" @scrolltolower="loadMore">
      <view class="list__inner">

        <!-- ── 背景墙（微信朋友圈风） ─────────────────────── -->
        <view class="cover">
          <image v-if="me.coverUrl" class="cover__img" :src="fullUrl(me.coverUrl)" mode="aspectFill" />
          <view v-else class="cover__img cover__img--gradient"></view>

          <!-- 点背景墙任意位置即可更换：透明点击层，铺满整个封面 -->
          <view class="cover__mask" hover-class="cover__mask--press" :hover-stay-time="60"
            @click="changeCover"></view>

          <!-- 自己的名字 + 头像叠在下方（在点击层之上：点头像进自己的资料页） -->
          <view class="cover__me">
            <view class="cover__me-info">
              <text class="cover__me-name">{{ me.name || me.login }}</text>
              <text v-if="me.bio" class="cover__me-bio">{{ me.bio }}</text>
            </view>
            <image v-if="me.avatarUrl" class="cover__me-avatar" hover-class="cover__me-avatar--press"
              :hover-stay-time="60" :src="fullUrl(me.avatarUrl)" mode="aspectFill" @click="openMe" />
            <view v-else class="cover__me-avatar cover__me-avatar--empty" hover-class="cover__me-avatar--press"
              :hover-stay-time="60" @click="openMe">
              <text class="cover__me-letter">{{ initial(me.name || me.login) }}</text>
            </view>
          </view>

          <!-- 右上角：写文章按钮（放在最后，保证盖在点击层之上） -->
          <view class="cover__write" :style="{ top: (statusBarHeight + 20) + 'px' }"
            hover-class="cover__write--press" :hover-stay-time="60" @click="createPost">
            <text class="cover__write-icon">＋</text>
            <text class="cover__write-text">写文章</text>
          </view>
        </view>

        <!-- ── 骨架 / 空态 / 错态 ─────────────────────────── -->
        <template v-if="loading && !moments.length">
          <view v-for="i in 4" :key="'sk'+i" class="card">
            <view class="card__head"><view class="sk sk--avatar"></view><view class="sk sk--name"></view></view>
            <view class="sk sk--title"></view>
            <view class="sk sk--line"></view>
          </view>
        </template>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load"><text class="state__btn-text">重试</text></view>
        </view>

        <view v-else-if="!moments.length" class="state">
          <image class="state__icon-img" :src="ic('moments')" mode="widthFix" />
          <text class="state__text">还没有动态。发布文章、或加些好友，你和他们的文章都会出现在这里</text>
        </view>

        <!-- ── 文章列表 ──────────────────────────────────── -->
        <template v-else>
          <view v-for="m in moments" :key="m.authorLogin + '-' + m.number" class="card">
            <view class="card__body" hover-class="card--press" :hover-stay-time="60" @click="openPost(m)">
              <view class="card__head" @click.stop="openAuthor(m)">
                <image v-if="m.authorAvatar" class="card__avatar" :src="fullUrl(m.authorAvatar)" mode="aspectFill" />
                <view v-else class="card__avatar card__avatar--empty"><text class="card__letter">{{ initial(m.authorName) }}</text></view>
                <view class="card__who">
                  <text class="card__author">{{ m.authorName }}</text>
                  <text class="card__time">{{ relative(m.createdAt) }}</text>
                </view>
              </view>
              <text class="card__title">{{ m.title }}</text>
              <text v-if="m.excerpt" class="card__excerpt">{{ m.excerpt }}</text>

              <view v-if="(m.menuTitles && m.menuTitles.length) || (m.labels && m.labels.length)" class="card__tags">
                <text v-for="mt in m.menuTitles" :key="'mn'+mt" class="tag tag--menu">{{ mt }}</text>
                <text v-for="lb in m.labels" :key="'lb'+lb" class="tag tag--label"># {{ lb }}</text>
              </view>
            </view>

            <!-- 互动条：点赞 + 评论 -->
            <view class="actions">
              <view class="actions__btn" hover-class="actions__btn--press" :hover-stay-time="60"
                @click.stop="toggleLike(m)">
                <image class="actions__ic" :class="{ 'actions__ic--liked': m.liked }"
                  :src="heartIcon(m.liked)" mode="widthFix" />
                <text class="actions__label" :class="{ 'actions__label--liked': m.liked }">
                  {{ m.likeCount > 0 ? m.likeCount : '赞' }}
                </text>
              </view>
              <view class="actions__sep"></view>
              <view class="actions__btn" hover-class="actions__btn--press" :hover-stay-time="60"
                @click.stop="openComments(m)">
                <image class="actions__ic" :src="commentIcon" mode="widthFix" />
                <text class="actions__label">{{ m.commentCount > 0 ? m.commentCount : '评论' }}</text>
              </view>
            </view>
          </view>

          <view class="footer"><text class="footer__text">{{ hasMore ? (loadingMore ? '加载中…' : '') : '— 没有更多了 —' }}</text></view>
        </template>

        <view class="tabbar-space"></view>
      </view>
    </scroll-view>

    <!-- ── 评论抽屉 ──────────────────────────────────────── -->
    <view v-if="commentPanel.show" class="drawer-mask" @click="closeComments"></view>
    <view v-if="commentPanel.show" class="drawer">
      <view class="drawer__header">
        <text class="drawer__title">
          评论<text v-if="commentPanel.list.length" class="drawer__count"> · {{ commentPanel.list.length }}</text>
        </text>
        <view class="drawer__close" hover-class="drawer__close--press" :hover-stay-time="60" @click="closeComments">
          <text class="drawer__close-x">×</text>
        </view>
      </view>
      <scroll-view class="drawer__body" scroll-y>
        <view v-if="commentPanel.loading" class="tip"><text class="tip__text">加载中…</text></view>
        <view v-else-if="!commentTree.length" class="tip"><text class="tip__text">还没有评论，第一个来评论吧</text></view>
        <view v-else class="cmts">
          <view v-for="c in commentTree" :key="c.id" class="cmt">
            <image v-if="c.author && c.author.avatarUrl" class="cmt__avatar"
              :src="fullUrl(c.author.avatarUrl)" mode="aspectFill" />
            <view v-else class="cmt__avatar cmt__avatar--empty">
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
      </scroll-view>
      <view class="drawer__composer" :style="{ paddingBottom: 'calc(16rpx + env(safe-area-inset-bottom))' }">
        <!-- 回复提示条：告诉用户下面这条评论会回给谁，可关掉 -->
        <view v-if="commentPanel.replyTo" class="reply-hint">
          <text class="reply-hint__text">回复 @{{ commentPanel.replyTo.author && commentPanel.replyTo.author.name || '匿名' }}</text>
          <text class="reply-hint__x" @click="cancelReply">×</text>
        </view>
        <view class="drawer__row">
          <input class="drawer__input" v-model="commentPanel.draft"
            :placeholder="commentPanel.replyTo
              ? '回复 @' + ((commentPanel.replyTo.author && commentPanel.replyTo.author.name) || '匿名') + '…'
              : '说点什么…'"
            placeholder-class="ph" confirm-type="send" :adjust-position="true" @confirm="submitComment" />
          <view class="drawer__send" :class="{ 'drawer__send--on': commentPanel.draft.trim() }"
            hover-class="drawer__send--press" :hover-stay-time="60" @click="submitComment">
            <text class="drawer__send-text">发送</text>
          </view>
        </view>
      </view>
    </view>

    <tab-bar active="moments" />
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { relativeDate } from '../../utils/format.js'
import { getServer, getLogin } from '../../utils/auth.js'
import { startNotify } from '../../utils/notify.js'
import { iconUri } from '../../utils/icons.js'

const PER_PAGE = 20

export default {
  data() {
    return {
      me: { login: '', name: '', avatarUrl: '', coverUrl: '', bio: '' },
      moments: [], page: 1, hasMore: true,
      loading: false, loadingMore: false, refreshing: false, error: '', statusBarHeight: 20,
      uploadingCover: false,
      commentPanel: { show: false, moment: null, list: [], loading: false, draft: '', sending: false, replyTo: null },
    }
  },
  computed: {
    commentIcon() { return iconUri('message-square', '#869aa1') },
    replyIcon() { return iconUri('reply', '#869aa1') },
    /** 评论 → 两层树：顶层评论 + 挂在其下的回复。回复的回复也回到顶层下平铺 */
    commentTree() { return this.buildTree(this.commentPanel.list) },
  },
  onLoad() { this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20 },
  onShow() {
    startNotify()
    this.fetchMe()
    this.load()
  },
  methods: {
    ic(name, color) { return iconUri(name, color || '#b9c6c8') },
    /** 未点赞：灰色空心；已点赞：红色实心。用同一份 <path>，靠 filled+color 切换 */
    heartIcon(liked) {
      return liked
        ? iconUri('heart', '#ef4444', { filled: true })
        : iconUri('heart', '#869aa1')
    },
    relative(iso) { return relativeDate(iso) },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },

    // ── 自己的资料（背景墙 + 头像）──────────────────────
    async fetchMe() {
      try {
        const p = await api.getMyProfile()
        this.me = {
          login: p.login || getLogin(),
          name: p.name || p.login || '',
          avatarUrl: p.avatarUrl || '',
          coverUrl: p.coverUrl || '',
          bio: p.bio || '',
        }
      } catch (e) {
        this.me.login = getLogin()
      }
    },
    changeCover() {
      if (this.uploadingCover) return
      uni.chooseImage({
        count: 1, sizeType: ['compressed'],
        success: async ({ tempFilePaths }) => {
          this.uploadingCover = true
          uni.showLoading({ title: '上传中…', mask: true })
          let done = ''
          let fail = ''
          try {
            const data = await api.uploadImageMe(tempFilePaths[0])
            await api.updateMyProfile({ coverUrl: data.url })
            this.me.coverUrl = data.url
            done = '背景墙已更新'
          } catch (e) {
            if (e.message !== '登录已失效') fail = e.message
          } finally {
            this.uploadingCover = false
            uni.hideLoading()
            // 先 hideLoading 再 toast，避免 toast 被 loading 吞掉
            if (done) uni.showToast({ title: done, icon: 'none' })
            else if (fail) uni.showToast({ title: fail, icon: 'none', duration: 2500 })
          }
        },
      })
    },

    // ── 朋友圈列表 ─────────────────────────────────────
    async load(append = false) {
      if (append) this.loadingMore = true
      else { this.loading = true; this.error = '' }
      try {
        const next = append ? this.page + 1 : 1
        const items = await api.social.moments(next) || []
        this.page = next
        this.moments = append ? [...this.moments, ...items] : items
        this.hasMore = items.length >= PER_PAGE
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = this.loadingMore = this.refreshing = false
      }
    },
    onRefresh() { this.refreshing = true; this.fetchMe(); this.load(false) },
    loadMore() { if (this.hasMore && !this.loading && !this.loadingMore) this.load(true) },

    openPost(m) {
      const menus = (m.menuTitles || []).join(',')
      uni.navigateTo({ url: '/pages/article/article?number=' + m.number + '&menus=' + encodeURIComponent(menus) })
    },
    openAuthor(m) { uni.navigateTo({ url: '/pages/user-profile/user-profile?login=' + encodeURIComponent(m.authorLogin) }) },
    openMe() { uni.navigateTo({ url: '/pages/user-profile/user-profile?login=' + encodeURIComponent(this.me.login) }) },
    createPost() { uni.navigateTo({ url: '/pages/editor/editor' }) },

    // ── 点赞（乐观更新，接口失败回滚）────────────────────
    async toggleLike(m) {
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

    // ── 评论抽屉 ──────────────────────────────────────
    async openComments(m) {
      this.commentPanel = { show: true, moment: m, list: [], loading: true,
        draft: '', sending: false, replyTo: null }
      try {
        const list = await api.social.comments(m.number)
        this.commentPanel.list = list || []
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally { this.commentPanel.loading = false }
    },
    closeComments() { this.commentPanel.show = false },

    /**
     * 平铺评论 → 两层树。
     * 后端每条回复只记「直接被回复的那条」（parentId）；这里的 parentId 若指向
     * 另一条回复，就顺着往上爬到顶层祖先，把整串都挂到同一个顶层评论下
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
        // 爬到顶层祖先（被回复的那条本身是回复时）
        let root = parent
        while (root.parentId && byId[root.parentId]) root = byId[root.parentId]
        root.replies.push(node)
      })
      return tops
    },

    /** 点回复：记住目标（提交时带 parentId），不动用户已输入的草稿 */
    startReply(c) {
      this.commentPanel.replyTo = c
    },
    cancelReply() {
      this.commentPanel.replyTo = null
    },

    async submitComment() {
      const body = this.commentPanel.draft.trim()
      if (!body || this.commentPanel.sending) return
      const m = this.commentPanel.moment
      const target = this.commentPanel.replyTo

      this.commentPanel.sending = true
      try {
        const c = await api.social.addComment(m.number, body, target ? target.id : null)
        this.commentPanel.list.push(c)
        this.commentPanel.draft = ''
        this.commentPanel.replyTo = null
        // 同步卡片上的评论数
        m.commentCount = (m.commentCount || 0) + 1
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally { this.commentPanel.sending = false }
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: #eef2f3; }

.list { flex: 1; height: 0; }
.list__inner { padding: 0; }

/* ── 背景墙 ────────────────────────────────────────────── */
.cover {
  position: relative;
  width: 100%; height: 500rpx;
  overflow: visible;
  margin-bottom: 80rpx; /* 给下方叠出来的头像留位置 */
}
.cover__img {
  position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  /* 高度写死成和 .cover 一样的 500rpx：app-plus 里 <image> 只给百分比高度
     常常塌成 0 高、图片不显示（头像是固定 px 所以没事），这里给个确定值兜住 */
  width: 100%; height: 500rpx;
}
.cover__img--gradient {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 50%, #f093fb 100%);
}
/* 背景墙点击层：透明铺满整面，点哪儿都能换背景 */
.cover__mask {
  position: absolute; top: 0; left: 0; right: 0; bottom: 0;
}
.cover__mask--press { background: rgba(0,0,0,.15); }

/* 右上角：写文章按钮 */
.cover__write {
  position: absolute; right: 24rpx;
  display: flex; flex-direction: row; align-items: center; gap: 8rpx;
  padding: 12rpx 24rpx; border-radius: 999rpx;
  background: rgba(0,0,0,.35);
  backdrop-filter: blur(20rpx);
  border: 1rpx solid rgba(255,255,255,.2);
}
.cover__write--press { opacity: .75; }
.cover__write-icon { font-size: 30rpx; color: #fff; line-height: 1; font-weight: 300; }
.cover__write-text { font-size: 24rpx; color: #fff; font-weight: 500; }

/* 名字 + 头像（叠在背景墙底部） */
.cover__me {
  position: absolute; left: 32rpx; right: 32rpx; bottom: -60rpx;
  display: flex; flex-direction: row; align-items: flex-end; gap: 20rpx;
}
.cover__me-info {
  flex: 1; min-width: 0;
  padding-bottom: 80rpx; /* 名字与背景墙底部对齐（在头像上方少许） */
  display: flex; flex-direction: column; align-items: flex-end; gap: 6rpx;
  pointer-events: none; /* 点名字不算点头像，穿透到下层「换背景」点击层 */
}
.cover__me-name {
  font-size: 32rpx; font-weight: 700; color: #fff;
  text-shadow: 0 2rpx 8rpx rgba(0,0,0,.4);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%;
}
.cover__me-bio {
  font-size: 22rpx; color: rgba(255,255,255,.85);
  text-shadow: 0 1rpx 4rpx rgba(0,0,0,.4);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%;
}
.cover__me-avatar {
  width: 140rpx; height: 140rpx; border-radius: 24rpx;
  background: #e7edee; flex-shrink: 0;
  border: 4rpx solid #fff;
  box-shadow: 0 4rpx 20rpx rgba(0,0,0,.15);
}
.cover__me-avatar--empty {
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #12808c 0%, #0c626c 100%);
}
.cover__me-avatar--press { opacity: .8; }
.cover__me-letter { font-size: 56rpx; font-weight: 700; color: #fff; }

/* ── 卡片 ──────────────────────────────────────────────── */
.card {
  background: #fff; border: 1rpx solid #e2e9ea; border-radius: 24rpx;
  margin: 18rpx 24rpx; overflow: hidden;
  box-shadow: 0 4rpx 18rpx rgba(15, 23, 42, .05);
  animation: cardIn .4s ease both;
}
.card__body { padding: 26rpx 28rpx; }
.card--press { background: #f2f6f6; }
@keyframes cardIn {
  from { opacity: 0; transform: translateY(24rpx); }
  to   { opacity: 1; transform: translateY(0); }
}

.card__head { display: flex; flex-direction: row; align-items: center; gap: 16rpx; }
.card__avatar { width: 72rpx; height: 72rpx; border-radius: 16rpx; background: #e7edee; flex-shrink: 0; }
.card__avatar--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #12808c 0%, #0c626c 100%); }
.card__letter { font-size: 34rpx; font-weight: 700; color: #fff; }
.card__who { flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.card__author { font-size: 27rpx; font-weight: 600; color: #12808c; }
.card__time { font-size: 21rpx; color: #869aa1; }

.card__title { display: block; font-size: 38rpx; font-weight: 700; color: #16232b; line-height: 1.45; margin-top: 18rpx; }
.card__excerpt { display: block; font-size: 28rpx; color: #566a71; line-height: 1.6; margin-top: 12rpx;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.card__tags { display: flex; flex-direction: row; flex-wrap: wrap; gap: 10rpx; margin-top: 16rpx; }
.tag { font-size: 21rpx; padding: 5rpx 16rpx; border-radius: 99rpx; }
.tag--menu { background: rgba(18, 128, 140, .1); color: #12808c; font-weight: 500; }
.tag--label { background: #e9eff0; color: #566a71; }

/* 互动条 */
.actions {
  display: flex; flex-direction: row; align-items: center; justify-content: flex-end;
  padding: 14rpx 20rpx; border-top: 1rpx solid #e9eff0;
}
.actions__btn {
  display: flex; flex-direction: row; align-items: center; gap: 10rpx;
  padding: 10rpx 22rpx; border-radius: 99rpx;
}
.actions__btn--press { background: #e9eff0; }
.actions__ic { width: 38rpx; height: 38rpx; flex-shrink: 0; }
/* 点赞瞬间心跳一下：class 挂上时 animation 播一次 */
.actions__ic--liked { animation: heartPop .35s ease; }
@keyframes heartPop {
  0%   { transform: scale(.55); }
  55%  { transform: scale(1.28); }
  100% { transform: scale(1); }
}
.actions__label { font-size: 26rpx; color: #566a71; }
.actions__label--liked { color: #ef4444; font-weight: 600; }
.actions__sep { width: 1rpx; height: 32rpx; background: #e9eff0; margin: 0 6rpx; }

.footer { padding: 24rpx 0 8rpx; text-align: center; }
.footer__text { font-size: 23rpx; color: #869aa1; }

.state { padding: 100rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: #869aa1; text-align: center; line-height: 1.6; }
.state__btn { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: 99rpx; background: #fff; border: 1rpx solid #e2e9ea; }
.state__btn--press { background: #e9eff0; }
.state__btn-text { font-size: 26rpx; color: #12808c; }

.sk { position: relative; overflow: hidden; background: #e7edee; border-radius: 8rpx; }
.sk::after { content: ""; position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  transform: translateX(-100%);
  background: linear-gradient(90deg, rgba(255,255,255,0) 0, rgba(255,255,255,.55) 50%, rgba(255,255,255,0) 100%);
  animation: skShimmer 1.4s ease-in-out infinite; }
@keyframes skShimmer { to { transform: translateX(100%); } }
.sk--avatar { width: 72rpx; height: 72rpx; border-radius: 16rpx; }
.sk--name { width: 30%; height: 26rpx; align-self: center; }
.sk--title { width: 70%; height: 30rpx; margin: 20rpx 0 14rpx; }
.sk--line { width: 100%; height: 22rpx; }

.tabbar-space { height: calc(120rpx + env(safe-area-inset-bottom)); }

/* ── 评论抽屉 ──────────────────────────────────────────── */
.drawer-mask {
  position: fixed; top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0,0,0,.4); z-index: 200;
}
.drawer {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 201;
  max-height: 70vh; background: #fff;
  border-top-left-radius: 24rpx; border-top-right-radius: 24rpx;
  display: flex; flex-direction: column;
  animation: drawerIn .25s ease both;
}
@keyframes drawerIn {
  from { transform: translateY(100%); }
  to   { transform: translateY(0); }
}
.drawer__header {
  display: flex; flex-direction: row; align-items: center;
  padding: 24rpx 28rpx; border-bottom: 1rpx solid #e9eff0;
}
.drawer__title { flex: 1; font-size: 30rpx; font-weight: 600; color: #16232b; }
.drawer__count { font-size: 24rpx; color: #869aa1; font-weight: 500; }
.drawer__close {
  width: 60rpx; height: 60rpx; border-radius: 30rpx;
  display: flex; align-items: center; justify-content: center;
}
.drawer__close--press { background: #e9eff0; }
.drawer__close-x { font-size: 40rpx; color: #869aa1; line-height: 1; margin-top: -6rpx; }

.drawer__body { flex: 1; max-height: 44vh; }

.cmts { padding: 20rpx 28rpx; }
.cmt { display: flex; flex-direction: row; gap: 16rpx; padding: 16rpx 0; align-items: flex-start; }
.cmt__avatar { width: 64rpx; height: 64rpx; border-radius: 12rpx; background: #e7edee; flex-shrink: 0; }
.cmt__avatar--empty {
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #12808c 0%, #0c626c 100%);
}
.cmt__letter { font-size: 28rpx; font-weight: 700; color: #fff; }
.cmt__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.cmt__top { display: flex; flex-direction: row; align-items: center; gap: 12rpx; }
.cmt__name { font-size: 25rpx; font-weight: 600; color: #12808c; }
.cmt__time { font-size: 20rpx; color: #869aa1; }
.cmt__body { font-size: 26rpx; color: #16232b; line-height: 1.5; word-break: break-word; }
/* 每条评论下方的「回复」小按钮 */
.cmt__act {
  align-self: flex-start;
  display: flex; flex-direction: row; align-items: center; gap: 6rpx;
  padding: 4rpx 12rpx 4rpx 0; margin-top: 4rpx;
}
.cmt__act--press { opacity: .55; }
.cmt__act-ic { width: 24rpx; height: 24rpx; }
.cmt__act-text { font-size: 22rpx; color: #869aa1; }

/* 回复区：顶层评论下的浅灰块，一层平铺（微信朋友圈样式） */
.replies {
  margin-top: 12rpx; padding: 14rpx 20rpx;
  background: #f0f4f4; border-radius: 12rpx;
  display: flex; flex-direction: column; gap: 14rpx;
}
.reply { display: flex; flex-direction: column; gap: 4rpx; }
.reply--press { opacity: .6; }
.reply__row { display: flex; flex-direction: row; flex-wrap: wrap; align-items: baseline; gap: 8rpx; }
.reply__name { font-size: 23rpx; font-weight: 600; color: #12808c; }
.reply__to { font-size: 22rpx; color: #566a71; }
.reply__body { font-size: 24rpx; color: #16232b; line-height: 1.5; word-break: break-word; }
.reply__time { font-size: 19rpx; color: #b2bfc1; }

.drawer__composer {
  display: flex; flex-direction: column; gap: 10rpx;
  padding: 14rpx 24rpx 16rpx; border-top: 1rpx solid #e9eff0; background: #f9fafc;
}
.drawer__row { display: flex; flex-direction: row; align-items: center; gap: 12rpx; }
/* 回复提示条：告诉用户下面这条评论会回给谁 */
.reply-hint {
  display: flex; flex-direction: row; align-items: center; justify-content: space-between;
  background: rgba(18, 128, 140, .08); border-radius: 10rpx;
  padding: 8rpx 16rpx;
}
.reply-hint__text { font-size: 22rpx; color: #12808c; }
.reply-hint__x {
  padding: 0 10rpx; font-size: 32rpx; color: #4a8f97; line-height: 1;
}
.drawer__input {
  flex: 1; height: 72rpx; padding: 0 24rpx; border-radius: 36rpx;
  background: #fff; font-size: 27rpx; color: #16232b;
  border: 1rpx solid #e2e9ea;
}
.drawer__send {
  padding: 0 30rpx; height: 72rpx; border-radius: 36rpx; background: #d6d6d6;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.drawer__send--on { background: linear-gradient(135deg, #1a95a1 0%, #0f7a86 100%);
  box-shadow: 0 6rpx 16rpx rgba(15, 122, 134, .30); }
.drawer__send--press { opacity: .85; }
.drawer__send-text { font-size: 26rpx; color: #fff; font-weight: 600; }
.ph { color: #869aa1; }

.tip { padding: 60rpx 0; text-align: center; }
.tip__text { font-size: 25rpx; color: #869aa1; }
</style>
