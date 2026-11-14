<template>
  <scroll-view class="feed" scroll-y @scrolltolower="load(true)">
    <view class="feed__search">
      <image :src="icon('search', $tone('primary'))" mode="aspectFit" />
      <input v-model="keyword" placeholder="搜索文章" confirm-type="search" @confirm="search" />
      <button class="feed__text-button" @click="search">搜索</button>
      <button v-if="query || keyword" class="feed__text-button" @click="clearSearch">清除</button>
    </view>
    <scroll-view class="feed__tabs" scroll-x>
      <view class="feed__tab-list">
        <button v-for="tab in tabs" :key="tab.name" class="feed__tab"
          :class="{ 'feed__tab--active': label === tab.name }" @click="selectLabel(tab.name)">{{ tab.title }}</button>
      </view>
    </scroll-view>
    <text v-if="error" class="feed__state">{{ error }}</text>
    <button v-if="error" class="feed__text-button feed__retry" @click="load(Boolean(posts.length))">重试</button>
    <text v-else-if="!posts.length" class="feed__state">{{ loading ? '加载中…' : '暂无内容' }}</text>
    <view v-for="post in posts" :key="post.number" class="story">
      <view class="story__meta">
        <text v-if="labelName(post)" class="story__label">{{ labelName(post) }}</text>
        <text>{{ date(post.createdAt) }}</text>
        <text v-if="post.pinned">置顶</text>
      </view>
      <navigator class="story__preview" :url="postUrl(post)">
        <view class="story__text">
          <text class="story__title">{{ post.title }}</text>
          <text v-if="post.excerpt" class="story__excerpt">{{ post.excerpt }}</text>
        </view>
        <image v-if="post.cover" class="story__cover" :src="post.cover" mode="aspectFill" />
      </navigator>
      <view class="story__actions">
        <button class="story__vote" :aria-pressed="Boolean(post.liked)"
          :class="{ 'story__vote--active': post.liked }" :disabled="post.voting" @click="vote(post)">
          <image :src="icon('thumbs-up', $tone('primary'))" mode="aspectFit" /><text>{{ post.liked ? '已赞同' : '赞同' }}{{ post.likes ? ' · ' + post.likes : '' }}</text>
        </button>
        <button class="story__comment" @click="openComments(post)">
          <image :src="icon('message', $tone('dim'))" mode="aspectFit" /><text>{{ post.comments ? post.comments + ' 条评论' : '评论' }}</text>
        </button>
      </view>
    </view>
    <text v-if="loading && posts.length" class="feed__state">加载中…</text>
    <view class="feed__safe-area"></view>
  </scroll-view>
</template>

<script>
import api from '../../utils/request.js'
import { getLogin, getServer } from '../../utils/auth.js'
import { BLOG_COLUMNS, blogColumns } from '../../utils/blog.js'
import { absoluteDate } from '../../utils/format.js'
import { iconUri } from '../../utils/icons.js'

