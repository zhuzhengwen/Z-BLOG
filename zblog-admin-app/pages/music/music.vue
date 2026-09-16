<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">音乐管理</text>
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="add">
          <text class="nav-btn__plus">＋</text>
        </view>
      </view>
    </view>

    <scroll-view class="body" scroll-y refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh">
      <view class="body__inner">

        <!-- 自动播放开关 -->
        <view class="switch-card">
          <view class="switch-card__text">
            <text class="switch-card__title">打开即自动播放</text>
            <text class="switch-card__hint">博客 / 门户页面打开就开始放（访客手动暂停过则不再打扰）</text>
          </view>
          <switch :checked="autoplay" :color="$ink" @change="onAutoplay" />
        </view>

        <text class="group-label">歌单</text>

        <view v-if="loading && !tracks.length" class="state"><text class="state__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load">
            <text class="state__btn-text">重试</text>
          </view>
        </view>

        <view v-else-if="!tracks.length" class="state">
          <image class="state__icon-img" :src="ic('music')" mode="widthFix" />
          <text class="state__text">还没有歌曲，点右上角上传或加外链</text>
        </view>

        <view v-else class="list">
          <view v-for="(t, i) in tracks" :key="t.id" class="row" @longpress="showActions(t)">
            <view class="ord">
              <view class="ord__btn" :class="{ 'ord__btn--off': i === 0 }" @click.stop="move(i, -1)"><text class="ord__ic">▲</text></view>
              <text class="ord__num">{{ i + 1 }}</text>
              <view class="ord__btn" :class="{ 'ord__btn--off': i === tracks.length - 1 }" @click.stop="move(i, 1)"><text class="ord__ic">▼</text></view>
            </view>
            <view class="cover"><image class="cover__img" :src="ic('music', '#fff')" mode="widthFix" /></view>
            <view class="info">
              <view class="info__titlerow">
                <text class="info__title">{{ t.title || '未命名' }}</text>
                <text v-if="t.status && t.status !== 'approved'" class="badge" :class="'badge--' + t.status">{{ statusText(t.status) }}</text>
              </view>
              <text class="info__artist">{{ t.artist || '未知歌手' }}<text v-if="owner && t.owner"> · @{{ t.owner }}</text></text>
            </view>
            <text class="row__more" @click.stop="showActions(t)">⋮</text>
          </view>
        </view>

        <!-- ── 投稿审核（仅站长）───────────────────────────── -->
        <view v-if="owner" class="review-head">
          <text class="group-label">投稿审核</text>
          <text v-if="pending.length" class="review-count">{{ pending.length }}</text>
        </view>

        <view v-if="owner && !pending.length" class="state state--tight">
          <text class="state__text">没有待审核的投稿</text>
        </view>

        <view v-else-if="owner" class="list">
          <view v-for="t in pending" :key="t.id" class="row row--pending">
            <view class="cover"><image class="cover__img" :src="ic('music', '#fff')" mode="widthFix" /></view>
            <view class="info">
              <text class="info__title">{{ t.title || '未命名' }}</text>
              <text class="info__artist">{{ t.artist || '未知歌手' }} · 投稿人 @{{ t.owner || '未知' }}</text>
            </view>
            <view class="acts">
              <view class="pill pill--ok" hover-class="pill--press" @click="approve(t)"><text class="pill__text pill__text--ok">通过</text></view>
              <view class="pill" hover-class="pill--press" @click="reject(t)"><text class="pill__text pill__text--no">驳回</text></view>
            </view>
          </view>
        </view>

        <view style="height: 60rpx"></view>
      </view>
    </scroll-view>

    <!-- ── 编辑面板 ────────────────────────────────────── -->
    <view v-if="editing" class="mask" @click="close"></view>
    <view v-if="editing" class="sheet">
      <view class="sheet__head">
        <text class="sheet__cancel" @click="close">取消</text>
        <text class="sheet__title">{{ form.id ? '编辑歌曲' : '加外链音乐' }}</text>
        <text class="sheet__save" @click="save">{{ saving ? '保存中' : '保存' }}</text>
      </view>
      <scroll-view class="sheet__body" scroll-y>
        <text class="label">歌名</text>
        <input class="input" v-model="form.title" placeholder="选填" placeholder-class="ph">
        <text class="label">歌手</text>
        <input class="input" v-model="form.artist" placeholder="选填" placeholder-class="ph">
        <text class="label">封面图地址</text>
        <input class="input" v-model="form.cover" placeholder="选填，/uploads/… 或 https://…" placeholder-class="ph">
        <text class="label">音频地址</text>
        <input class="input" v-model="form.url" placeholder="https://…/song.mp3" placeholder-class="ph">
        <view style="height: 40rpx"></view>
      </scroll-view>
    </view>

    <action-sheet ref="sheet" />
  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'
