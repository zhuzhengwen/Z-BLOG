<template>
  <view class="page">

    <!-- ── 顶栏 ─────────────────────────────────────────── -->
    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <!-- 返回键：这页是从侧边栏进来的二级页，没有它只能靠系统手势退回 -->
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <view class="topbar__title-wrap">
          <text class="topbar__title">文章管理</text>
          <text class="topbar__sub">{{ subtitle }}</text>
        </view>
      </view>

      <!-- 搜索 -->
      <view class="search">
        <image class="search__icon-img" :src="ic('search', $tone('faint'))" mode="widthFix" />
        <input
          class="search__input"
          v-model="keyword"
          placeholder="搜索标题或正文"
          placeholder-class="ph"
          confirm-type="search"
          @input="onKeyword"
          @confirm="reload" />
        <text v-if="keyword" class="search__clear" @click="clearKeyword">✕</text>
      </view>

      <!-- 状态筛选 -->
      <view class="tabs">
        <view
          v-for="t in tabs" :key="t.value"
          class="tab"
          :class="{ 'tab--active': state === t.value }"
          @click="switchState(t.value)">
          <text class="tab__text" :class="{ 'tab__text--active': state === t.value }">{{ t.label }}</text>
        </view>
      </view>
    </view>

    <!-- ── 列表 ─────────────────────────────────────────── -->
    <scroll-view
      class="list"
      scroll-y
      :lower-threshold="120"
      refresher-enabled
      :refresher-triggered="refreshing"
      @refresherrefresh="onRefresh"
      @scrolltolower="loadMore">

      <view class="list__inner">

        <!-- 骨架屏 -->
        <template v-if="loading && !posts.length">
          <view v-for="i in 4" :key="'sk' + i" class="card">
            <view class="sk sk--title"></view>
            <view class="sk sk--line"></view>
            <view class="sk sk--short"></view>
          </view>
        </template>

        <!-- 出错 -->
        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="reload">
            <text class="state__btn-text">重试</text>
          </view>
        </view>

        <!-- 空 -->
        <view v-else-if="!posts.length" class="state">
          <image class="state__icon-img" :src="ic('file-text')" mode="widthFix" />
          <text class="state__text">{{ keyword ? '没有匹配的文章' : '还没有文章，点右下角写一篇' }}</text>
        </view>

        <!-- 文章卡片 -->
        <template v-else>
          <view
            v-for="post in posts" :key="post.number"
            class="card"
            hover-class="card--press"
            :hover-stay-time="60"
            @click="openEditor(post)"
            @longpress="showActions(post)">

            <view class="card__head">
              <text class="card__title">{{ post.title }}</text>
              <text class="card__more" @click.stop="showActions(post)">⋯</text>
            </view>

            <view class="badges">
              <view v-if="post.pinned" class="badge badge--pin"><text class="badge__text badge__text--pin">置顶</text></view>
              <view class="badge" :class="post.state === 'open' ? 'badge--open' : 'badge--draft'">
                <text class="badge__text" :class="post.state === 'open' ? 'badge__text--open' : 'badge__text--draft'">
                  {{ post.state === 'open' ? '已发布' : '草稿' }}
                </text>
              </view>
              <view v-for="l in post.labels.slice(0, 2)" :key="l" class="badge badge--tag">
                <text class="badge__text badge__text--tag">{{ l }}</text>
              </view>
            </view>

            <text v-if="excerptOf(post)" class="card__excerpt">{{ excerptOf(post) }}</text>

            <view class="card__meta">
              <!-- 作者头像顶掉原来那个 ✍：一眼看出是谁写的，比一个通用图标有用 -->
              <template v-if="post.authorName">
                <image v-if="post.authorAvatarUrl" class="card__ava" :src="fullUrl(post.authorAvatarUrl)" mode="aspectFill" />
                <view v-else class="card__ava card__ava--empty" :style="{ background: avatarBg(post.authorLogin) }">
                  <text class="card__ava-letter">{{ initial(post.authorName) }}</text>
                </view>
                <text class="card__meta-text card__meta-author">{{ post.authorName }}</text>
                <text class="card__meta-text">·</text>
              </template>
              <text class="card__meta-text">{{ relative(post.createdAt) }}</text>
              <text class="card__meta-text">·</text>
              <text class="card__meta-text">{{ post.views }} 阅读</text>
              <text class="card__meta-text">·</text>
              <text class="card__meta-text">{{ post.comments }} 评论</text>
            </view>
          </view>

          <view class="footer">
            <text v-if="loadingMore" class="footer__text">加载中…</text>
            <text v-else-if="!hasMore" class="footer__text">— 共 {{ total }} 篇 —</text>
          </view>
        </template>

        <!-- 给悬浮按钮留出空间 -->
        <view style="height: 180rpx"></view>
      </view>
    </scroll-view>

    <!-- ── 新建 ─────────────────────────────────────────── -->
    <view class="fab" hover-class="fab--press" :hover-stay-time="60" @click="createNew">
      <text class="fab__icon">✎</text>
      <text class="fab__text">写文章</text>
    </view>

    <action-sheet ref="sheet" />
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'
import { relativeDate, excerpt } from '../../utils/format.js'
import { iconUri } from '../../utils/icons.js'
import { avatarBg, initialOf } from '../../utils/avatar.js'

