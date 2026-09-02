<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <text class="topbar__title">通讯录</text>
        <view class="icon-btn" hover-class="icon-btn--press" :hover-stay-time="60" @click="goAddFriend">
          <image class="icon-btn__svg" :src="plusIcon" mode="widthFix" />
        </view>
      </view>
      <view class="search">
        <image class="search__icon-img" :src="ic('search', '#869aa1')" mode="widthFix" />
        <input class="search__input" v-model="keyword" placeholder="搜索好友" placeholder-class="ph"
          confirm-type="search" />
        <text v-if="keyword" class="search__clear" @click="clearKeyword">✕</text>
      </view>
    </view>

    <scroll-view class="list" scroll-y :scroll-into-view="anchor" scroll-with-animation
      refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh">
      <view class="list__inner">

        <!-- 新的朋友：有申请时顺便把对方头像摊出来，不用点进去才知道是谁 -->
        <view v-if="!query" class="entry" hover-class="entry--press" :hover-stay-time="60" @click="goAddFriend">
          <view class="entry__icon entry__icon--new">
            <image class="entry__icon-img" :src="ic('user-plus', '#ef4444')" mode="widthFix" />
          </view>
          <view class="entry__mid">
            <text class="entry__title">新的朋友</text>
            <text class="entry__sub">{{ pendingText }}</text>
          </view>
          <view v-if="pending.length" class="entry__faces">
            <block v-for="(p, i) in pending.slice(0, 3)" :key="p.login">
              <image v-if="p.avatarUrl" class="entry__face" :class="{ 'entry__face--lead': i === 0 }"
                :src="fullUrl(p.avatarUrl)" mode="aspectFill" />
              <view v-else class="entry__face entry__face--txt" :class="{ 'entry__face--lead': i === 0 }"
                :style="{ background: colorOf(p.login) }">
                <text class="entry__face-l">{{ initial(p.name) }}</text>
              </view>
            </block>
          </view>
          <view v-if="requests > 0" class="entry__badge">
            <text class="entry__badge-text">{{ requests > 99 ? '99+' : requests }}</text>
          </view>
          <text class="entry__arrow">›</text>
        </view>

        <!-- 骨架屏 -->
        <view v-if="!query && loading && !friends.length" class="card">
          <view v-for="i in 5" :key="'sk' + i" class="row">
            <view class="sk sk--avatar"></view>
            <view class="row__mid">
              <view class="sk sk--name"></view>
              <view class="sk sk--line"></view>
            </view>
          </view>
        </view>

        <view v-else-if="!query && error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load">
            <text class="state__btn-text">重试</text>
          </view>
        </view>

        <view v-else-if="!query && !friends.length" class="state">
          <image class="state__icon-img" :src="ic('contacts')" mode="widthFix" />
          <text class="state__text">还没有好友，点右上角 ＋ 添加</text>
        </view>

        <view v-else-if="!groups.length" class="tip">
          <text class="tip__text">没有找到「{{ keyword.trim() }}」</text>
        </view>

        <template v-else>
          <text v-if="!query" class="sec__label">好友 · {{ friends.length }}</text>

          <view v-for="g in groups" :key="g.letter" class="sec">
            <view class="sec__head" :id="query ? null : anchorId(g.letter)">
              <text class="sec__letter">{{ query ? '搜索结果' : g.letter }}</text>
            </view>
            <view class="card">
              <view v-for="f in g.items" :key="f.login" class="row" hover-class="row--press"
                :hover-stay-time="60" @click="openProfile(f)">
                <image v-if="f.avatarUrl" class="avatar" :src="fullUrl(f.avatarUrl)" mode="aspectFill" />
                <view v-else class="avatar avatar--empty" :style="{ background: colorOf(f.login) }">
                  <text class="avatar__letter">{{ initial(f.name) }}</text>
                </view>
                <view class="row__mid">
                  <text class="row__name">
                    <block v-for="(s, i) in segs(f.name)" :key="i">
                      <text :class="s.hit ? 'row__hit' : ''">{{ s.text }}</text>
                    </block>
                  </text>
                  <text class="row__bio">{{ subOf(f) }}</text>
                </view>
                <text v-if="f.postCount > 0" class="row__count">{{ f.postCount }} 篇</text>
                <text class="row__arrow">›</text>
              </view>
            </view>
          </view>
        </template>

        <view class="tabbar-space"></view>
      </view>
    </scroll-view>

    <!-- 右侧 A-Z 索引：按住拖动可快速跳转 -->
    <view v-if="showIndex" class="index" :class="{ 'index--on': activeLetter }"
      @touchstart.stop="onIndexTouch" @touchmove.stop.prevent="onIndexTouch"
      @touchend="onIndexEnd" @touchcancel="onIndexEnd">
      <view v-for="L in letters" :key="L" class="index__item" :style="{ height: indexItemH + 'rpx' }">
        <text class="index__text" :class="{ 'index__text--on': activeLetter === L }">{{ L }}</text>
      </view>
    </view>

    <view v-if="activeLetter" class="bubble">
      <text class="bubble__text">{{ activeLetter }}</text>
    </view>

    <tab-bar active="contacts" />
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'
import { store, setRequests } from '../../utils/store.js'
import { startNotify } from '../../utils/notify.js'
import { iconUri } from '../../utils/icons.js'
import { nameLetter } from '../../utils/pinyin.js'

