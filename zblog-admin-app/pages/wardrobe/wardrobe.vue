<template>
  <view class="page" :style="{ paddingTop: statusBarHeight + 'px' }">
    <view class="shell">
      <view class="header">
        <button class="back plain" aria-label="返回" @click="back">‹</button>
        <text class="title">家庭衣橱</text>
        <!-- 刷新改成下拉（见 pages.json 的 enablePullDownRefresh）：
             手机上该用的手势就是下拉，顶栏不必常驻一个按钮占位置 -->
        <text v-if="loading && ready" class="muted refresh">刷新中…</text>
      </view>

      <text v-if="error" class="notice" role="alert">{{ error }}</text>
      <button v-if="loadFailed" class="secondary" :disabled="loading" @click="load">重试</button>
      <text v-if="!ready && !loadFailed" class="muted">正在打开衣橱…</text>
      <view v-if="ready && !joined" class="panel onboarding">
        <text class="heading">{{ membership ? '你有一条家庭邀请' : '创建或加入家庭' }}</text>
        <text class="muted">家庭成员可以一起查看衣物和搭配。</text>
        <button class="primary" @click="openFamily">前往家庭物品</button>
      </view>

      <template v-if="ready && joined">
        <view v-if="!form" class="tabs">
          <button :class="{ selected: tab === 'garments' }" @click="selectTab('garments')">衣物</button>
          <button :class="{ selected: tab === 'outfits' }" @click="selectTab('outfits')">穿搭</button>
        </view>

        <view v-if="form && formType === 'garment'" class="panel">
          <text class="heading">{{ form.id ? '编辑衣物' : '添加衣物' }}</text>
          <view class="photo-editor">
            <wardrobe-photo :photo-id="form.removePhoto || form.localPhoto ? null : form.photoId"
              :preview="form.localPhoto" />
            <view>
              <button class="secondary" :disabled="busy" @click="choosePhoto">
                {{ form.localPhoto || (form.photoId && !form.removePhoto) ? '更换照片' : '拍照或选图' }}
              </button>
              <button v-if="form.localPhoto || (form.photoId && !form.removePhoto)" class="plain"
                :disabled="busy" @click="removePhoto">移除照片</button>
            </view>
          </view>
          <input v-model="form.name" class="input" maxlength="80" placeholder="衣物名称，例如白色衬衫" aria-label="衣物名称">
          <picker :range="categories" :value="Math.max(0, categories.indexOf(form.category))"
            @change="form.category = categories[Number($event.detail.value)]">
            <view class="field"><text>分类</text><text>{{ form.category }} ›</text></view>
          </picker>
          <picker :range="owners" range-key="displayName" :value="Math.max(0, owners.findIndex(owner => owner.id === form.ownerMemberId))"
            @change="form.ownerMemberId = owners[Number($event.detail.value)].id">
            <view class="field"><text>归属</text><text>{{ ownerName(form.ownerMemberId) }} ›</text></view>
          </picker>
          <textarea v-model="form.notes" class="input notes" maxlength="400" placeholder="备注，可记尺码、颜色或收纳位置" aria-label="衣物备注" />
          <view v-if="form.id" class="form-actions">
            <button class="danger plain" :disabled="busy" @click="remove('garment', form.id)">删除衣物</button>
          </view>
          <view class="form-actions">
            <button class="plain" :disabled="busy" @click="closeForm">取消</button>
            <button class="primary" :disabled="busy || !form.name.trim()" @click="saveGarment">{{ busy ? '保存中…' : '保存衣物' }}</button>
          </view>
        </view>

        <view v-if="form && formType === 'outfit'" class="panel">
          <text class="heading">{{ form.id ? '编辑穿搭' : '搭配一套' }}</text>
          <input v-model="form.name" class="input" maxlength="80" placeholder="搭配名称，例如周五通勤" aria-label="搭配名称">
          <!-- 季节和场合是挑衣服时真正会用来筛的两个维度：天冷了找冬天的、
               见客户找正式的。只有名称和备注时，存多了就只剩一串名字。 -->
          <view class="chip-row">
            <button v-for="option in seasons" :key="option" class="chip plain"
              :class="{ selected: form.season === option }" :disabled="busy"
              @click="form.season = form.season === option ? '' : option">{{ option }}</button>
          </view>
          <input v-model="form.occasion" class="input" maxlength="24" placeholder="场合，例如通勤、遛娃、见客户（选填）" aria-label="场合">
          <textarea v-model="form.notes" class="input notes" maxlength="400" placeholder="搭配备注（选填）" aria-label="搭配备注" />
        </view>

        <view v-if="(!form && tab === 'garments') || formType === 'outfit'" :class="{ 'picking': formType === 'outfit' }">
          <view class="section-head">
            <text class="heading">{{ formType === 'outfit' ? '从衣橱选衣物' : '衣物' }}<text class="count"> {{ filteredGarments.length }} 件</text></text>
            <button v-if="!form" class="primary" :disabled="busy" @click="openGarment()">＋ 添加衣物</button>
          </view>
          <input v-model="search" class="input" placeholder="搜索衣物" aria-label="搜索衣物">
          <view class="filters">
            <picker :range="['全部分类', ...categories]" :value="Math.max(0, categories.indexOf(category) + 1)"
              @change="category = categories[Number($event.detail.value) - 1] || ''">
              <view class="filter">{{ category || '全部分类' }} ▾</view>
            </picker>
            <picker :range="ownerFilters" range-key="displayName" :value="Math.max(0, ownerFilters.findIndex(item => item.id === ownerFilter))"
              @change="ownerFilter = ownerFilters[Number($event.detail.value)].id">
              <view class="filter">{{ ownerFilter === 'all' ? '全部成员' : ownerName(ownerFilter) }} ▾</view>
            </picker>
          </view>
          <view v-if="visibleGarments.length" class="garment-grid">
            <button v-for="piece in visibleGarments" :key="piece.id" class="tile"
              :class="{ checked: formType === 'outfit' && form.garmentIds.includes(piece.id) }"
              :disabled="busy" @click="pickGarment(piece)">
              <wardrobe-photo :photo-id="piece.photoId" />
              <text class="tile-name">{{ piece.name }}</text>
              <text class="muted">{{ piece.category }} · {{ ownerName(piece.ownerMemberId) }}</text>
              <text v-if="formType === 'outfit'" class="pick-state">{{ form.garmentIds.includes(piece.id) ? '✓ 已选' : '＋ 选入' }}</text>
            </button>
          </view>
          <text v-else class="empty">{{ garments.length ? '没有符合条件的衣物' : '还没有衣物，可以先添加一件。' }}</text>
          <button v-if="visibleGarments.length < filteredGarments.length" class="plain more" @click="garmentLimit += 24">加载更多衣物</button>
        </view>

        <!-- 吸底的选中条 + 操作。
             原来选中项被插在页面顶部的表单里：点中一件，下面的网格整体下移，
             紧接着的第二次点击就落到了别的衣物上。把它挪到底部之后，
             网格的位置不再随选择变化，连点几件都不会点错；顺带也不用为了
             看「我选了什么」一路滚回顶部。 -->
        <view v-if="form && formType === 'outfit'" class="composer">
          <scroll-view v-if="selectedPieces.length" class="composer-strip" scroll-x>
            <button v-for="piece in selectedPieces" :key="piece.id" class="piece plain" :disabled="busy" @click="togglePiece(piece.id)">
              <wardrobe-photo :photo-id="piece.photoId" /><text>{{ piece.name }} ×</text>
            </button>
          </scroll-view>
          <text class="composer-hint">{{ composerHint }}</text>
          <view class="composer-actions">
            <button v-if="form.id" class="plain danger" :disabled="busy" @click="remove('outfit', form.id)">删除</button>
            <button class="plain" :disabled="busy" @click="closeForm">取消</button>
            <button class="primary" :disabled="busy || !canSaveOutfit"
              @click="saveOutfit">{{ busy ? '保存中…' : '保存穿搭' }}</button>
          </view>
        </view>

        <view v-if="!form && tab === 'outfits'">
          <view class="section-head">
            <text class="heading">穿搭<text class="count"> {{ visibleOutfits.length }} 套</text></text>
            <button class="primary" :disabled="!garments.length || busy" @click="openOutfit()">＋ 搭配一套</button>
          </view>
          <!-- 按季节筛：挑今天穿什么时，先把不合季的那一半排除掉最省事 -->
          <view v-if="outfits.length > 1" class="chip-row">
            <button class="chip plain" :class="{ selected: !seasonFilter }" @click="seasonFilter = ''">全部</button>
            <button v-for="option in usedSeasons" :key="option" class="chip plain"
              :class="{ selected: seasonFilter === option }" @click="seasonFilter = seasonFilter === option ? '' : option">{{ option }}</button>
          </view>
          <text v-if="!outfits.length" class="empty">{{ garments.length ? '还没有穿搭，选几件衣物搭一套吧。' : '先在衣橱添加衣物，再组合穿搭。' }}</text>
          <text v-else-if="!visibleOutfits.length" class="empty">没有这个季节的穿搭</text>
          <view v-for="outfit in visibleOutfits.slice(0, outfitLimit)" :key="outfit.id" class="outfit">
            <button class="outfit-main plain" @click="openOutfit(outfit)">
              <text class="tile-name">{{ outfit.name }} ›</text>
              <text class="muted">{{ outfit.garmentIds.length }} 件衣物{{ outfitMeta(outfit) }}</text>
              <view class="outfit-photos">
                <wardrobe-photo v-for="piece in pieces(outfit.garmentIds).slice(0, 4)" :key="piece.id" :photo-id="piece.photoId" />
              </view>
              <text v-if="outfit.notes" class="muted">{{ outfit.notes }}</text>
            </button>
            <button class="plain worn" :disabled="busy" @click="markWorn(outfit)">
              {{ outfit.lastWornOn === today ? '✓ 今天穿了' : '今天穿了这套' }}
            </button>
          </view>
          <button v-if="visibleOutfits.length > outfitLimit" class="plain more" @click="outfitLimit += 12">加载更多穿搭</button>
        </view>
      </template>
    </view>
  </view>
