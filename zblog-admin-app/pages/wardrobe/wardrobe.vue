<template>
  <view class="page" :style="{ paddingTop: statusBarHeight + 'px' }">
    <view class="shell">
      <view class="header">
        <button class="back plain" aria-label="返回" @click="back">‹</button>
        <text class="title">家庭衣橱</text>
        <button v-if="membership" class="plain refresh" :disabled="busy || loading" @click="load">刷新</button>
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
          <textarea v-model="form.notes" class="input notes" maxlength="400" placeholder="搭配备注（选填）" aria-label="搭配备注" />
          <text class="muted">已选 {{ selectedPieces.length }} 件 · 再点一件可取消</text>
          <view v-if="selectedPieces.length" class="selected-pieces">
            <button v-for="piece in selectedPieces" :key="piece.id" class="piece plain" :disabled="busy" @click="togglePiece(piece.id)">
              <wardrobe-photo :photo-id="piece.photoId" /><text>{{ piece.name }} ×</text>
            </button>
          </view>
        </view>

        <view v-if="(!form && tab === 'garments') || formType === 'outfit'">
          <view class="section-head">
            <text class="heading">{{ formType === 'outfit' ? '从衣橱选衣物' : '衣物' }}</text>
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

        <view v-if="form && formType === 'outfit'" class="composer-actions">
          <button v-if="form.id" class="plain danger" :disabled="busy" @click="remove('outfit', form.id)">删除穿搭</button>
          <button class="plain" :disabled="busy" @click="closeForm">取消</button>
          <button class="primary" :disabled="busy || !form.name.trim() || !selectedPieces.length"
            @click="saveOutfit">{{ busy ? '保存中…' : '保存穿搭' }}</button>
        </view>

        <view v-if="!form && tab === 'outfits'">
          <view class="section-head">
            <text class="heading">穿搭</text>
            <button class="primary" :disabled="!garments.length || busy" @click="openOutfit()">＋ 搭配一套</button>
          </view>
          <text v-if="!outfits.length" class="empty">{{ garments.length ? '还没有穿搭，选几件衣物搭一套吧。' : '先在衣橱添加衣物，再组合穿搭。' }}</text>
          <button v-for="outfit in outfits.slice(0, outfitLimit)" :key="outfit.id" class="outfit" @click="openOutfit(outfit)">
            <text class="tile-name">{{ outfit.name }} ›</text>
            <text class="muted">{{ outfit.garmentIds.length }} 件衣物</text>
            <view class="outfit-photos">
              <wardrobe-photo v-for="piece in pieces(outfit.garmentIds).slice(0, 4)" :key="piece.id" :photo-id="piece.photoId" />
            </view>
            <text v-if="outfit.notes" class="muted">{{ outfit.notes }}</text>
          </button>
          <button v-if="outfits.length > outfitLimit" class="plain more" @click="outfitLimit += 12">加载更多穿搭</button>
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
    }
  },
  computed: {
    joined() { return this.membership && this.membership.status === 'active' },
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
      this.form = outfit ? { ...outfit, garmentIds: outfit.garmentIds.slice() } : { id: null, name: '', notes: '', garmentIds: [] }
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
      const { id, name, notes } = this.form
      const garmentIds = this.selectedPieces.map(piece => piece.id)
      return this.save(() => api.saveOutfit({ id, name, notes, garmentIds }))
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
    async save(action) {
      if (this.busy) return
      this.busy = true
      ++this.loadVersion
      this.error = ''
      try {
        await action()
        this.closeForm()
        uni.showToast({ title: '已保存', icon: 'success' })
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
.photo-editor { display: grid; grid-template-columns: minmax(0, 100px) minmax(0, 1fr); gap: 12px; align-items: center; }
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
.composer-actions { position: sticky; bottom: 0; padding: 8px 0 calc(8px + env(safe-area-inset-bottom)); background: $surface; }
.selected-pieces, .outfit-photos { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 8px 0; }
.piece { padding: 0; text-align: left; min-width: 0; font-size: 12px; }
.outfit { width: 100%; text-align: left; margin: 0 0 12px; padding: 10px; }
.panel, .outfit { box-shadow: inset 0 0 0 1px $hairline; }
.tile { border-color: $border; }
.tile.checked { box-shadow: inset 0 0 0 1px $primary; }
.input:focus-within { border-color: $primary; box-shadow: 0 0 0 3px $primary-tint; }
</style>