const PER_PAGE = 20

export default {
  data() {
    return {
      posts:       [],
      total:       0,
      page:        1,
      hasMore:     true,
      keyword:     '',
      state:       '',
      loading:     false,
      loadingMore: false,
      refreshing:  false,
      error:       '',
      // 站长走 /api/admin/posts（全站所有人的文章），注册用户走 /api/me/posts（自己的）
      owner:       false,
      statusBarHeight: 20,
      tabs: [
        { label: '全部',   value: ''       },
        { label: '已发布', value: 'open'   },
        { label: '草稿',   value: 'closed' },
      ],
    }
  },
  computed: {
    subtitle() {
      if (this.loading && !this.posts.length) return '加载中…'
      if (this.error) return '加载失败'
      return `共 ${this.total} 篇`
    },
  },
  async onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.justLoaded = true
    try {
      const who = await api.whoami()
      this.owner = !!(who && who.user && who.user.owner)
    } catch (e) { this.owner = false }
    this.reload()
  },
  onShow() {
    // onLoad 后会紧跟一次 onShow，跳过它，否则首次进入要拉两遍；
    // 之后每次从编辑器返回都刷新，保证看到的是最新状态。
    if (this.justLoaded) { this.justLoaded = false; return }
    this.reload()
  },
  methods: {
    avatarBg,
    ic(name, color) { return iconUri(name, color || this.$tone('mute')) },
    relative(iso) { return relativeDate(iso) },
    excerptOf(post) { return excerpt(post.body || '', 50) },
    initial(name) { return initialOf(name) },
    back() { uni.navigateBack() },

    /** 头像存的是 /uploads/… 相对地址，App 里要补上服务器前缀 */
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },

    async load(append = false) {
      if (append) this.loadingMore = true
      else { this.loading = true; this.error = '' }

      try {
        const args = {
          page: append ? this.page + 1 : 1,
          perPage: PER_PAGE,
          q: this.keyword.trim(),
          state: this.state,
        }
        const data = this.owner ? await api.listPosts(args) : await api.listMyPosts(args)

        const items = data.items || []
        this.total = data.total || 0
        this.page = append ? this.page + 1 : 1
        this.posts = append ? [...this.posts, ...items] : items
        this.hasMore = this.posts.length < this.total
      } catch (e) {
        // 令牌失效时 request 已经跳登录页了，这里不再刷屏
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = this.loadingMore = this.refreshing = false
      }
    },

    reload() { this.load(false) },

    loadMore() {
      if (!this.hasMore || this.loading || this.loadingMore) return
      this.load(true)
    },

    onRefresh() {
      this.refreshing = true
      this.load(false)
    },

    onKeyword() {
      clearTimeout(this._searchTimer)
      this._searchTimer = setTimeout(() => this.reload(), 350)
    },

    clearKeyword() {
      this.keyword = ''
      this.reload()
    },

    switchState(value) {
      if (this.state === value) return
      this.state = value
      this.reload()
    },

    openEditor(post) {
      uni.navigateTo({ url: '/pages/editor/editor?number=' + post.number })
    },

    createNew() {
      uni.navigateTo({ url: '/pages/editor/editor' })
    },

    async showActions(post) {
      const publishLabel = post.state === 'open' ? '转为草稿' : '立即发布'
      const pinLabel = post.pinned ? '取消置顶' : '置顶'

      // 置顶作用于全站首页顺序，只有站长说了算；注册用户的菜单里不放这一项
      const actions = this.owner
        ? ['编辑', publishLabel, pinLabel, '删除']
        : ['编辑', publishLabel, '删除']
      const i = await this.$refs.sheet.open(actions)
      if (i === 0) return this.openEditor(post)
      if (this.owner) {
        if (i === 1) this.togglePublish(post)
        else if (i === 2) this.togglePin(post)
        else if (i === 3) this.confirmDelete(post)
      } else {
        if (i === 1) this.togglePublish(post)
        else if (i === 2) this.confirmDelete(post)
      }
    },

    /**
     * 列表里只有摘要没有正文，直接 PUT 会把 body 写成空字符串。
     * 所以改状态前先把整篇取回来，改完再整体提交。
     */
    async patchPost(post, changes, doneText) {
      uni.showLoading({ title: '处理中…', mask: true })
      try {
        const full = this.owner ? await api.getPost(post.number) : await api.getMyPost(post.number)
        const doUpdate = this.owner ? api.updatePost : api.updateMyPost
        await doUpdate(post.number, Object.assign({
          title:  full.title,
          body:   full.body,
          state:  full.state,
          pinned: full.pinned,
          labels: full.labels,
          // 菜单归属也要原样带回去，漏掉这一项就等于把它清空了
          menus:  full.menus,
        }, changes))

        uni.hideLoading()
        uni.showToast({ title: doneText, icon: 'none' })
        this.reload()
      } catch (e) {
        uni.hideLoading()
        if (e.message !== '登录已失效') {
          uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
        }
      }
    },

    togglePublish(post) {
      const next = post.state === 'open' ? 'closed' : 'open'
      this.patchPost(post, { state: next }, next === 'open' ? '已发布' : '已转为草稿')
    },

    togglePin(post) {
      this.patchPost(post, { pinned: !post.pinned }, post.pinned ? '已取消置顶' : '已置顶')
    },

    confirmDelete(post) {
      uni.showModal({
        title: '删除文章',
        content: `确定删除《${post.title}》？\n此操作不可撤销，评论也会一并删除。`,
        confirmText: '删除',
        confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          uni.showLoading({ title: '删除中…', mask: true })
          try {
            await (this.owner ? api.deletePost(post.number) : api.deleteMyPost(post.number))
            uni.hideLoading()
            uni.showToast({ title: '已删除', icon: 'none' })
            this.reload()
          } catch (e) {
            uni.hideLoading()
            if (e.message !== '登录已失效') {
              uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
            }
          }
        },
      })
    },
  },
}
</script>