import { iconUri } from '../../utils/icons.js'

export default {
  data() {
    return {
      tracks: [],
      pending: [],
      autoplay: true,
      loading: false,
      refreshing: false,
      saving: false,
      error: '',
      editing: false,
      // 站长走 /api/admin/music（看/管全站所有人的歌 + 审核队列），
      // 注册用户走 /api/me/music（只管自己空间的歌，无审核队列）。onLoad 里定。
      owner: false,
      statusBarHeight: 20,
      form: { id: null, title: '', artist: '', cover: '', url: '' },
    }
  },
  async onLoad() {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    try {
      const who = await api.whoami()
      this.owner = !!(who && who.user && who.user.owner)
    } catch (e) { this.owner = false }
    this.load()
  },
  methods: {
    ic(name, color) { return iconUri(name, color || this.$tone('mute')) },
    back() { uni.navigateBack() },
    statusText(s) { return s === 'pending' ? '待审核' : s === 'rejected' ? '已驳回' : '' },

    async load() {
      this.loading = true
      this.error = ''
      try {
        const data = this.owner ? await api.listMusic() : await api.listMyMusic()
        this.tracks = data.items || []
        this.autoplay = data.autoplay !== false
        // 审核队列只有站长有；注册用户没有，别去打那个 403 的接口
        if (this.owner) {
          try { this.pending = await api.pendingMusic() } catch (e) { this.pending = [] }
        } else {
          this.pending = []
        }
      } catch (e) {
        if (e.message !== '登录已失效') this.error = e.message
      } finally {
        this.loading = this.refreshing = false
      }
    },

    onRefresh() {
      this.refreshing = true
      this.load()
    },

    onAutoplay(e) {
      const on = e.detail.value
      ;(this.owner ? api.setMusicAutoplay(on) : api.setMyMusicAutoplay(on))
        .then(() => { this.autoplay = on })
        .catch((err) => {
          if (err.message !== '登录已失效') uni.showToast({ title: err.message, icon: 'none' })
        })
    },

    // ── 新增 ─────────────────────────────────────────────
    //
    // 手机上传音频是老大难：uni.chooseFile 在原生 App（app-plus）里不支持，
    // 手机系统也不给混合应用一个通用的「音乐文件」选择器。真正稳的两条路：
    //   1) 用手机浏览器打开网页后台上传——那里的 <input type=file accept=audio>
    //      会调起系统文件/音乐选择器，安卓 iOS 都行；
    //   2) 粘贴歌曲直链。
    // 只有 H5（手机浏览器里跑的这套）才提供「选文件」。
    add() {
      // #ifdef APP-PLUS
      this.$refs.sheet.open(['粘贴链接添加', '在手机浏览器里上传']).then((i) => {
        if (i === 0) this.openLink()
        else if (i === 1) this.openWebUpload()
      })
      return
      // #endif
      // H5：浏览器里能直接选文件
      this.$refs.sheet.open(['选择音频文件', '粘贴链接添加']).then((i) => {
        if (i === 0) this.pickFile()
        else if (i === 1) this.openLink()
      })
    },

    /** 原生 App 里点这个，跳系统浏览器打开网页后台去上传 */
    openWebUpload() {
      const url = getServer().replace(/\/$/, '') + '/admin#music'
      // #ifdef APP-PLUS
      if (typeof plus !== 'undefined' && plus.runtime) {
        plus.runtime.openURL(url)
        return
      }
      // #endif
      uni.setClipboardData({ data: url })
      uni.showToast({ title: '后台地址已复制，去浏览器打开', icon: 'none', duration: 2500 })
    },

    pickFile() {
      // 只在 H5（手机/电脑浏览器）里可用
      if (typeof uni.chooseFile !== 'function') {
        uni.showToast({ title: '此环境不支持选文件，请用链接或浏览器上传', icon: 'none', duration: 2800 })
        return
      }
      uni.chooseFile({
        count: 1,
        type: 'all',
        extension: ['.mp3', '.m4a', '.aac', '.ogg', '.wav', '.flac', '.opus'],
        success: ({ tempFilePaths, tempFiles }) => {
          const path = (tempFilePaths && tempFilePaths[0]) || ''
          if (!path) return
          const name = (tempFiles && tempFiles[0] && tempFiles[0].name) || ''
          this.upload(path, name.replace(/\.[^.]+$/, ''))
        },
        fail: () => { /* 用户取消，不提示 */ },
      })
    },

    async upload(path, title) {
      uni.showLoading({ title: '上传中…', mask: true })
      try {
        await (this.owner ? api.uploadMusic(path, { title: title || '' })
                          : api.uploadMusicMe(path, { title: title || '' }))
        uni.hideLoading()
        uni.showToast({ title: '已上传', icon: 'none' })
        this.load()
      } catch (e) {
        uni.hideLoading()
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },

    openLink() {
      this.form = { id: null, title: '', artist: '', cover: '', url: '' }
      this.editing = true
    },

    // ── 排序 ─────────────────────────────────────────────
    move(i, dir) {
      const to = i + dir
      if (to < 0 || to >= this.tracks.length) return
      const arr = this.tracks.slice()
      const t = arr[i]; arr[i] = arr[to]; arr[to] = t
      this.tracks = arr   // 本地先动，界面立刻响应
      ;(this.owner ? api.reorderMusic(arr.map((x) => x.id))
                   : api.reorderMyMusic(arr.map((x) => x.id))).catch((err) => {
        if (err.message !== '登录已失效') uni.showToast({ title: err.message, icon: 'none' })
        this.load()   // 落库失败就拉回真实顺序
      })
    },

    // ── 编辑 / 删除 ──────────────────────────────────────
    showActions(t) {
      this.$refs.sheet.open(['编辑信息', '删除']).then((i) => {
        if (i === 0) this.openEdit(t)
        else if (i === 1) this.confirmDelete(t)
      })
    },

    openEdit(t) {
      this.form = { id: t.id, title: t.title || '', artist: t.artist || '', cover: t.cover || '', url: t.url }
      this.editing = true
    },

    close() {
      if (this.saving) return
      this.editing = false
    },

    async save() {
      if (this.saving) return
      const payload = {
        title: (this.form.title || '').trim(),
        artist: (this.form.artist || '').trim(),
        cover: (this.form.cover || '').trim(),
        url: (this.form.url || '').trim(),
      }
      if (!this.form.id && !payload.url) {
        uni.showToast({ title: '音频地址不能为空', icon: 'none' })
        return
      }
      this.saving = true
      try {
        if (this.form.id) await (this.owner ? api.updateMusic(this.form.id, payload) : api.updateMyMusic(this.form.id, payload))
        else await (this.owner ? api.createMusic(payload) : api.createMyMusic(payload))
        this.editing = false
        uni.showToast({ title: '已保存', icon: 'none' })
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally {
        this.saving = false
      }
    },

    confirmDelete(t) {
      uni.showModal({
        title: '删除歌曲',
        content: '确定从歌单移除？文件本身还留在服务器上。',
        confirmText: '删除',
        confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            await (this.owner ? api.deleteMusic(t.id) : api.deleteMyMusic(t.id))
            uni.showToast({ title: '已删除', icon: 'none' })
            this.load()
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none' })
          }
        },
      })
    },

    // ── 审核 ─────────────────────────────────────────────
    async approve(t) {
      try {
        await api.approveMusic(t.id)
        uni.showToast({ title: '已通过', icon: 'none' })
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none' })
      }
    },

    reject(t) {
      uni.showModal({
        title: '驳回投稿', content: '驳回这条投稿？', confirmText: '驳回', confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            await api.rejectMusic(t.id)
            uni.showToast({ title: '已驳回', icon: 'none' })
            this.load()
          } catch (e) {
            if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none' })
          }
        },
      })
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: $bg; }