</template>

<script>
import { isLoggedIn } from '../../utils/auth.js'
import api from '../../utils/wardrobe.js'

export default {
  data() {
    return {
      statusBarHeight: 0, tab: 'garments', membership: null, members: [], categories: [], garments: [], outfits: [],
      ready: false, loading: false, busy: false, error: '', loadFailed: false, loadVersion: 0,
      search: '', category: '', ownerFilter: 'all', garmentLimit: 24, outfitLimit: 12,
      form: null, formType: '',
      seasons: ['春秋', '夏', '冬', '四季'], seasonFilter: '',
    }
  },
  computed: {
    joined() { return this.membership && this.membership.status === 'active' },
    today() { const d = new Date(); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) },
    /** 只列实际用过的季节，没人填过就不显示这排筛选 */
    usedSeasons() { return this.seasons.filter(s => this.outfits.some(o => o.season === s)) },
    visibleOutfits() { return this.seasonFilter ? this.outfits.filter(o => o.season === this.seasonFilter) : this.outfits },
    canSaveOutfit() { return this.formType === 'outfit' && !!this.form.name.trim() && this.selectedPieces.length > 0 },
    /** 保存按钮为什么点不了，直接说出来，别让人对着一个灰字猜 */
    composerHint() {
      if (this.formType !== 'outfit') return ''
      if (!this.selectedPieces.length) return '在下面点几件衣物选进这套搭配'
      if (!this.form.name.trim()) return '已选 ' + this.selectedPieces.length + ' 件 · 还差一个搭配名称'
      return '已选 ' + this.selectedPieces.length + ' 件 · 再点一件可取消'
    },
    owners() { return [{ id: null, displayName: '全家共用' }, ...this.members] },
    ownerFilters() { return [{ id: 'all', displayName: '全部成员' }, ...this.owners] },
    byId() { return new Map(this.garments.map(piece => [piece.id, piece])) },
    filteredGarments() {
      const q = this.search.trim().toLowerCase()
      return this.garments.filter(piece => (!this.category || piece.category === this.category)
        && (this.ownerFilter === 'all' || piece.ownerMemberId === this.ownerFilter)
        && (!q || (piece.name + ' ' + piece.notes).toLowerCase().includes(q)))
    },
    visibleGarments() { return this.filteredGarments.slice(0, this.garmentLimit) },
    selectedPieces() { return this.formType === 'outfit' ? this.pieces(this.form.garmentIds) : [] },
  },
  watch: {
    search() { this.garmentLimit = 24 },
    category() { this.garmentLimit = 24 },
    ownerFilter() { this.garmentLimit = 24 },
  },
  onLoad(options = {}) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 0
    if (options.view === 'outfits') this.tab = 'outfits'
  },
  onShow() {
    if (!isLoggedIn()) { uni.reLaunch({ url: '/pages/login/login' }); return }
    if (!this.busy) this.load()
  },
  async onPullDownRefresh() {
    try { await this.load() } finally { uni.stopPullDownRefresh() }
  },
  methods: {
    back() {
      if (this.busy) return
      if (this.form) { this.closeForm(); return }
      uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/home/home' }) })
    },
    openFamily() { uni.navigateTo({ url: '/pages/family/family' }) },
    toTop() { uni.pageScrollTo({ scrollTop: 0, duration: 0 }) },
    selectTab(tab) { this.tab = tab; this.toTop() },
    ownerName(id) {
      const owner = this.owners.find(item => item.id === id)
      return owner ? owner.displayName : '全家共用'
    },
    pieces(ids) { return ids.map(id => this.byId.get(id)).filter(Boolean) },
    async load() {
      const version = ++this.loadVersion
      this.loading = true
      this.error = ''
      this.loadFailed = false
      try {
        const snapshot = await api.overview()
        if (version === this.loadVersion) {
          const { membership, members, categories, garments, outfits } = snapshot
          Object.assign(this, { membership, members, categories, garments, outfits, ready: true })
        }
      } catch (error) {
        if (version === this.loadVersion) {
          this.loadFailed = true
          this.error = error.statusCode === 404 ? '服务端尚未更新，家庭衣橱暂不可用' : error.message
        }
      } finally {
        if (version === this.loadVersion) this.loading = false
      }
    },
    resetFilters() {
      this.search = ''
      this.category = ''
      this.ownerFilter = 'all'
      this.garmentLimit = 24
    },
    closeForm(clearError = true) {
      this.form = null
      this.formType = ''
      if (clearError) this.error = ''
      this.toTop()
    },
    openGarment(piece) {
      this.form = { ...(piece || { id: null, name: '', notes: '', category: this.category || this.categories[0],
        ownerMemberId: this.ownerFilter === 'all' ? this.membership.id : this.ownerFilter, photoId: null }),
        localPhoto: '', removePhoto: false }
      this.formType = 'garment'
      this.error = ''
      this.toTop()
    },
    openOutfit(outfit) {
      this.resetFilters()
      this.form = outfit
        ? { ...outfit, season: outfit.season || '', occasion: outfit.occasion || '', garmentIds: outfit.garmentIds.slice() }
        : { id: null, name: '', notes: '', season: '', occasion: '', garmentIds: [] }
      this.formType = 'outfit'
      this.error = ''
      this.toTop()
    },
    pickGarment(piece) {
      if (this.formType === 'outfit') this.togglePiece(piece.id)
      else this.openGarment(piece)
    },
    togglePiece(id) {
      const selected = this.form.garmentIds
      const index = selected.indexOf(id)
      if (index >= 0) selected.splice(index, 1)
      else if (selected.length < 24) selected.push(id)
      else uni.showToast({ title: '每套最多选 24 件衣物', icon: 'none' })
    },
    choosePhoto() {
      const form = this.form
      uni.chooseImage({
        count: 1, sourceType: ['camera', 'album'], sizeType: ['compressed'],
        success: result => {
          if (this.form === form && result.tempFilePaths && result.tempFilePaths[0]) {
            form.localPhoto = result.tempFilePaths[0]
            form.removePhoto = false
          }
        },
        fail: error => {
          if (this.form === form && !String(error.errMsg).includes('cancel')) {
            this.error = '无法打开相机或相册，可以检查浏览器或手机权限'
          }
        },
      })
    },
    removePhoto() {
      this.form.localPhoto = ''
      this.form.removePhoto = true
    },
    saveGarment() {
      const { id, name, category, ownerMemberId, notes, removePhoto, localPhoto } = this.form
      return this.save(() => api.saveGarment({ id, name, category, ownerMemberId, notes, removePhoto }, localPhoto))
    },
    saveOutfit() {
      const { id, name, notes, season, occasion, lastWornOn } = this.form
      const garmentIds = this.selectedPieces.map(piece => piece.id)
      return this.save(() => api.saveOutfit({ id, name, notes, season, occasion, lastWornOn: lastWornOn || '', garmentIds }))
    },
    /** 记一笔今天穿过。列表按 lastWornOn 倒序，所以记完这套会浮到最前面。 */
    markWorn(outfit) {
      if (this.busy || outfit.lastWornOn === this.today) return
      this.save(() => api.markWorn(outfit.id, this.today), '已记下今天')
    },
    outfitMeta(outfit) {
      const parts = []
      if (outfit.season) parts.push(outfit.season)
      if (outfit.occasion) parts.push(outfit.occasion)
      if (outfit.lastWornOn) parts.push(outfit.lastWornOn === this.today ? '今天穿过' : '上次 ' + outfit.lastWornOn.slice(5))
      return parts.length ? ' · ' + parts.join(' · ') : ''
    },
    remove(type, id) {
      const garment = type === 'garment'
      uni.showModal({
        title: garment ? '删除这件衣物？' : '删除这套穿搭？',
        content: garment ? '衣物也会从已保存的穿搭中移除。' : '衣物会保留在衣橱中。',
        success: result => {
          if (result.confirm) this.save(() => garment ? api.deleteGarment(id) : api.deleteOutfit(id))
        },
      })
    },
    async save(action, toast = '已保存') {
      if (this.busy) return
      this.busy = true
      ++this.loadVersion
      this.error = ''
      try {
        await action()
        this.closeForm()
        uni.showToast({ title: toast, icon: 'success' })
        await this.load()
      } catch (error) {
        this.error = error.message
        this.toTop()
      } finally {
        this.loading = false
        this.busy = false
      }
    },
  },
}
</script>