/**
 * 没头像时按 login 取一套固定配色：整屏同一个色看着太单调。
 * 以品牌青打头，配一组同饱和、同明度的「宝石色」——彼此和谐又各有辨识，
 * 头像墙看起来是精心挑过的，而不是随手撒的。
 */
const PALETTE = [
  'linear-gradient(135deg, #17919c 0%, #0f6b74 100%)',  // 青（品牌）
  'linear-gradient(135deg, #3aa0e8 0%, #2472c7 100%)',  // 天蓝
  'linear-gradient(135deg, #8b78e6 0%, #6a53c9 100%)',  // 紫罗兰
  'linear-gradient(135deg, #f2ab3c 0%, #d9822b 100%)',  // 琥珀
  'linear-gradient(135deg, #f2617a 0%, #dc4257 100%)',  // 玫瑰
  'linear-gradient(135deg, #35b98a 0%, #1f9d6b 100%)',  // 翡翠
]

/** 中文顺序：能按拼音排就按拼音，排不出来（没 ICU 数据）就退回码点 */
function cmpName(a, b) {
  const x = a || ''
  const y = b || ''
  try {
    return x.localeCompare(y, 'zh-Hans-CN')
  } catch (e) {
    return x < y ? -1 : (x > y ? 1 : 0)
  }
}

