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

          <!-- QQ 风头像栏：浮在封面顶部，透明底白字；点头像开「我的」抽屉，右侧写文章 -->
          <app-header floating @avatar="drawerOpen = true">
            <template #actions>
              <view class="write-btn" hover-class="write-btn--press" :hover-stay-time="60" @click="createPost">
                <text class="write-btn__icon">＋</text>
                <text class="write-btn__text">写文章</text>
              </view>
            </template>
          </app-header>

          <!-- 点背景墙任意位置即可更换：透明点击层，铺满整个封面 -->
          <view class="cover__mask" hover-class="cover__mask--press" :hover-stay-time="60"
            @click="changeCover"></view>

          <!-- 自己的名字 + 头像叠在下方（在点击层之上：点头像进自己的资料页） -->
          <view class="cover__me">
            <view class="cover__me-info">
              <text class="cover__me-name">{{ me.name || me.login }}</text>
            </view>
            <image v-if="me.avatarUrl" class="cover__me-avatar" hover-class="cover__me-avatar--press"
              :hover-stay-time="60" :src="fullUrl(me.avatarUrl)" mode="aspectFill" @click="openMe" />
            <view v-else class="cover__me-avatar cover__me-avatar--empty" hover-class="cover__me-avatar--press"
              :hover-stay-time="60" @click="openMe">
              <text class="cover__me-letter">{{ initial(me.name || me.login) }}</text>
            </view>
          </view>

        </view>

        <!-- 个性签名：移到头像下面（微信式）。已在背景墙之下的纸底上，用深灰字 -->
        <view v-if="me.bio" class="cover__sign"><text class="cover__sign-text">{{ me.bio }}</text></view>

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
              <view class="card__head">
                <view class="card__head-main" @click.stop="openAuthor(m)">
                  <image v-if="m.authorAvatar" class="card__avatar" :src="fullUrl(m.authorAvatar)" mode="aspectFill" />
                  <view v-else class="card__avatar card__avatar--empty"><text class="card__letter">{{ initial(m.authorName) }}</text></view>
                  <view class="card__who">
                    <text class="card__author">{{ m.authorName }}</text>
                    <text class="card__time">{{ relative(m.createdAt) }}</text>
                  </view>
                </view>
                <!-- 自己的文章：右上角三个点，编辑 / 删除 -->
                <view v-if="isMine(m)" class="card__more" hover-class="card__more--press" :hover-stay-time="60"
                  @click.stop="showPostMenu(m)">
                  <text class="card__more-dots">⋯</text>
                </view>
              </view>
              <text class="card__title">{{ m.title }}</text>
              <text v-if="m.excerpt" class="card__excerpt">{{ m.excerpt }}</text>

              <!-- 正文里的配图：直接铺一排缩略图，点图预览，不必点进文章 -->
              <view v-if="m.images && m.images.length" class="card__imgs"
                :class="{ 'card__imgs--one': m.images.length === 1 }">
                <image v-for="(img, i) in m.images" :key="i" class="card__img"
                  :src="fullUrl(img)" mode="aspectFill" @click.stop="previewImages(m, i)" />
              </view>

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
              <view class="actions__btn" :class="{ 'actions__btn--on': m.commentsOpen }"
                hover-class="actions__btn--press" :hover-stay-time="60"
                @click.stop="toggleComments(m)">
                <image class="actions__ic" :src="m.commentsOpen ? commentIconOn : commentIcon" mode="widthFix" />
                <text class="actions__label" :class="{ 'actions__label--on': m.commentsOpen }">
                  {{ m.commentCount > 0 ? m.commentCount : '评论' }}
                </text>
              </view>
            </view>

            <!-- 评论区：内联展开在卡片内（替代原来的底部抽屉）。再点一次收起 -->
            <view v-if="m.commentsOpen" class="cpanel">
              <view v-if="m.commentsLoading && !(m.comments && m.comments.length)" class="cpanel__tip">
                <text class="cpanel__tip-text">加载中…</text>
              </view>
              <view v-else-if="!tree(m).length" class="cpanel__tip">
                <text class="cpanel__tip-text">还没有评论，来说两句吧</text>
              </view>
              <view v-else class="cmts">
                <view v-for="c in tree(m)" :key="c.id" class="cmt">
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
                      @click="startReply(m, c)">
                      <image class="cmt__act-ic" :src="replyIcon" mode="widthFix" />
                      <text class="cmt__act-text">回复</text>
                    </view>

                    <!-- 回复区：挂在顶层评论下平铺一层（微信朋友圈做法） -->
                    <view v-if="c.replies.length" class="replies">
                      <view v-for="r in c.replies" :key="r.id" class="reply"
                        hover-class="reply--press" :hover-stay-time="60" @click="startReply(m, r)">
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
                  <text class="reply-hint__x" @click="cancelReply(m)">×</text>
                </view>
                <view class="cpanel__row">
                  <input class="cpanel__input" v-model="m.draft"
                    :placeholder="m.replyTo
                      ? '回复 @' + ((m.replyTo.author && m.replyTo.author.name) || '匿名') + '…'
                      : '说点什么…'"
                    placeholder-class="ph" confirm-type="send" :adjust-position="true" :cursor-spacing="24"
                    @confirm="submitComment(m)" />
                  <view class="cpanel__send" :class="{ 'cpanel__send--on': m.draft && m.draft.trim() }"
                    hover-class="cpanel__send--press" :hover-stay-time="60" @click="submitComment(m)">
                    <text class="cpanel__send-text">发送</text>
                  </view>
                </view>
              </view>
            </view>
          </view>

          <view class="footer"><text class="footer__text">{{ hasMore ? (loadingMore ? '加载中…' : '') : '— 没有更多了 —' }}</text></view>
        </template>

        <view class="tabbar-space"></view>
      </view>
    </scroll-view>

    <tab-bar active="moments" />

    <!-- 「我的」左侧抽屉 -->
    <me-drawer :open="drawerOpen" @close="drawerOpen = false" />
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
      drawerOpen: false,
      moments: [], page: 1, hasMore: true,
      loading: false, loadingMore: false, refreshing: false, error: '', statusBarHeight: 20,
      uploadingCover: false,
    }
  },
  computed: {
    commentIcon() { return iconUri('message-square', '#869aa1') },
    commentIconOn() { return iconUri('message-square', '#4d5edb') },
    replyIcon() { return iconUri('reply', '#869aa1') },
  },
  onLoad() { this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20 },
  onShow() {
    startNotify()
    // 先同步拿到登录名，isMine 立刻可判（三个点不用等资料接口回来）
    if (!this.me.login) this.me.login = getLogin()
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

    /** 点缩略图：全屏预览这条动态的所有配图，从点的那张开始 */
    previewImages(m, i) {
      const urls = (m.images || []).map((u) => this.fullUrl(u))
      if (!urls.length) return
      uni.previewImage({ urls, current: urls[i] || urls[0] })
    },

    /** 这条动态是不是自己发的（自己才显示三个点） */
    isMine(m) { return !!m && m.authorLogin === this.me.login },

    /** 三个点：弹出「编辑 / 删除」 */
    showPostMenu(m) {
      uni.showActionSheet({
        itemList: ['编辑文章', '删除文章'],
        itemColor: '#16232b',
        success: ({ tapIndex }) => {
          if (tapIndex === 0) {
            uni.navigateTo({ url: '/pages/editor/editor?number=' + m.number })
          } else if (tapIndex === 1) {
            this.confirmDeletePost(m)
          }
        },
      })
    },
    confirmDeletePost(m) {
      uni.showModal({
        title: '删除文章',
        content: '删除后不可恢复，确定删除《' + (m.title || '这篇文章') + '》吗？',
        confirmText: '删除', confirmColor: '#dc2626',
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            await api.deleteMyPost(m.number)
            // 从列表里就地抹掉，不必整页刷新
            this.moments = this.moments.filter((x) => !(x.authorLogin === m.authorLogin && x.number === m.number))
            uni.showToast({ title: '已删除', icon: 'none' })
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message || '删除失败', icon: 'none' })
          }
        },
      })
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

    // ── 评论（内联展开在卡片里）──────────────────────────
    /** 每条动态自带一份评论状态：直接挂到 m 上，各卡片互不影响、可各自展开 */
    tree(m) { return this.buildTree(m.comments || []) },
    toggleComments(m) {
      if (m.commentsOpen) { m.commentsOpen = false; return }
      // 首次展开：给这条动态补上评论相关的响应式字段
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
      if (!m.commentsLoaded) this.loadComments(m)
    },
    async loadComments(m) {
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
    startReply(m, c) { m.replyTo = c },
    cancelReply(m) { m.replyTo = null },

    async submitComment(m) {
      const body = (m.draft || '').trim()
      if (!body || m.sending) return
      const target = m.replyTo

      m.sending = true
      try {
        const c = await api.social.addComment(m.number, body, target ? target.id : null)
        m.comments.push(c)
        m.draft = ''
        m.replyTo = null
        // 同步卡片上的评论数
        m.commentCount = (m.commentCount || 0) + 1
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally { m.sending = false }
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
  margin-bottom: 96rpx; /* 给下方叠出来的头像 + 头像下的签名留位置 */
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

/* 写文章按钮：放进头像栏右侧动作区，半透明胶囊贴在封面上 */
.write-btn {
  display: flex; flex-direction: row; align-items: center; gap: 8rpx;
  padding: 10rpx 22rpx; border-radius: 999rpx;
  background: rgba(0,0,0,.32);
  /* #ifdef H5 */
  backdrop-filter: blur(20rpx);
  /* #endif */
  border: 1rpx solid rgba(255,255,255,.25);
}
.write-btn--press { opacity: .75; }
.write-btn__icon { font-size: 28rpx; color: #fff; line-height: 1; font-weight: 300; }
.write-btn__text { font-size: 24rpx; color: #fff; font-weight: 500; }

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
  font-size: 40rpx; font-weight: 700; color: #fff;
  text-shadow: 0 2rpx 8rpx rgba(0,0,0,.45);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%;
}

/* 个性签名：头像下方、右对齐（对齐头像那一侧），纸底上用深灰字 */
.cover__sign { padding: 8rpx 34rpx 4rpx 40rpx; }
.cover__sign-text {
  display: block; text-align: right;
  font-size: 24rpx; color: #566a71; line-height: 1.5;
  overflow: hidden; text-overflow: ellipsis;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
}
.cover__me-avatar {
  width: 140rpx; height: 140rpx; border-radius: 24rpx;
  background: #e7edee; flex-shrink: 0;
  border: 4rpx solid #fff;
  box-shadow: 0 4rpx 20rpx rgba(0,0,0,.15);
}
.cover__me-avatar--empty {
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #4d5edb 0%, #3a48b8 100%);
}
.cover__me-avatar--press { opacity: .8; }
.cover__me-letter { font-size: 56rpx; font-weight: 700; color: #fff; }

/* ── 卡片 ──────────────────────────────────────────────── */
/* 卡片铺满整宽，两边不留空；卡与卡之间靠 8rpx 浅灰缝隙区隔（微信/QQ 信息流风） */
.card {
  background: #fff; border: none; border-radius: 0;
  margin: 0 0 8rpx; overflow: hidden;
  box-shadow: none;
  animation: cardIn .4s ease both;
}
.card__body { padding: 26rpx 32rpx; }
.card--press { background: #f2f6f6; }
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
.card__more--press { background: #eef1f4; }
.card__more-dots { font-size: 44rpx; color: #9aa7ae; line-height: 1; }
.card__avatar { width: 72rpx; height: 72rpx; border-radius: 16rpx; background: #e7edee; flex-shrink: 0; }
.card__avatar--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #4d5edb 0%, #3a48b8 100%); }
.card__letter { font-size: 34rpx; font-weight: 700; color: #fff; }
.card__who { flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.card__author { font-size: 27rpx; font-weight: 600; color: #4d5edb; }
.card__time { font-size: 21rpx; color: #869aa1; }

.card__title { display: block; font-size: 38rpx; font-weight: 700; color: #16232b; line-height: 1.45; margin-top: 18rpx; }
.card__excerpt { display: block; font-size: 28rpx; color: #566a71; line-height: 1.6; margin-top: 12rpx;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
/* 配图缩略图：默认每行 3 张方图（微信九宫格风），单图放大一点 */
.card__imgs { display: flex; flex-direction: row; flex-wrap: wrap; margin-top: 16rpx; }
.card__img {
  width: 32%; height: 210rpx; margin: 0 2% 2% 0;
  border-radius: 12rpx; background: #eef1f4;
}
.card__img:nth-child(3n) { margin-right: 0; }
.card__imgs--one .card__img { width: 62%; height: 340rpx; margin-right: 0; }

.card__tags { display: flex; flex-direction: row; flex-wrap: wrap; gap: 10rpx; margin-top: 16rpx; }
.tag { font-size: 21rpx; padding: 5rpx 16rpx; border-radius: 99rpx; }
.tag--menu { background: rgba(77, 94, 219, .1); color: #4d5edb; font-weight: 500; }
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
.actions__btn--on { background: rgba(77, 94, 219, .10); }
.actions__label--on { color: #4d5edb; font-weight: 600; }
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
.state__btn-text { font-size: 26rpx; color: #4d5edb; }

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

/* ── 评论区（内联展开在卡片内）─────────────────────────── */
.cpanel { background: #f6f9f9; border-top: 1rpx solid #e9eff0;
  animation: cpanelIn .22s ease both; }
@keyframes cpanelIn {
  from { opacity: 0; transform: translateY(-8rpx); }
  to   { opacity: 1; transform: translateY(0); }
}
.cpanel__tip { padding: 30rpx 28rpx; text-align: center; }
.cpanel__tip-text { font-size: 23rpx; color: #869aa1; }

.cmts { padding: 10rpx 28rpx 4rpx; }
.cmt { display: flex; flex-direction: row; gap: 16rpx; padding: 16rpx 0; align-items: flex-start; }
.cmt__avatar { width: 64rpx; height: 64rpx; border-radius: 12rpx; background: #e7edee; flex-shrink: 0; }
.cmt__avatar--empty {
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #4d5edb 0%, #3a48b8 100%);
}
.cmt__letter { font-size: 28rpx; font-weight: 700; color: #fff; }
.cmt__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.cmt__top { display: flex; flex-direction: row; align-items: center; gap: 12rpx; }
.cmt__name { font-size: 25rpx; font-weight: 600; color: #4d5edb; }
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
.reply__name { font-size: 23rpx; font-weight: 600; color: #4d5edb; }
.reply__to { font-size: 22rpx; color: #566a71; }
.reply__body { font-size: 24rpx; color: #16232b; line-height: 1.5; word-break: break-word; }
.reply__time { font-size: 19rpx; color: #b2bfc1; }

.cpanel__compose {
  display: flex; flex-direction: column; gap: 10rpx;
  padding: 16rpx 24rpx 18rpx; border-top: 1rpx solid #e9eff0;
}
.cpanel__row { display: flex; flex-direction: row; align-items: center; gap: 12rpx; }
/* 回复提示条：告诉用户下面这条评论会回给谁 */
.reply-hint {
  display: flex; flex-direction: row; align-items: center; justify-content: space-between;
  background: rgba(77, 94, 219, .08); border-radius: 10rpx;
  padding: 8rpx 16rpx;
}
.reply-hint__text { font-size: 22rpx; color: #4d5edb; }
.reply-hint__x {
  padding: 0 10rpx; font-size: 32rpx; color: #4a8f97; line-height: 1;
}
.cpanel__input {
  flex: 1; height: 68rpx; padding: 0 24rpx; border-radius: 34rpx;
  background: #fff; font-size: 26rpx; color: #16232b;
  border: 1rpx solid #e2e9ea;
}
.cpanel__send {
  padding: 0 28rpx; height: 68rpx; border-radius: 34rpx; background: #d6d6d6;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.cpanel__send--on { background: linear-gradient(135deg, #4d5edb 0%, #3a48b8 100%);
  box-shadow: 0 6rpx 16rpx rgba(58, 72, 184, .30); }
.cpanel__send--press { opacity: .85; }
.cpanel__send-text { font-size: 25rpx; color: #fff; font-weight: 600; }
.ph { color: #869aa1; }
</style>