<style lang="scss" scoped>
.page { min-height: 100vh; background: $surface; color: $ink; }
.shell { box-sizing: border-box; max-width: 720px; margin: 0 auto; padding: 14px 16px calc(30px + env(safe-area-inset-bottom)); }
.header, .section-head, .field { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.header { justify-content: flex-start; margin-bottom: 12px; }
.title { font-size: 25px; font-weight: 650; }
.heading { display: block; font-size: 17px; font-weight: 650; }
button { margin: 0; box-sizing: border-box; min-height: 44px; padding: 8px 12px; border-radius: 10px;
  line-height: 1.35; font-size: 14px; background: $surface-press; color: $ink; overflow-wrap: anywhere; }
button::after { border: 0; }
button[disabled] { opacity: .5; }
.plain { background: transparent; color: $primary-deep; }
.primary { background: $primary; color: $on-primary; }
.secondary { background: $surface-2; color: $ink; }
.danger { color: $danger; }
.back { width: 44px; height: 44px; font-size: 30px; padding: 0; }
.refresh { margin-left: auto; }
.tabs, .filters, .form-actions, .composer-actions {
  display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
}
.tabs { background: $surface-press; padding: 4px; border-radius: 12px; margin-bottom: 14px; }
.tabs button { flex: 1 1 0; }
.tabs .selected { background: $primary-tint; color: $primary-deep; font-weight: 650; }
.panel { background: $surface-press; border-radius: 12px; padding: 14px; margin-bottom: 14px; }
.panel .heading { margin-bottom: 12px; }
.onboarding button { margin-top: 16px; }
.input { box-sizing: border-box; width: 100%; height: 44px; margin: 10px 0; padding: 8px 10px; border: 1px solid $hairline;
  border-radius: 8px; background: $surface; color: $ink; font-size: 16px; }
.notes { height: 76px; }
.field, .filter { min-height: 44px; padding: 8px 10px; border-radius: 8px; box-sizing: border-box;
  font-size: 14px; color: $ink; background: $surface; }
.field { margin-bottom: 6px; overflow-wrap: anywhere; }
.filter { display: flex; align-items: center; background: $surface-press; }
.filters { margin: 10px 0 12px; }
.section-head { margin: 14px 0 8px; }
/* 点开一件衣物就是来看它的，照片别再缩在 100px 的角落里 */
.photo-editor { display: grid; grid-template-columns: minmax(0, 180px) minmax(0, 1fr); gap: 12px; align-items: center; }
.garment-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); gap: 10px; }
.tile { width: 100%; text-align: left; padding: 6px; background: $surface; border: 1px solid $hairline; min-width: 0; }
.tile.checked { background: $primary-tint; border-color: $primary; }
.tile-name { display: block; margin: 6px 0 2px; font-weight: 650; }
.muted, .notice, .empty, .pick-state { display: block; font-size: 13px; line-height: 1.5; color: $text-dim; overflow-wrap: anywhere; }
.pick-state { color: $primary-deep; }
.notice { margin: 8px 0; padding: 8px 12px; background: $surface-press; }
.empty { padding: 12px 0; }
.more { margin: 8px auto; }
.form-actions, .composer-actions { justify-content: flex-end; margin-top: 12px; }