export default {
  data() {
    return {
      friends: [],
      pending: [],
      keyword: '',
      loading: false,
      refreshing: false,
      error: '',
      statusBarHeight: 20,
      anchor: '',
      activeLetter: '',
      barTop: 0,
      barH: 0,
      indexMaxH: 620,
    }
  },
  computed: {
    requests() { return store.requests },
    plusIcon() { return iconUri('plus', '#12808c') },
    /** 搜索词（小写），过滤和高亮都用它 */
    query() { return this.keyword.trim().toLowerCase() },
    pendingText() {
      const n = this.pending.length
      if (!n) return '还没有新的好友请求'
      return n + ' 位新朋友等你处理'
    },
    /** 按首字母分好组的列表；搜索时只给一组「搜索结果」 */
    groups() {
      const q = this.query
      let list = this.friends
      if (q) {
        list = list.filter((f) => this.match(f, q))
        return list.length ? [{ letter: '', items: list.slice().sort((a, b) => cmpName(a.name, b.name)) }] : []
      }
      const map = {}
      list.forEach((f) => {
        const L = f.groupLetter || '#'
        if (!map[L]) map[L] = []
        map[L].push(f)
      })
      // '#' 永远垫底
      return Object.keys(map)
        .sort((a, b) => (a === '#' ? 1 : (b === '#' ? -1 : a.localeCompare(b))))
        .map((L) => ({ letter: L, items: map[L].sort((a, b) => cmpName(a.name, b.name)) }))
    },
    letters() { return this.groups.map((g) => g.letter) },
    showIndex() { return !this.query && this.letters.length > 1 },
    /** 索引条整条不能超过屏幕的 62%，字母多了就把行高压扁，免得压到 tabbar */
    indexItemH() {
      const n = this.letters.length || 1
      return Math.max(18, Math.min(30, Math.floor((this.indexMaxH - 24) / n)))
    },
  },
  onLoad() {
    const info = uni.getSystemInfoSync()
    this.statusBarHeight = info.statusBarHeight || 20
    // 可用高度换算成 rpx（750rpx = 屏宽），索引条最多占其中 62%
    const w = info.windowWidth || 375
    const h = info.windowHeight || 600
    this.indexMaxH = Math.floor(h * 0.62 * 750 / w)
  },
  onReady() { this.$nextTick(() => this.measureIndexBar()) },
  onShow() { startNotify(); this.load() },
  methods: {
    ic(name, color) { return iconUri(name, color || '#b9c6c8') },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    colorOf(seed) {
      let h = 0
      const s = String(seed || '')
      for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100000
      return PALETTE[h % PALETTE.length]
    },
    match(f, q) {
      return (f.name || '').toLowerCase().indexOf(q) >= 0
        || (f.login || '').toLowerCase().indexOf(q) >= 0
        || (f.bio || '').toLowerCase().indexOf(q) >= 0
    },
    /** 把名字切成 前/命中/后 三段，命中的那段高亮 */
    segs(text) {
      const s = String(text || '')
      const q = this.query
      if (!q) return [{ text: s }]
      const i = s.toLowerCase().indexOf(q)
      if (i < 0) return [{ text: s }]
      return [
        { text: s.slice(0, i) },
        { text: s.slice(i, i + q.length), hit: true },
        { text: s.slice(i + q.length) },
      ]
    },
    subOf(f) { return f.bio ? f.bio : '@' + f.login },
    anchorId(letter) { return 'sec-' + (letter === '#' ? 'hash' : letter) },

    async load() {
      this.loading = true
      this.error = ''
      try {
        const list = await api.social.contacts() || []
        // 分组字母只依赖名字，趁这一次遍历算完存下来，别让 computed 反复算
        list.forEach((f) => { f.groupLetter = nameLetter(f.name) })
        this.friends = list
        // 进页面就顺手刷新待处理请求，不必等轮询
        try {
          const r = await api.social.requests() || []
          this.pending = r
          setRequests(r.length)
        } catch (e) { /* 红点不是关键路径 */ }
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = false
        this.refreshing = false
        this.$nextTick(() => this.measureIndexBar())
      }
    },
    onRefresh() { this.refreshing = true; this.load() },
    clearKeyword() { this.keyword = '' },

    measureIndexBar() {
      if (!this.showIndex) return
      uni.createSelectorQuery().in(this).select('.index').boundingClientRect((r) => {
        if (r && r.height) { this.barTop = r.top; this.barH = r.height }
      }).exec()
    },
    onIndexTouch(e) {
      const t = e && e.touches && e.touches[0]
      const n = this.letters.length
      if (!t || !n) return
      if (!this.barH) this.measureIndexBar()
      if (!this.barH) return // 首帧还没量到，等下一次 touchmove
      const y = (t.clientY != null ? t.clientY : t.pageY) - this.barTop
      let i = Math.floor((y / this.barH) * n)
      if (i < 0) i = 0
      if (i > n - 1) i = n - 1
      const L = this.letters[i]
      if (!L || L === this.activeLetter) return
      this.activeLetter = L
      // 同一个 id 连续赋值不会重新滚动，先清空再设
      this.anchor = ''
      this.$nextTick(() => { this.anchor = this.anchorId(L) })
    },
    onIndexEnd() {
      clearTimeout(this._t)
      this._t = setTimeout(() => { this.activeLetter = '' }, 700)
    },

    openProfile(f) {
      uni.navigateTo({ url: '/pages/user-profile/user-profile?login=' + encodeURIComponent(f.login) })
    },
    goAddFriend() { uni.navigateTo({ url: '/pages/add-friend/add-friend' }) },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: #eef2f3; }

.topbar { background: #fff; border-bottom: 1rpx solid #e2e9ea; padding: 0 28rpx 18rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 20rpx 4rpx 14rpx; }
.topbar__title { flex: 1; font-size: 38rpx; font-weight: 700; color: #16232b; }
.icon-btn { width: 72rpx; height: 72rpx; border-radius: 50%; background: rgba(18, 128, 140, .1);
  display: flex; align-items: center; justify-content: center; }
.icon-btn--press { opacity: .6; }
.icon-btn__svg { width: 40rpx; height: 40rpx; }

.search { display: flex; flex-direction: row; align-items: center; gap: 14rpx;
  background: #e9eff0; border-radius: 18rpx; padding: 0 22rpx; height: 72rpx; margin: 0 4rpx; }
.search__icon-img { width: 34rpx; height: 34rpx; flex-shrink: 0; }
.search__input { flex: 1; font-size: 28rpx; color: #16232b; height: 72rpx; }
.search__clear { font-size: 26rpx; color: #869aa1; padding: 0 6rpx; }
.ph { color: #869aa1; }

.list { flex: 1; height: 0; }
.list__inner { padding: 20rpx 24rpx 0; }

/* ── 新的朋友 ──────────────────────────────── */
.entry { display: flex; flex-direction: row; align-items: center; gap: 20rpx;
  background: #fff; border: 1rpx solid #e2e9ea; border-radius: 24rpx; padding: 22rpx 32rpx 22rpx 24rpx; }
.entry--press { background: #f2f6f6; }
.entry__icon { width: 76rpx; height: 76rpx; border-radius: 20rpx; display: flex; align-items: center;
  justify-content: center; flex-shrink: 0; }
.entry__icon--new { background: rgba(245, 63, 94, .12); }
.entry__icon-img { width: 38rpx; height: 38rpx; }
.entry__mid { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.entry__title { font-size: 29rpx; font-weight: 600; color: #16232b; }
.entry__sub { font-size: 22rpx; color: #869aa1;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.entry__faces { display: flex; flex-direction: row; align-items: center; flex-shrink: 0; padding-right: 6rpx; }
.entry__face { width: 46rpx; height: 46rpx; border-radius: 50%; background: #e7edee;
  border: 2rpx solid #fff; margin-left: -14rpx; }
.entry__face--lead { margin-left: 0; }
.entry__face--txt { display: flex; align-items: center; justify-content: center; }
.entry__face-l { font-size: 21rpx; font-weight: 600; color: #fff; }
.entry__badge { min-width: 34rpx; height: 34rpx; padding: 0 10rpx; border-radius: 17rpx; background: #ef4444;
  display: flex; align-items: center; justify-content: center; }
.entry__badge-text { font-size: 21rpx; color: #fff; font-weight: 600; }
.entry__arrow { font-size: 40rpx; color: #bcc8ca; margin-left: 4rpx; }

/* ── 分组 ──────────────────────────────────── */
.sec__label { display: block; font-size: 23rpx; color: #869aa1; margin: 30rpx 8rpx 14rpx; }
.sec__head { position: sticky; top: 0; z-index: 2; background: #eef2f3; padding: 16rpx 8rpx 12rpx; }
.sec__letter { font-size: 24rpx; font-weight: 700; color: #566a71; }
.card { background: #fff; border: 1rpx solid #e2e9ea; border-radius: 24rpx; overflow: hidden; }

/* 右侧内边距多留一点，给悬浮的 A-Z 索引条让位 */
.row { display: flex; flex-direction: row; align-items: center; gap: 20rpx;
  padding: 20rpx 32rpx 20rpx 24rpx; border-bottom: 1rpx solid #e9eff0; }
.row:last-child { border-bottom: none; }
.row--press { background: #f2f6f6; }
.avatar { width: 84rpx; height: 84rpx; border-radius: 20rpx; background: #e7edee; flex-shrink: 0; }
.avatar--empty { display: flex; align-items: center; justify-content: center; }
.avatar__letter { font-size: 38rpx; font-weight: 700; color: #fff; }
.row__mid { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.row__name { font-size: 29rpx; font-weight: 600; color: #16232b;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row__hit { color: #12808c; }
.row__bio { font-size: 23rpx; color: #869aa1;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row__count { flex-shrink: 0; font-size: 21rpx; color: #869aa1; background: #e9eff0;
  padding: 6rpx 14rpx; border-radius: 99rpx; margin-right: 22rpx; }
.row__arrow { font-size: 40rpx; color: #bcc8ca; }

/* ── 右侧索引条 ────────────────────────────── */
.index { position: fixed; right: 6rpx; top: 50%; transform: translateY(-50%);
  z-index: 20; display: flex; flex-direction: column; align-items: center;
  padding: 12rpx 0; border-radius: 20rpx; }
.index--on { background: rgba(15, 23, 42, .06); }
.index__item { width: 40rpx; display: flex; align-items: center; justify-content: center; }
.index__text { font-size: 20rpx; font-weight: 600; color: #869aa1; line-height: 1; }
.index__text--on { color: #12808c; }

.bubble { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%);
  z-index: 21; width: 132rpx; height: 132rpx; border-radius: 28rpx; background: rgba(15, 23, 42, .78);
  display: flex; align-items: center; justify-content: center; }
.bubble__text { font-size: 54rpx; font-weight: 700; color: #fff; }

/* ── 状态 / 骨架 ───────────────────────────── */
.state { padding: 120rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: #869aa1; text-align: center; line-height: 1.6; }
.state__btn { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: 99rpx; background: #fff; border: 1rpx solid #e2e9ea; }
.state__btn--press { background: #e9eff0; }
.state__btn-text { font-size: 26rpx; color: #12808c; }

.tip { padding: 90rpx 0; text-align: center; }
.tip__text { font-size: 25rpx; color: #869aa1; }

.sk { position: relative; overflow: hidden; background: #e7edee; border-radius: 8rpx; }
.sk::after { content: ""; position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  transform: translateX(-100%);
  background: linear-gradient(90deg, rgba(255,255,255,0) 0, rgba(255,255,255,.55) 50%, rgba(255,255,255,0) 100%);
  animation: skShimmer 1.4s ease-in-out infinite; }
@keyframes skShimmer { to { transform: translateX(100%); } }
.sk--avatar { width: 84rpx; height: 84rpx; border-radius: 20rpx; flex-shrink: 0; }
.sk--name { width: 40%; height: 28rpx; margin-bottom: 12rpx; }
.sk--line { width: 68%; height: 22rpx; }

.tabbar-space { height: calc(120rpx + env(safe-area-inset-bottom)); }
</style>
