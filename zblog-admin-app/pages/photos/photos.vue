<template>
  <view class="page">

    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">相册</text>
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="pick">
          <text class="nav-btn__plus">＋</text>
        </view>
      </view>

      <!-- 相册筛选 -->
      <scroll-view class="tabs" scroll-x v-if="albums.length">
        <view class="tabs__row">
          <view class="tab" :class="{ 'tab--active': !album }" @click="switchAlbum('')">
            <text class="tab__text" :class="{ 'tab__text--active': !album }">全部</text>
          </view>
          <view
            v-for="a in albums" :key="a"
            class="tab" :class="{ 'tab--active': album === a }"
            @click="switchAlbum(a)">
            <text class="tab__text" :class="{ 'tab__text--active': album === a }">{{ a }}</text>
          </view>
        </view>
      </scroll-view>
    </view>

    <scroll-view class="body" scroll-y refresher-enabled :refresher-triggered="refreshing" @refresherrefresh="onRefresh">
      <view class="body__inner">

        <view v-if="loading && !photos.length" class="state"><text class="state__text">加载中…</text></view>

        <view v-else-if="error" class="state">
          <image class="state__icon-img" :src="ic('alert')" mode="widthFix" />
          <text class="state__text">{{ error }}</text>
          <view class="state__btn" hover-class="state__btn--press" @click="load">
            <text class="state__btn-text">重试</text>
          </view>
        </view>

        <view v-else-if="!photos.length" class="state">
          <image class="state__icon-img" :src="ic('image')" mode="widthFix" />
          <text class="state__text">{{ album ? '这个相册还是空的' : '还没有照片，点右上角上传' }}</text>
        </view>

        <view v-else class="grid">
          <view
            v-for="(p, i) in photos" :key="p.id"
            class="cell"
            @click="preview(i)"
            @longpress="showActions(p)">
            <image class="cell__img" :src="fullUrl(p.thumbUrl || p.url)" mode="aspectFill" lazy-load />
            <view class="cell__bar">
              <!-- 没标题的文章配图用文章名顶上：正文里只有 UUID 地址，没有文件名可取 -->
              <text class="cell__title">{{ p.title || p.articleTitle || '未命名' }}</text>
              <!-- 来自文章的配图：标出文章名 + 作者 -->
              <!-- 标题已经用了文章名就只留作者，同一个名字不在卡片上写两遍 -->
              <text v-if="p.articleNumber" class="cell__article">📄 <text v-if="p.title">{{ p.articleTitle || '文章' }} · </text>{{ p.articleAuthorName }}</text>
              <text v-else-if="p.ownerName" class="cell__owner">✍ {{ p.ownerName }}</text>
            </view>
          </view>
        </view>

        <text v-if="photos.length" class="footer">— 共 {{ photos.length }} 张 —</text>
        <view style="height: 60rpx"></view>
      </view>
    </scroll-view>

    <!-- ── 编辑面板 ────────────────────────────────────── -->
    <view v-if="editing" class="mask" @click="close"></view>
    <view v-if="editing" class="sheet">
      <view class="sheet__head">
        <text class="sheet__cancel" @click="close">取消</text>
        <text class="sheet__title">编辑照片</text>
        <text class="sheet__save" @click="save">{{ saving ? '保存中' : '保存' }}</text>
      </view>

      <scroll-view class="sheet__body" scroll-y>
        <text class="label">标题</text>
        <input class="input" v-model="form.title" placeholder="选填" placeholder-class="ph">

        <text class="label">相册</text>
        <input class="input" v-model="form.album" placeholder="未分组" placeholder-class="ph">
        <view class="chips" v-if="albums.length">
          <view v-for="a in albums" :key="a" class="chip" @click="form.album = a">
            <text class="chip__text">{{ a }}</text>
          </view>
        </view>

        <text class="label">拍摄日期</text>
        <picker mode="date" :value="form.takenAt" @change="form.takenAt = $event.detail.value">
          <view class="input input--picker">
            <text class="input__value" :class="{ 'input__value--ph': !form.takenAt }">{{ form.takenAt || '选择日期' }}</text>
          </view>
        </picker>

        <text class="label">描述</text>
        <input class="input" v-model="form.description" placeholder="选填" placeholder-class="ph">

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
      photos: [],
      albums: [],
      album: '',
      loading: false,
      refreshing: false,
      saving: false,
      error: '',
      editing: false,
      // 图片管理：站长走 /api/admin/photos（看/管全站所有人的图），
      // 注册用户走 /api/me/photos（只自己空间的）。两边都不含个人资料图片。
      owner: false,
      statusBarHeight: 20,
      form: { id: null, title: '', album: '', description: '', takenAt: '', url: '' },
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

    /** 后端存的是 /uploads/... 相对地址，App 里必须补上服务器前缀 */
    fullUrl(url) {
      if (!url) return ''
      if (/^https?:\/\//i.test(url)) return url
      return getServer().replace(/\/$/, '') + url
    },

    async load() {
      this.loading = true
      this.error = ''
      try {
        const data = this.owner ? await api.listPhotos(this.album) : await api.listMyPhotos(this.album)
        this.photos = data.items || []
        this.albums = data.albums || []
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

    switchAlbum(a) {
      if (this.album === a) return
      this.album = a
      this.load()
    },

    preview(index) {
      // 全屏看图用中等预览图（1440px）而不是 2560px 原图，手机上打开快很多；
      // 老图没有预览图时 previewUrl 会等于 url，自动回退成原图。
      uni.previewImage({
        urls: this.photos.map((p) => this.fullUrl(p.previewUrl || p.url)),
        current: index,
      })
    },

    pick() {
      uni.chooseImage({
        count: 9,
        sizeType: ['compressed'],
        success: ({ tempFilePaths }) => this.upload(tempFilePaths),
      })
    },

    /** 逐张串行上传：并发几十张会把连接和后端一起打满，收益也不大 */
    async upload(paths) {
      let done = 0
      uni.showLoading({ title: `上传中 1/${paths.length}`, mask: true })

      for (const path of paths) {
        uni.showLoading({ title: `上传中 ${done + 1}/${paths.length}`, mask: true })
        try {
          // 当前正筛着某个相册时，新图直接进那个相册，符合直觉
          await (this.owner ? api.uploadPhoto(path, { album: this.album })
                            : api.uploadMyPhoto(path, { album: this.album }))
          done++
        } catch (e) {
          if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
        }
      }

      uni.hideLoading()
      if (done) uni.showToast({ title: `已上传 ${done} 张`, icon: 'none' })
      this.load()
    },

    showActions(p) {
      this.$refs.sheet.open(['编辑信息', '删除']).then((i) => {
        if (i === 0) this.openEdit(p)
        else if (i === 1) this.confirmDelete(p)
      })
    },

    openEdit(p) {
      this.form = {
        id: p.id,
        title: p.title || '',
        album: p.album || '',
        description: p.description || '',
        takenAt: (p.takenAt || '').slice(0, 10),
        url: p.url,
      }
      this.editing = true
    },

    close() {
      if (this.saving) return
      this.editing = false
    },

    async save() {
      if (this.saving) return
      this.saving = true

      try {
        await (this.owner ? api.updatePhoto : api.updateMyPhoto)(this.form.id, {
          url: this.form.url,
          title: (this.form.title || '').trim(),
          album: (this.form.album || '').trim(),
          description: (this.form.description || '').trim(),
          takenAt: this.form.takenAt || '',
        })
        this.editing = false
        uni.showToast({ title: '已保存', icon: 'none' })
        this.load()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally {
        this.saving = false
      }
    },

    confirmDelete(p) {
      uni.showModal({
        title: '删除照片',
        content: '确定从相册移除？文件本身还留在服务器上，已插进文章的图片不会裂。',
        confirmText: '删除',
        confirmColor: this.$tone('danger'),
        success: async ({ confirm }) => {
          if (!confirm) return
          try {
            await (this.owner ? api.deletePhoto(p.id) : api.deleteMyPhoto(p.id))
            uni.showToast({ title: '已删除', icon: 'none' })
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

.topbar {
  background: $surface; border-bottom: 1rpx solid $hairline;
  padding-left: 16rpx; padding-right: 16rpx; flex-shrink: 0;
}
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn {
  width: 68rpx; height: 68rpx; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
}
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.nav-btn__plus { font-size: 40rpx; color: $primary; line-height: 1; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: $ink; }

.tabs { white-space: nowrap; padding: 8rpx 0 18rpx; }
.tabs__row { display: flex; flex-direction: row; gap: 16rpx; }
.tab {
  padding: 10rpx 28rpx; border-radius: $radius-pill;
  background: $surface-2; border: 1rpx solid transparent;
}
.tab--active { background: rgba(var(--c-primary-rgb, 26, 26, 26), .1); border-color: rgba(var(--c-primary-rgb, 26, 26, 26), .3); }
.tab__text { font-size: 25rpx; color: $text-dim; }
.tab__text--active { color: $primary; font-weight: 600; }

.body { flex: 1; height: 0; }
/* QQ 风：整宽相册九宫格，两边不留空，方格随屏宽自适应 */
.body__inner { padding: 0; }

.grid { display: flex; flex-direction: row; flex-wrap: wrap; gap: 6rpx; }
.cell {
  width: calc((100% - 12rpx) / 3); aspect-ratio: 1;
  border-radius: 0; overflow: hidden;
  background: $avatar-empty;
  position: relative;
}
.cell__img { width: 100%; height: 100%; }
.cell__bar {
  position: absolute; left: 0; right: 0; bottom: 0;
  background: rgba(15, 23, 42, .55);
  padding: 8rpx 12rpx;
}
.cell__title {
  display: block;
  font-size: 20rpx; color: #fff;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.cell__owner {
  display: block;
  font-size: 18rpx; color: rgba(255, 255, 255, .8);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.cell__article {
  display: block;
  font-size: 18rpx; color: rgba(255, 255, 255, .85);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

.footer { display: block; text-align: center; font-size: 23rpx; color: $text-faint; padding: 28rpx 0 8rpx; }

.state { padding: 120rpx 40rpx; display: flex; flex-direction: column; align-items: center; gap: 20rpx; }
.state__icon-img { width: 96rpx; height: 96rpx; opacity: .9; }
.state__text { font-size: 27rpx; color: $text-faint; text-align: center; }
.state__btn { padding: 16rpx 44rpx; border-radius: $radius-pill; background: $surface; border: 1rpx solid $border; }
.state__btn--press { background: $surface-2; }
.state__btn-text { font-size: 26rpx; color: $primary; }

/* ── 编辑面板 ─────────────────────────────────────────── */
.mask { position: fixed; left: 0; right: 0; top: 0; bottom: 0; background: $scrim; z-index: 60; }
.sheet {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 61;
  background: $surface-elev;
  border-top-left-radius: 28rpx; border-top-right-radius: 28rpx;
  max-height: 82vh; display: flex; flex-direction: column;
  padding-bottom: env(safe-area-inset-bottom);
}
.sheet__head {
  display: flex; flex-direction: row; align-items: center;
  padding: 26rpx 30rpx; border-bottom: 1rpx solid $surface-2;
}
.sheet__title { flex: 1; text-align: center; font-size: 30rpx; font-weight: 600; color: $ink; }
.sheet__cancel { font-size: 27rpx; color: $text-dim; }
.sheet__save { font-size: 27rpx; color: $primary; font-weight: 600; }
.sheet__body { padding: 24rpx 30rpx; max-height: 66vh; }

.label { display: block; font-size: 24rpx; color: $text-dim; margin: 22rpx 0 10rpx; }
.input {
  background: $bg; border: 1rpx solid $border; border-radius: $radius-md;
  height: 82rpx; padding: 0 22rpx; font-size: 28rpx; color: $ink;
}
.input--picker { display: flex; flex-direction: row; align-items: center; }
.input__value { font-size: 28rpx; color: $ink; }
.input__value--ph { color: $text-faint; }
.ph { color: $text-faint; }

.chips { display: flex; flex-direction: row; flex-wrap: wrap; gap: 14rpx; margin-top: 14rpx; }
.chip { padding: 8rpx 22rpx; border-radius: $radius-pill; background: $surface-2; }
.chip__text { font-size: 23rpx; color: $text-dim; }
</style>
