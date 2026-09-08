<template>
  <view class="page">

    <!-- ── 顶栏：大标题 + 好友数副标题；右侧加圆钮 ─────── -->
    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="topbar__title-wrap">
          <text class="topbar__title">通讯录</text>
          <text v-if="!loading" class="topbar__sub">共 {{ friends.length }} 位好友</text>
        </view>
        <view class="icon-btn" hover-class="icon-btn--press" :hover-stay-time="60" @click="goAddFriend">
          <image class="icon-btn__svg" :src="plusIcon" mode="widthFix" />
        </view>
      </view>

      <!-- 搜索：胶囊输入框，聚焦时描边跟主题色 -->
      <view class="search" :class="{ 'search--on': keyword }">
        <image class="search__icon-img" :src="ic('search', keyword ? '#4d5edb' : '#869aa1')" mode="widthFix" />
        <input class="search__input" v-model="keyword" placeholder="搜索昵称、账号或简介"
          placeholder-class="ph" confirm-type="search" />
        <text v-if="keyword" class="search__clear" @click="clearKeyword">✕</text>
      </view>
    </view>

    <scroll-view class="list" scroll-y :scroll-into-view="anchor" scroll-with-animation
      refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh">
      <view class="list__inner">

        <!-- ── 快捷入口卡：新的朋友 + 添加好友 —— 两行合一张卡 ─── -->
        <view v-if="!query" class="quick">
          <view class="quick__row" hover-class="quick__row--press" :hover-stay-time="60" @click="goAddFriend">
            <view class="quick__ic quick__ic--new">
              <image class="quick__ic-img" :src="ic('user-plus', '#fff')" mode="widthFix" />
              <view v-if="requests > 0" class="quick__badge">
                <text class="quick__badge-text">{{ requests > 99 ? '99+' : requests }}</text>
              </view>
            </view>
            <view class="quick__mid">
              <text class="quick__title">新的朋友</text>
              <text class="quick__sub">{{ pendingText }}</text>
            </view>
            <view v-if="pending.length" class="quick__faces">
              <block v-for="(p, i) in pending.slice(0, 3)" :key="p.login">
                <image v-if="p.avatarUrl" class="quick__face" :class="{ 'quick__face--lead': i === 0 }"
                  :src="fullUrl(p.avatarUrl)" mode="aspectFill" />
                <view v-else class="quick__face quick__face--txt" :class="{ 'quick__face--lead': i === 0 }"
                  :style="{ background: colorOf(p.login) }">
                  <text class="quick__face-l">{{ initial(p.name) }}</text>
                </view>
              </block>
            </view>
            <text class="quick__arrow">›</text>
          </view>

          <view class="quick__row quick__row--last" hover-class="quick__row--press" :hover-stay-time="60"
            @click="goAddFriend">
            <view class="quick__ic quick__ic--add">
              <image class="quick__ic-img" :src="ic('search', '#fff')" mode="widthFix" />
            </view>
            <view class="quick__mid">
              <text class="quick__title">添加好友</text>
              <text class="quick__sub">按账号找人，或看看待你审核的申请</text>
            </view>
            <text class="quick__arrow">›</text>
          </view>
        </view>

        <!-- 骨架屏 -->
        <view v-if="!query && loading && !friends.length" class="card card--sk">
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
          <text class="state__text">还没有好友{{ '\n' }}点右上角 ＋ 认识新朋友</text>
        </view>

        <view v-else-if="!groups.length" class="tip">
          <text class="tip__text">没有找到「{{ keyword.trim() }}」</text>
        </view>

        <template v-else>
          <!-- 好友总数标签（浏览态才显示） -->
          <view v-if="!query" class="sec__label-wrap">
            <text class="sec__label">全部好友</text>
            <text class="sec__label-num">{{ friends.length }}</text>
          </view>

          <view v-for="g in groups" :key="g.letter" class="sec">
            <!-- 分组头：圆形字母章 + 该组人数 -->
            <view class="sec__head" :id="query ? null : anchorId(g.letter)">
              <view class="sec__chip">
                <text class="sec__chip-txt">{{ query ? '搜' : g.letter }}</text>
              </view>
              <text class="sec__head-name">{{ query ? '搜索结果' : (g.letter === '#' ? '其他' : g.letter) }}</text>
              <text class="sec__head-count">{{ g.items.length }}</text>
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
                <view v-if="f.postCount > 0" class="row__count">
                  <text class="row__count-num">{{ f.postCount }}</text>
                  <text class="row__count-unit">篇</text>
                </view>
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
    plusIcon() { return iconUri('plus', '#ffffff') },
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
$brand:      #4d5edb;
$brand-deep: #3a48b8;
$brand-tint: rgba(77, 94, 219, .10);