<style lang="scss" scoped>
.page {
  height: 100vh;
  display: flex; flex-direction: column;
  background: $bg;
}

/* ── 顶栏 ─────────────────────────────────────────────── */
.topbar {
  background: $surface;
  border-bottom: 1rpx solid $hairline;
  padding-left: 16rpx; padding-right: 16rpx;
  flex-shrink: 0;
}
.topbar__row {
  display: flex; flex-direction: row; align-items: center;
  padding: 20rpx 0 16rpx;
}
.nav-btn {
  width: 68rpx; height: 68rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0; margin-right: 4rpx;
}
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }

.topbar__title-wrap { flex: 1; display: flex; flex-direction: column; }
.topbar__title { font-size: 38rpx; font-weight: 700; color: $ink; }
.topbar__sub   { font-size: 23rpx; color: $text-faint; margin-top: 6rpx; }

/* 搜索 */
.search {
  display: flex; flex-direction: row; align-items: center;
  background: $surface-2;
  border-radius: $radius-md;
  padding: 0 22rpx; height: 76rpx; gap: 14rpx;
}
.search__icon-img { width: 32rpx; height: 32rpx; flex-shrink: 0; }
.search__input { flex: 1; font-size: 28rpx; color: $ink; }
.search__clear { font-size: 26rpx; color: $text-faint; padding: 0 6rpx; }
.ph { color: $text-faint; }

/* 状态筛选 */
.tabs {
  display: flex; flex-direction: row; gap: 16rpx;
  padding: 20rpx 0 18rpx;
}
.tab {
  padding: 10rpx 28rpx; border-radius: $radius-pill;
  background: $surface-2;
  border: 1rpx solid transparent;
}
.tab--active {
  background: rgba(var(--c-primary-rgb, 26, 26, 26), .1);
  border-color: rgba(var(--c-primary-rgb, 26, 26, 26), .3);
}
.tab__text { font-size: 25rpx; color: $text-dim; }
.tab__text--active { color: $primary; font-weight: 600; }