/* 吸底的搭配工具条。原来只有一排没有背景的按钮直接压在网格上，
   既看不出是一条操作区，禁用的「保存穿搭」也只是一段浅灰文字。
   现在整条有底色和上边框，并带一句说明「为什么还不能保存」。 */
.composer { position: sticky; bottom: 0; z-index: 5; margin: 0 -16px; padding: 10px 16px calc(10px + env(safe-area-inset-bottom));
  background: $surface; border-top: 1px solid $border; box-shadow: 0 -6px 18px rgba(0, 0, 0, .06); }
.composer-strip { white-space: nowrap; }
.composer-strip .piece { display: inline-block; width: 72px; margin-right: 8px; vertical-align: top; white-space: normal; }
.composer-hint { display: block; margin: 6px 0 0; font-size: 13px; color: $text-dim; }
.composer-actions { margin-top: 8px; }
/* 工具条吸在底部，列表最后几件不要被它盖住 */
.picking { padding-bottom: 8px; }
.outfit-photos { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 8px 0; }
.piece { padding: 0; text-align: left; min-width: 0; font-size: 12px; }
.outfit { margin: 0 0 12px; padding: 10px; border-radius: 12px; }
.outfit-main { display: block; width: 100%; text-align: left; padding: 0; }
.worn { width: 100%; margin-top: 8px; background: $surface-press; }

/* 季节这类单选标签 */
.chip-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 4px; }
.chip { padding: 6px 14px; border-radius: 999px; background: $surface; box-shadow: inset 0 0 0 1px $border; color: $ink; font-size: 13px; min-height: 36px; }
.chip.selected { background: $primary-tint; color: $primary-deep; box-shadow: inset 0 0 0 1px $primary; font-weight: 650; }
.count { font-size: 13px; font-weight: 400; color: $text-dim; }

/* 卡片等高：名字固定两行，第三行是分类和归属。
   原来名字一行和两行的卡片不一样高，网格从第二行起就错位了。 */
.tile .tile-name { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  overflow: hidden; min-height: 40px; }
.tile .muted { min-height: 20px; }
.panel, .outfit { box-shadow: inset 0 0 0 1px $hairline; }
.tile { border-color: $border; }
.tile.checked { box-shadow: inset 0 0 0 1px $primary; }
.input:focus-within { border-color: $primary; box-shadow: 0 0 0 3px $primary-tint; }
</style>