.topbar { background: $surface; border-bottom: 1rpx solid $hairline; padding-left: 16rpx; padding-right: 16rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.nav-btn__plus { font-size: 40rpx; color: $primary; line-height: 1; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: $ink; }

.body { flex: 1; height: 0; }
/* QQ 风：整宽，两边不留空 */
.body__inner { padding: 0; }

.switch-card {
  display: flex; flex-direction: row; align-items: center;
  background: $surface; border: 1rpx solid $border; border-radius: $radius-md;
  padding: 22rpx 24rpx;
}
.switch-card__text { flex: 1; padding-right: 16rpx; }
.switch-card__title { display: block; font-size: 29rpx; color: $ink; font-weight: 600; }
.switch-card__hint { display: block; font-size: 22rpx; color: $text-faint; margin-top: 6rpx; line-height: 1.4; }

.group-label { display: block; font-size: 24rpx; color: $text-faint; margin: 30rpx 0 12rpx; padding-left: 6rpx; }

.list { display: flex; flex-direction: column; gap: 14rpx; }
/* QQ 风：整宽白条，两边不留空；上下留 1rpx 线，pending 仍能用虚线表达 */
.row {
  display: flex; flex-direction: row; align-items: center;
  background: $surface; border: 1rpx solid $hairline; border-left: none; border-right: none;
  border-radius: 0; margin-bottom: 8rpx;
  padding: 18rpx 32rpx;
}
.row--pending { border-color: $text-mute; border-style: dashed; }

.ord { display: flex; flex-direction: column; align-items: center; width: 56rpx; flex-shrink: 0; }
.ord__btn { width: 48rpx; height: 34rpx; display: flex; align-items: center; justify-content: center; }
.ord__btn--off { opacity: .28; }
.ord__ic { font-size: 22rpx; color: $primary; line-height: 1; }
.ord__num { font-size: 22rpx; color: $text-faint; line-height: 1; margin: 2rpx 0; }

.cover {
  width: 76rpx; height: 76rpx; border-radius: $radius-sm; flex-shrink: 0;
  margin: 0 18rpx 0 6rpx;
  background: linear-gradient(135deg, $primary, #0e6a74);
  display: flex; align-items: center; justify-content: center;
}
.cover__img { width: 38rpx; height: 38rpx; }

.info { flex: 1; min-width: 0; }
.info__titlerow { display: flex; flex-direction: row; align-items: center; }
.info__title { font-size: 29rpx; color: $ink; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.info__artist { display: block; font-size: 23rpx; color: $text-faint; margin-top: 6rpx; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.badge { font-size: 19rpx; padding: 3rpx 12rpx; border-radius: $radius-pill; margin-left: 12rpx; flex-shrink: 0; }
.badge--pending { background: rgba(217, 119, 6, .12); color: $warn; }
.badge--rejected { background: rgba(225, 29, 72, .1); color: #e11d48; }

.row__more { padding: 0 6rpx 0 16rpx; font-size: 40rpx; color: $text-faint; line-height: 1; }

.review-head { display: flex; flex-direction: row; align-items: center; }
.review-count {
  font-size: 20rpx; color: $warn; background: rgba(217, 119, 6, .12);
  border-radius: $radius-pill; padding: 2rpx 14rpx; margin: 30rpx 0 12rpx 12rpx;
}

.acts { display: flex; flex-direction: row; align-items: center; gap: 12rpx; flex-shrink: 0; }
.pill { padding: 12rpx 26rpx; border-radius: $radius-pill; background: $bg; border: 1rpx solid $border; }
.pill--ok { background: $primary; border-color: $primary; }
.pill--press { opacity: .8; }
.pill__text { font-size: 24rpx; }
.pill__text--ok { color: $on-primary; }
.pill__text--no { color: $text-dim; }

.state { padding: 90rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 20rpx; }
.state--tight { padding: 44rpx 40rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: $text-faint; text-align: center; }
.state__btn { padding: 16rpx 44rpx; border-radius: $radius-pill; background: $surface; border: 1rpx solid $border; }
.state__btn--press { background: $surface-2; }
.state__btn-text { font-size: 26rpx; color: $primary; }

/* ── 编辑面板 ─────────────────────────────────────────── */
.mask { position: fixed; left: 0; right: 0; top: 0; bottom: 0; background: $scrim; z-index: 60; }
.sheet {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 61; background: $surface-elev;
  border-top-left-radius: 28rpx; border-top-right-radius: 28rpx;
  max-height: 82vh; display: flex; flex-direction: column;
  padding-bottom: env(safe-area-inset-bottom);
}
.sheet__head { display: flex; flex-direction: row; align-items: center; padding: 26rpx 30rpx; border-bottom: 1rpx solid $hairline; }
.sheet__title { flex: 1; text-align: center; font-size: 30rpx; font-weight: 600; color: $ink; }
.sheet__cancel { font-size: 27rpx; color: $text-dim; }
.sheet__save { font-size: 27rpx; color: $primary; font-weight: 600; }
.sheet__body { padding: 24rpx 30rpx; max-height: 66vh; }

.label { display: block; font-size: 24rpx; color: $text-dim; margin: 22rpx 0 10rpx; }
.input { background: $bg; border: 1rpx solid $border; border-radius: $radius-md; height: 82rpx; padding: 0 22rpx; font-size: 28rpx; color: $ink; }
.ph { color: $text-faint; }
</style>