/* ── 列表 ─────────────────────────────────────────────── */
.list { flex: 1; height: 0; }
/* QQ 风：整宽白条，两边不留空，条间浅底缝隙区隔 */
.list__inner { padding: 0; }

.card {
  background: $surface;
  border: none;
  border-radius: 0;
  padding: 26rpx 32rpx;
  margin-bottom: 8rpx;
  box-shadow: none;
}
.card--press { background: $surface-press; }

.card__head {
  display: flex; flex-direction: row; align-items: flex-start; gap: 12rpx;
}
.card__title {
  flex: 1;
  font-size: 31rpx; font-weight: 600; color: $ink; line-height: 1.45;
}
.card__more {
  font-size: 34rpx; color: $text-faint;
  padding: 0 8rpx; line-height: 1;
  flex-shrink: 0;
}

.badges {
  display: flex; flex-direction: row; flex-wrap: wrap;
  gap: 10rpx; margin-top: 14rpx;
}
.badge {
  padding: 4rpx 14rpx; border-radius: $radius-pill;
  background: $surface-2;
}
.badge--pin   { background: rgba(217, 119, 6, .12); }
.badge--open  { background: rgba(22, 163, 74, .12); }
.badge--draft { background: rgba(148, 163, 184, .18); }
.badge--tag   { background: $surface-2; }
.badge__text        { font-size: 21rpx; color: $text-dim; }
.badge__text--pin   { color: $warn; font-weight: 600; }
.badge__text--open  { color: $ok; }
.badge__text--draft { color: $text-dim; }
.badge__text--tag   { color: $text-dim; }

.card__excerpt {
  font-size: 25rpx; color: $text-dim; line-height: 1.6;
  margin-top: 14rpx;
  /* #ifndef APP-NVUE */
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  /* #endif */
}

.card__meta {
  display: flex; flex-direction: row; align-items: center; gap: 10rpx;
  margin-top: 16rpx;
}
.card__meta-text { font-size: 22rpx; color: $text-faint; }
.card__meta-author { color: $primary; font-weight: 500; }

/* 作者头像：没设头像的回落成首字母色块（同 avatar.js 的一套底色） */
.card__ava {
  width: 32rpx; height: 32rpx; border-radius: 50%;
  background: $avatar-empty; flex-shrink: 0;
}
.card__ava--empty { display: flex; align-items: center; justify-content: center; }
.card__ava-letter { font-size: 18rpx; font-weight: 600; color: #fff; line-height: 1; }

/* 骨架 */
.sk {
  position: relative; overflow: hidden;
  background: $skeleton; border-radius: $radius-xs; height: 26rpx;
  margin-bottom: 16rpx;
}
.sk::after { content: ""; position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  transform: translateX(-100%);
  background: linear-gradient(90deg, transparent 0, $sheen 50%, transparent 100%);
  animation: skShimmer 1.4s ease-in-out infinite; }
@keyframes skShimmer { to { transform: translateX(100%); } }
.sk--title { width: 65%; height: 32rpx; }
.sk--line  { width: 100%; }
.sk--short { width: 40%; margin-bottom: 0; }

/* 状态块 */
.state {
  padding: 120rpx 40rpx;
  display: flex; flex-direction: column; align-items: center; gap: 20rpx;
}
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: $text-faint; text-align: center; line-height: 1.6; }
.state__btn {
  margin-top: 10rpx;
  padding: 16rpx 44rpx; border-radius: $radius-pill;
  background: $surface; border: 1rpx solid $border;
}
.state__btn--press { background: $surface-2; }
.state__btn-text { font-size: 26rpx; color: $primary; }

.footer { padding: 24rpx 0 8rpx; text-align: center; }
.footer__text { font-size: 23rpx; color: $text-faint; }

/* ── 悬浮新建 ─────────────────────────────────────────── */
.fab {
  position: fixed;
  right: 36rpx;
  bottom: calc(48rpx + env(safe-area-inset-bottom));
  height: 100rpx; border-radius: 50rpx;
  padding: 0 40rpx;
  background: linear-gradient(180deg, $primary 0%, $primary-deep 100%);
  box-shadow: 0 10rpx 30rpx rgba(var(--c-primary-rgb, 26, 26, 26), .38);
  display: flex; flex-direction: row; align-items: center; gap: 12rpx;
  z-index: 50;
}
.fab--press { opacity: .88; }
.fab__icon { font-size: 32rpx; color: $on-primary; }
.fab__text { font-size: 29rpx; font-weight: 600; color: $on-primary; }
</style>
