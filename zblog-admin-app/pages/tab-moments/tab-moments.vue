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
            <view v-else class="cover__me-avatar cover__me-avatar--empty" :style="{ background: avatarBg(me.login) }" hover-class="cover__me-avatar--press"
              :hover-stay-time="60" @click="openMe">
              <text class="cover__me-letter">{{ initial(me.name || me.login) }}</text>
            </view>
          </view>

        </view>

        <!-- 头像下的白色续接面：托住上探的头像，左侧放个性签名（没有就给句占位，避免大片空白）。 -->
        <view class="headtail">
          <text class="headtail__sign" :class="{ 'headtail__sign--empty': !me.bio }">{{ me.bio || '这个人很懒，什么签名都没留下~' }}</text>
        </view>

        <!-- 站点公告：挂着的最新一条，站长发、所有人看得见。
             关掉的按 id 记在本地，站长发新的一条还会再出现 -->
        <view v-if="announce" class="announce">
          <image class="announce__ico" :src="ic('bell', $tone('primary'))" mode="widthFix" />
          <view class="announce__main">
            <text class="announce__title">{{ announce.title }}</text>
            <text v-if="announce.body" class="announce__body">{{ announce.body }}</text>
          </view>
          <text class="announce__x" @click="dismissAnnounce">×</text>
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
          <moment-card v-for="m in moments" :key="m.authorLogin + '-' + m.number"
            :m="m" :me-login="me.login"
            @open="openPost" @open-author="openAuthor" @deleted="onDeleted" />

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
import { getServer, getLogin } from '../../utils/auth.js'
import { startNotify } from '../../utils/notify.js'
import { iconUri } from '../../utils/icons.js'
import { avatarBg, initialOf } from '../../utils/avatar.js'

const PER_PAGE = 20
/** 读者关掉的那条公告 id 记在这儿，站长发新的一条会再显示 */
const ANNOUNCE_KEY = 'zblog.announce.dismissed'