const PAGE_SIZE = 10
const MOMENTS_TAB = { name: 'think', title: '动态' }
const SYSTEM_LABELS = new Set([...BLOG_COLUMNS.map(column => column.target), 'image', 'note', 'music', 'about'])
const PHOTO_URL = /!\[[^\]]*\]\(\s*(https?:\/\/[^\s)]+|\/(?!\/)[^\s)]+)|<img\b[^>]*\bsrc=["'](https?:\/\/[^"']+|\/(?!\/)[^"']+)["']/i

function decorate(post) {
  const body = post.body || ''
  const match = body.match(PHOTO_URL)
  const src = match ? match[1] || match[2] : ''
  const excerpt = body.replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '').replace(/(?:^|\n)\s*#{1,6}\s+/g, ' ')
    .replace(/[*_`~]/g, '').replace(/\s+/g, ' ').trim()
  return {
    ...post,
    excerpt: excerpt.length > 125 ? excerpt.slice(0, 125) + '…' : excerpt,
    cover: src.startsWith('/') ? getServer().replace(/\/$/, '') + src : src,
    voting: false,
  }
}

export default {
  data() {
    return {
      keyword: '', query: '', label: '', labels: [], posts: [], loading: false,
      error: '', hasNext: false, page: 0, requestId: 0, momentsMenu: null,
    }
  },
  computed: {
    tabs() { return [{ name: '', title: '文章' }, MOMENTS_TAB, ...this.labels] },
  },
  created() {
    api.publicLabels().then(list => {
      this.labels = (list || []).filter(item => item.name && !SYSTEM_LABELS.has(item.name)).slice(0, 10)
        .map(item => ({ name: item.name, title: item.name }))
    }).catch(() => {})
    api.siteMenus().then(menus => {
      this.momentsMenu = blogColumns(menus).find(column => column.target === MOMENTS_TAB.name).id
      if (this.momentsMenu && this.label === MOMENTS_TAB.name) this.load()
    }).catch(() => {})
    uni.$on('reading:article-updated', this.applyUpdate)
    this.load()
  },
  beforeDestroy() {
    this.requestId++
    uni.$off('reading:article-updated', this.applyUpdate)
  },
  methods: {
    icon: iconUri,
    date: absoluteDate,
    labelName(post) {
      const label = post.labels && post.labels[0]
      const name = typeof label === 'string' ? label : (label && label.name) || ''
      return name === MOMENTS_TAB.name ? MOMENTS_TAB.title : name
    },
    search() {
      this.query = this.keyword.trim()
      this.label = ''
      this.load()
    },
    clearSearch() {
      this.keyword = ''
      this.search()
    },
    selectLabel(label) {
      if (this.label === label) return
      this.label = label
      this.load()
    },
    async load(append = false) {
      if (append && (this.loading || !this.hasNext)) return
      const id = ++this.requestId
      const page = append ? this.page + 1 : 1
      if (!append) {
        this.posts = []
        this.hasNext = false
      }
      this.loading = true
      this.error = ''
      const params = ['page=' + page, 'perPage=' + PAGE_SIZE]
      const space = getLogin()
      if (space) params.push('u=' + encodeURIComponent(space))
      if (this.query) params.push('q=' + encodeURIComponent(this.query))
      if (this.label === MOMENTS_TAB.name && this.momentsMenu) params.push('menu=' + encodeURIComponent(this.momentsMenu))
      else if (this.label) params.push('label=' + encodeURIComponent(this.label))
      else if (!this.query) params.push('excludeMoments=true')
      try {
        const result = await api.publicPosts(params.join('&'))
        if (id !== this.requestId) return
        const rows = (result.items || []).map(decorate)
        const seen = new Set(this.posts.map(post => post.number))
        this.posts = append ? this.posts.concat(rows.filter(post => !seen.has(post.number))) : rows
        this.page = page
        this.hasNext = Boolean(result.hasNext)
      } catch (error) {
        if (id === this.requestId) this.error = error.message || '文章加载失败'
      } finally {
        if (id === this.requestId) this.loading = false
      }
    },
    postUrl(post) { return '/pages/article/article?number=' + post.number },
    openComments(post) { uni.navigateTo({ url: this.postUrl(post) + '&section=comments' }) },
    applyUpdate(update) {
      const post = this.posts.find(item => item.number === update.number)
      if (!post) return
      if (update.likes != null) { post.likes = update.likes; post.liked = update.liked }
      if (update.comments != null) post.comments = update.comments
    },
    async vote(post) {
      if (post.voting) return
      post.voting = true
      try {
        const result = await (post.liked ? api.social.unlike(post.number) : api.social.like(post.number))
        post.liked = result.liked
        post.likes = result.likeCount
      } catch (error) {
        uni.showToast({ title: error.message || '操作失败', icon: 'none' })
      } finally {
        post.voting = false
      }
    },
  },
}
</script>

<style lang="scss" scoped>
.feed { flex: 1; height: 0; min-height: 0; background: $surface; }
.feed__search { display: flex; align-items: center; gap: 12rpx; border-radius: 14rpx; background: $surface-press; margin: 20rpx 26rpx 8rpx; padding: 0 14rpx; }
.feed__search image { width: 30rpx; height: 30rpx; }
.feed__search input { flex: 1; min-width: 0; font-size: 28rpx; color: $ink; }
.feed button { margin: 0; padding: 0; background: transparent; line-height: 1.4; border-radius: 0; font-weight: 400; }
.feed button::after { border: 0; }
.feed .feed__text-button { display: flex; align-items: center; justify-content: center; padding: 0 8rpx; color: $primary; font-size: 26rpx; }
.feed__tab-list { display: flex; padding: 0 26rpx; gap: 30rpx; border-bottom: 1rpx solid $hairline; }
.feed .feed__tab { flex-shrink: 0; color: $text-dim; white-space: nowrap; font-size: 27rpx; padding: 12rpx 0; border-bottom: 3rpx solid transparent; }
.feed .feed__tab--active { color: $primary; border-bottom-color: $primary; }
.story { padding: 24rpx 26rpx 16rpx; border-bottom: 1rpx solid $hairline; }
.story__meta { display: flex; flex-wrap: wrap; gap: 12rpx; margin-bottom: 8rpx; color: $text-dim; font-size: 24rpx; }
.story__label { color: $primary; }
.story__preview { display: flex; align-items: center; gap: 18rpx; }
.story__text { flex: 1; min-width: 0; }
.story__title { display: block; color: $ink; font-size: 34rpx; line-height: 1.4; overflow-wrap: anywhere; }
.story__excerpt { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; color: $text-dim; font-size: 28rpx; line-height: 1.55; margin-top: 6rpx; overflow-wrap: anywhere; }
.story__cover { width: 147rpx; height: 97rpx; border-radius: 9rpx; flex-shrink: 0; background: $surface-press; }
.story__actions { display: flex; flex-wrap: wrap; gap: 14rpx; margin-top: 12rpx; }
.feed .story__actions button { display: flex; align-items: center; gap: 8rpx; padding: 6rpx 12rpx; font-size: 24rpx; color: $text-dim; }
.story__actions image { width: 29rpx; height: 29rpx; }
.feed .story__vote { background: $primary-tint; color: $primary; border-radius: 9rpx; }
.feed .story__vote--active { box-shadow: inset 0 0 0 1rpx $primary; }
.feed__state { display: block; padding: 30rpx 26rpx; color: $text-dim; text-align: center; }
.feed .feed__retry { margin: 0 auto; }
.feed__safe-area { height: 130rpx; height: calc(130rpx + env(safe-area-inset-bottom)); }
</style>