.page {
  height: 100vh; display: flex; flex-direction: column;
  /* 顶部一抹淡靛底，再过渡回页面浅灰，让顶栏和列表之间有渐进而非硬切 */
  background:
    linear-gradient(180deg, #eef0fb 0, #eef2f3 240rpx),
    #eef2f3;
}

/* ── 顶栏：大标题 + 副标题 + 加号钮 ────────────────────── */
.topbar {
  background: transparent;
  padding: 0 28rpx 20rpx;
  flex-shrink: 0;
}
.topbar__row {
  display: flex; flex-direction: row; align-items: flex-end;
  padding: 24rpx 4rpx 18rpx;
}
.topbar__title-wrap { flex: 1; display: flex; flex-direction: column; gap: 6rpx; }
.topbar__title    { font-size: 46rpx; font-weight: 800; color: #16232b; letter-spacing: 1rpx; line-height: 1.1; }
.topbar__sub      { font-size: 23rpx; color: #7a8891; }

.icon-btn {
  width: 76rpx; height: 76rpx; border-radius: 26rpx;
  background: $brand; box-shadow: 0 8rpx 18rpx rgba(77, 94, 219, .35);
  display: flex; align-items: center; justify-content: center;
}
.icon-btn--press { opacity: .82; transform: scale(.96); }
.icon-btn__svg   { width: 40rpx; height: 40rpx; }

/* 搜索：一颗浅底胶囊，聚焦时描边跟主题色 */
.search {
  display: flex; flex-direction: row; align-items: center; gap: 14rpx;
  background: #fff; border: 2rpx solid transparent;
  border-radius: 22rpx; padding: 0 22rpx; height: 76rpx; margin: 0 4rpx;
  box-shadow: 0 4rpx 14rpx rgba(15, 23, 42, .05);
  transition: border-color .15s;
}
.search--on { border-color: rgba(77, 94, 219, .4); }
.search__icon-img { width: 32rpx; height: 32rpx; flex-shrink: 0; }
.search__input    { flex: 1; font-size: 27rpx; color: #16232b; height: 76rpx; }
.search__clear    { font-size: 26rpx; color: #869aa1; padding: 0 6rpx; }
.ph { color: #a9b3ba; }

.list        { flex: 1; height: 0; }
.list__inner { padding: 8rpx 24rpx 0; }

/* ── 快捷入口卡：两行合一张 ────────────────────────────── */
.quick {
  background: #fff; border-radius: 26rpx; overflow: hidden;
  box-shadow: 0 6rpx 22rpx rgba(15, 23, 42, .06);
  margin-bottom: 24rpx;
}
.quick__row {
  display: flex; flex-direction: row; align-items: center; gap: 20rpx;
  padding: 22rpx 26rpx 22rpx 22rpx;
  border-bottom: 1rpx solid #eef0f4;
}
.quick__row--last  { border-bottom: none; }
.quick__row--press { background: #f5f7fc; }

.quick__ic {
  position: relative; flex-shrink: 0;
  width: 82rpx; height: 82rpx; border-radius: 22rpx;
  display: flex; align-items: center; justify-content: center;
}
.quick__ic--new { background: linear-gradient(135deg, #ff6b8a 0%, #e11d48 100%);
                  box-shadow: 0 8rpx 18rpx rgba(225, 29, 72, .32); }
.quick__ic--add { background: linear-gradient(135deg, #6b7cf0 0%, #4d5edb 100%);
                  box-shadow: 0 8rpx 18rpx rgba(77, 94, 219, .32); }
.quick__ic-img { width: 40rpx; height: 40rpx; }
.quick__badge {
  position: absolute; top: -8rpx; right: -8rpx;
  min-width: 36rpx; height: 36rpx; padding: 0 10rpx; border-radius: 18rpx;
  background: #ef4444; border: 3rpx solid #fff;
  display: flex; align-items: center; justify-content: center;
}
.quick__badge-text { font-size: 20rpx; color: #fff; font-weight: 700; line-height: 1; }

.quick__mid  { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.quick__title{ font-size: 30rpx; font-weight: 600; color: #16232b; }
.quick__sub  { font-size: 23rpx; color: #869aa1;
               overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.quick__faces { display: flex; flex-direction: row; align-items: center; flex-shrink: 0; padding-right: 6rpx; }
.quick__face  { width: 48rpx; height: 48rpx; border-radius: 50%; background: #e7edee;
                border: 3rpx solid #fff; margin-left: -16rpx; }
.quick__face--lead { margin-left: 0; }
.quick__face--txt  { display: flex; align-items: center; justify-content: center; }
.quick__face-l     { font-size: 22rpx; font-weight: 600; color: #fff; }

.quick__arrow { font-size: 40rpx; color: #c8d0d3; margin-left: 4rpx; line-height: 1; }

/* ── 好友总数标签 ─────────────────────────────────────── */
.sec__label-wrap {
  display: flex; flex-direction: row; align-items: baseline; gap: 12rpx;
  padding: 6rpx 8rpx 18rpx;
}
.sec__label     { font-size: 27rpx; font-weight: 700; color: #16232b; }
.sec__label-num { font-size: 23rpx; color: #869aa1; font-weight: 500; }

/* ── 分组 ─────────────────────────────────────────────── */
.sec__head {
  position: sticky; top: 0; z-index: 2;
  display: flex; flex-direction: row; align-items: center; gap: 14rpx;
  /* backdrop 让分组头浮在列表上不那么突兀 */
  background: rgba(238, 242, 243, .92);
  /* #ifdef H5 */
  backdrop-filter: saturate(180%) blur(14rpx);
  /* #endif */
  padding: 14rpx 8rpx 14rpx;
  margin-bottom: 4rpx;
}
.sec__chip {
  width: 44rpx; height: 44rpx; border-radius: 50%;
  background: $brand-tint;
  display: flex; align-items: center; justify-content: center;
}
.sec__chip-txt {
  font-size: 22rpx; font-weight: 700; color: $brand-deep; line-height: 1;
}
.sec__head-name  { flex: 1; font-size: 25rpx; font-weight: 600; color: #16232b; }
.sec__head-count { font-size: 21rpx; color: #869aa1; }

.card {
  background: #fff; border-radius: 24rpx; overflow: hidden;
  box-shadow: 0 4rpx 18rpx rgba(15, 23, 42, .04);
  margin-bottom: 20rpx;
}
.card--sk { padding: 6rpx 0; }

.row {
  display: flex; flex-direction: row; align-items: center; gap: 22rpx;
  padding: 22rpx 30rpx 22rpx 24rpx;
  border-bottom: 1rpx solid #f0f2f5;
}
.row:last-child { border-bottom: none; }
.row--press     { background: #f5f7fc; }

.avatar {
  width: 88rpx; height: 88rpx; border-radius: 24rpx;
  background: #e7edee; flex-shrink: 0;
  box-shadow: 0 4rpx 12rpx rgba(15, 23, 42, .08);
}
.avatar--empty { display: flex; align-items: center; justify-content: center; }
.avatar__letter { font-size: 40rpx; font-weight: 700; color: #fff; }

.row__mid  { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.row__name {
  font-size: 30rpx; font-weight: 600; color: #16232b;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.row__hit  { color: $brand; background: $brand-tint; }
.row__bio  {
  font-size: 23rpx; color: #869aa1;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

/* 右侧文章数：主色数字 + 灰色单位，比原来的灰药丸更活 */
.row__count {
  display: flex; flex-direction: row; align-items: baseline; gap: 4rpx;
  flex-shrink: 0; padding: 6rpx 14rpx; border-radius: 999rpx;
  background: $brand-tint;
}
.row__count-num  { font-size: 24rpx; font-weight: 700; color: $brand-deep; line-height: 1; }
.row__count-unit { font-size: 20rpx; color: #7a8891; line-height: 1; }

/* ── 右侧 A-Z 索引条 ──────────────────────────────────── */
.index {
  position: fixed; right: 8rpx; top: 50%; transform: translateY(-50%);
  z-index: 20; display: flex; flex-direction: column; align-items: center;
  padding: 14rpx 6rpx; border-radius: 26rpx;
  background: rgba(255, 255, 255, .78);
  box-shadow: 0 4rpx 14rpx rgba(15, 23, 42, .06);
  transition: background .15s;
}
.index--on { background: #fff; }
.index__item { width: 40rpx; display: flex; align-items: center; justify-content: center; }
.index__text { font-size: 20rpx; font-weight: 600; color: #869aa1; line-height: 1; }
.index__text--on {
  color: #fff; background: $brand; width: 28rpx; height: 28rpx; border-radius: 14rpx;
  display: flex; align-items: center; justify-content: center; font-size: 18rpx;
}

.bubble {
  position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%);
  z-index: 21; width: 140rpx; height: 140rpx; border-radius: 34rpx;
  background: $brand;
  box-shadow: 0 12rpx 32rpx rgba(77, 94, 219, .4);
  display: flex; align-items: center; justify-content: center;
}
.bubble__text { font-size: 56rpx; font-weight: 700; color: #fff; }

/* ── 状态 / 空态 / 骨架 ───────────────────────────────── */
.state { padding: 120rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text     { font-size: 27rpx; color: #869aa1; text-align: center; line-height: 1.6; white-space: pre-line; }
.state__btn      { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: 99rpx; background: #fff; border: 1rpx solid #e2e9ea; }
.state__btn--press { background: #e9eff0; }
.state__btn-text { font-size: 26rpx; color: $brand; }

.tip { padding: 90rpx 0; text-align: center; }
.tip__text { font-size: 25rpx; color: #869aa1; }

.sk { position: relative; overflow: hidden; background: #eef1f4; border-radius: 8rpx; }
.sk::after {
  content: ""; position: absolute; inset: 0; transform: translateX(-100%);
  background: linear-gradient(90deg, rgba(255,255,255,0) 0, rgba(255,255,255,.55) 50%, rgba(255,255,255,0) 100%);
  animation: skShimmer 1.4s ease-in-out infinite;
}
@keyframes skShimmer { to { transform: translateX(100%); } }
.sk--avatar { width: 88rpx; height: 88rpx; border-radius: 24rpx; flex-shrink: 0; }
.sk--name   { width: 40%; height: 28rpx; margin-bottom: 12rpx; }
.sk--line   { width: 68%; height: 22rpx; }

.tabbar-space { height: calc(120rpx + env(safe-area-inset-bottom)); }
</style>