export default {
  data() {
    return {
      me: { login: '', name: '', avatarUrl: '', coverUrl: '', bio: '' },
      drawerOpen: false,
      moments: [], page: 1, hasMore: true,
      loading: false, loadingMore: false, refreshing: false, error: '', statusBarHeight: 20,
      uploadingCover: false,
      announce: null,
    }
  },
  onLoad() { this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20 },
  onShow() {
    startNotify()
    // 先同步拿到登录名，isMine 立刻可判（三个点不用等资料接口回来）
    if (!this.me.login) this.me.login = getLogin()
    this.fetchMe()
    this.fetchAnnounce()
    this.load()
  },
  methods: {
    avatarBg,
    ic(name, color) { return iconUri(name, color || this.$tone('mute')) },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },

    /** moment-card 删除成功后回调：从列表里就地抹掉，不必整页刷新 */
    onDeleted(m) {
      this.moments = this.moments.filter((x) => !(x.authorLogin === m.authorLogin && x.number === m.number))
    },

    // ── 站点公告 ────────────────────────────────────────
    //
    // 拿挂着的最新一条。关掉的按 id 记在本地 —— 记「关过哪一条」而不是
    // 「关过」，站长发了新的还会再出现，同一条关掉就不再烦人。
    // 请求失败 / 没有公告 / 这条关过，三种情况都是不显示，不打扰也不报错。
    async fetchAnnounce() {
      try {
        const data = await api.latestAnnouncement()
        const a = data && data.announcement
        if (!a || !a.title) { this.announce = null; return }
        this.announce = String(uni.getStorageSync(ANNOUNCE_KEY) || '') === String(a.id) ? null : a
      } catch (e) {
        this.announce = null
      }
    },
    dismissAnnounce() {
      if (this.announce) {
        try { uni.setStorageSync(ANNOUNCE_KEY, String(this.announce.id)) } catch (e) {}
      }
      this.announce = null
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
            // addToAlbum:false —— 背景墙不是相册照片，别顺手往相册里塞一条（否则相册出现重复图）
            const data = await api.uploadImageMe(tempFilePaths[0], { addToAlbum: false })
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
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: $bg; }

.list { flex: 1; height: 0; }
.list__inner { padding: 0; }

/* ── 背景墙 ────────────────────────────────────────────── */
.cover {
  position: relative;
  width: 100%; height: 500rpx;
  overflow: visible;
  /* 头像上探由下面白色的 .headtail 托住，这里不再留灰底 margin */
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
  padding: 10rpx 22rpx; border-radius: $radius-pill;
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

/* 头像下的白色续接面：左侧放签名、右侧空出给上探的头像。
   高度只够干净托住头像，签名纵向居中，不留大片空白；封面到列表之间全程白底、不露灰。 */
.headtail {
  background: $surface;
  min-height: 104rpx;
  display: flex; flex-direction: row; align-items: center;
  padding: 16rpx 200rpx 16rpx 40rpx; /* 右侧 200rpx 让位给上探的头像 */
  margin-bottom: 8rpx;               /* 和下面第一张卡留一道 8rpx 浅缝，跟卡与卡一致 */
}
.headtail__sign {
  flex: 1; min-width: 0; text-align: left;
  font-size: 25rpx; color: $text-dim; line-height: 1.5;
  overflow: hidden;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
}
.headtail__sign--empty { color: $text-faint; }

/* ── 站点公告卡 ─────────────────────────────────────────
   夹在签名条和第一张动态之间：顺路看见，不挡操作。左侧一道主色竖条把它
   和下面那些动态卡区分开 —— 它不是谁发的动态，是站点的通知。 */
.announce {
  background: $surface;
  display: flex; flex-direction: row; align-items: flex-start;
  padding: 22rpx 24rpx 22rpx 28rpx;
  margin-bottom: 8rpx;
  border-left: 6rpx solid $primary;
}
.announce__ico { width: 32rpx; height: 32rpx; flex-shrink: 0; margin: 2rpx 16rpx 0 0; }
.announce__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.announce__title { font-size: 27rpx; font-weight: 600; color: $ink; }
.announce__body {
  font-size: 24rpx; color: $text-dim; line-height: 1.55;
  overflow: hidden;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical;
}
.announce__x {
  flex-shrink: 0; width: 48rpx; height: 48rpx; margin: -6rpx -8rpx 0 8rpx;
  text-align: center; line-height: 48rpx;
  font-size: 34rpx; color: $text-mute;
}
.cover__me-avatar {
  width: 140rpx; height: 140rpx; border-radius: $radius-lg;
  background: $avatar-empty; flex-shrink: 0;
  border: 4rpx solid $surface;
  box-shadow: 0 4rpx 20rpx rgba(0,0,0,.15);
}
.cover__me-avatar--empty {
  display: flex; align-items: center; justify-content: center;
}
.cover__me-avatar--press { opacity: .8; }
.cover__me-letter { font-size: 56rpx; font-weight: 700; color: #fff; }

/* ── 骨架卡片（真卡片已抽成 moment-card 组件）──────────── */
.card {
  background: $surface; border: none; border-radius: 0;
  margin: 0 0 8rpx; padding: 26rpx 32rpx; overflow: hidden;
}
.card__head { display: flex; flex-direction: row; align-items: center; gap: 16rpx; }

.footer { padding: 24rpx 0 8rpx; text-align: center; }
.footer__text { font-size: 23rpx; color: $text-faint; }

.state { padding: 100rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 24rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: $text-faint; text-align: center; line-height: 1.6; }
.state__btn { margin-top: 10rpx; padding: 16rpx 44rpx; border-radius: $radius-pill; background: $surface; border: 1rpx solid $border; }
.state__btn--press { background: $surface-2; }
.state__btn-text { font-size: 26rpx; color: $primary; }

.sk { position: relative; overflow: hidden; background: $skeleton; border-radius: $radius-xs; }
.sk::after { content: ""; position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  transform: translateX(-100%);
  background: linear-gradient(90deg, transparent 0, $sheen 50%, transparent 100%);
  animation: skShimmer 1.4s ease-in-out infinite; }
@keyframes skShimmer { to { transform: translateX(100%); } }
.sk--avatar { width: 72rpx; height: 72rpx; border-radius: $radius-md; }
.sk--name { width: 30%; height: 26rpx; align-self: center; }
.sk--title { width: 70%; height: 30rpx; margin: 20rpx 0 14rpx; }
.sk--line { width: 100%; height: 22rpx; }

.tabbar-space { height: calc(120rpx + env(safe-area-inset-bottom)); }
</style>
