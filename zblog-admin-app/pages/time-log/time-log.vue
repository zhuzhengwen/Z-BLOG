<template>
  <view class="page" :style="{ paddingTop: statusBarHeight + 'px' }">
    <view class="shell">
      <view class="header">
        <button class="back" role="button" aria-label="返回" @click="back">‹</button>
        <text class="title">时间记录</text>
        <button class="plain refresh" :disabled="busy || loading" @click="load">刷新</button>
      </view>
      <view class="tabs">
        <button v-for="tab in tabs" :key="tab.id" :class="{ selected: view === tab.id }"
          @click="show(tab.id)">{{ tab.name }}</button>
      </view>

      <view v-if="error && (!form || loadFailed)" class="notice" role="alert">
        <text>{{ error }}</text>
        <button v-if="loadFailed" class="plain" @click="load">重试</button>
      </view>
      <text v-if="!ready && !loadFailed" class="muted">正在加载…</text>

      <template v-if="ready && view === 'today'">
        <view class="timer">
          <view>
            <text class="muted">{{ active ? '正在记录 · ' + projectName(active.projectId) : '当前没有计时' }}</text>
            <text v-if="active" class="elapsed">{{ clock(now - active.startedAt) }}</text>
          </view>
          <button v-if="active" class="stop" :disabled="busy || loading" @click="switchTimer(null)">停止</button>
        </view>
        <view class="project-buttons">
          <button v-for="project in projects" :key="project.id" :disabled="busy || loading"
            :class="{ selected: active && active.projectId === project.id }"
            @click="switchTimer(project.id)">{{ project.name }}</button>
        </view>
        <view class="section-head">
          <text class="heading">今日记录</text>
          <button class="plain" :disabled="loading" @click="openEntry()">＋ 补记</button>
        </view>
      </template>

      <template v-if="ready && view === 'report'">
        <view class="period">
          <view class="tabs period-tabs">
            <button :class="{ selected: period === 'week' }" @click="selectPeriod('week')">按周</button>
            <button :class="{ selected: period === 'month' }" @click="selectPeriod('month')">按月</button>
          </view>
          <view class="period-range">
            <button class="plain" role="button" aria-label="上一期" @click="movePeriod(-1)">‹</button>
            <text>{{ rangeLabel }}</text>
            <button class="plain" role="button" aria-label="下一期" :disabled="offset === 0" @click="movePeriod(1)">›</button>
          </view>
        </view>
        <view v-if="!loading">
          <view class="total">
            <text class="muted">已记录总时长</text><text class="elapsed">{{ duration(total) }}</text>
          </view>
          <view v-for="item in report" :key="item.id" class="summary">
            <button class="summary-button" :class="{ selected: filter === item.id }"
              @click="filter = filter === item.id ? null : item.id">
              <text>{{ item.name }}</text><text class="amount">{{ duration(item.ms) }} ›</text>
            </button>
            <view v-if="item.ms" class="bar"><view :style="{ width: Math.max(2, 100 * item.ms / total) + '%' }" /></view>
            <text v-for="tag in item.tags" :key="tag.name" class="tag-total">其中 {{ tag.name }} · {{ duration(tag.ms) }}</text>
          </view>
          <view class="section-head">
            <text class="heading">{{ filter === null ? '期间明细' : projectName(filter) + '明细' }}</text>
            <button class="plain" @click="openEntry()">＋ 补记</button>
          </view>
        </view>
      </template>

      <view v-if="form && view !== 'projects'" class="form">
        <text class="heading">{{ form.id ? '编辑记录' : '补记时间' }}</text>
        <picker :range="projects" range-key="name" :value="Math.max(0, projects.findIndex(p => p.id === form.projectId))"
          @change="form.projectId = projects[Number($event.detail.value)].id">
          <view class="field">项目<text>{{ projectName(form.projectId) }} ›</text></view>
        </picker>
        <view v-for="endpoint in endpoints" :key="endpoint.id" class="field">
          <text>{{ endpoint.label }}</text>
          <view class="date-fields">
            <picker mode="date" start="2000-01-02" :end="datePart(now)" :value="form[endpoint.id + 'Date']"
              @change="form[endpoint.id + 'Date'] = $event.detail.value">
              <text>{{ form[endpoint.id + 'Date'] }}</text>
            </picker>
            <picker mode="time" :value="form[endpoint.id + 'Time']"
              @change="form[endpoint.id + 'Time'] = $event.detail.value">
              <text>{{ form[endpoint.id + 'Time'] }}</text>
            </picker>
          </view>
        </view>
        <input v-model="form.tag" maxlength="30" class="input" placeholder="活动标签，可留空，例如陪娃" aria-label="活动标签">
        <text v-if="error && !loadFailed" class="muted" role="alert">{{ error }}</text>
        <view class="form-actions">
          <button class="plain" :disabled="busy" @click="cancelEntry">取消</button>
          <button class="primary" :disabled="busy" @click="saveEntry">保存</button>
        </view>
      </view>

      <view v-if="ready && view !== 'projects' && !loading">
        <text v-if="!visibleEntries.length" class="empty">这段时间暂无记录</text>
        <view v-for="entry in visibleEntries" :key="entry.id" class="entry">
          <view class="entry-info">
            <text>{{ projectName(entry.projectId) }}<text v-if="entry.tag" class="tag"> · {{ entry.tag }}</text></text>
            <text class="muted">{{ timeLabel(entry.from) }} — {{ timeLabel(entry.to) }}</text>
          </view>
          <view class="entry-actions">
            <text class="amount">{{ duration(entry.to - entry.from) }}</text>
            <view v-if="entry.endedAt !== null" class="row-buttons">
              <button class="plain" @click="openEntry(entry)">编辑</button>
              <button class="plain" :disabled="busy" @click="deleteEntry(entry.id)">删除</button>
            </view>
            <text v-else class="muted">计时中</text>
          </view>
        </view>
      </view>

      <view v-if="ready && view === 'projects'" class="projects">
        <view class="new-project">
          <input v-model="projectDraft" class="input" maxlength="30" placeholder="例如健身、学习" aria-label="项目名" @confirm="saveProject">
          <button class="primary" :disabled="busy || !projectDraft.trim()" @click="saveProject">{{ renameId ? '保存' : '添加' }}</button>
          <button v-if="renameId" class="plain" @click="resetProject">取消</button>
        </view>
        <view v-for="project in projects" :key="project.id" class="entry">
          <text>{{ project.name }}</text>
          <button class="plain" @click="renameId = project.id; projectDraft = project.name">改名</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script>
import { request } from '../../utils/request.js'
import { isLoggedIn } from '../../utils/auth.js'

const API = '/api/me/time-log'
const pad = n => String(n).padStart(2, '0')
const datePart = ms => {
  const d = new Date(ms)
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
}
const timePart = ms => {
  const d = new Date(ms)
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}
function bounds(view, period, offset, anchor) {
  const d = new Date(anchor)
  d.setHours(0, 0, 0, 0)
  const end = new Date(d)
  if (view === 'report' && period === 'month') {
    d.setDate(1)
    d.setMonth(d.getMonth() + offset)
    end.setTime(d.getTime())
    end.setMonth(end.getMonth() + 1)
  } else if (view === 'report') {
    d.setDate(d.getDate() - (d.getDay() + 6) % 7 + 7 * offset)
    end.setTime(d.getTime())
    end.setDate(end.getDate() + 7)
  } else {
    end.setDate(end.getDate() + 1)
  }
  return { from: d.getTime(), to: end.getTime() }
}
function parseField(form, key) {
  const original = form[key]
  const date = form[key + 'Date']
  const time = form[key + 'Time']
  if (original && date === datePart(original) && time === timePart(original)) return original
  const [year, month, day] = date.split('-').map(Number)
  const [hours, minutes] = time.split(':').map(Number)
  const ms = new Date(year, month - 1, day, hours, minutes).getTime()
  return datePart(ms) === date && timePart(ms) === time ? ms : NaN
}

export default {
  data() {
    return {
      tabs: [{ id: 'today', name: '今天' }, { id: 'report', name: '统计' }, { id: 'projects', name: '项目' }],
      endpoints: [{ id: 'startedAt', label: '开始' }, { id: 'endedAt', label: '结束' }],
      view: 'today', period: 'week', offset: 0, anchor: Date.now(), now: Date.now(), serverOffset: 0,
      statusBarHeight: 0, ready: false, loading: false, loadFailed: false, busy: false, error: '',
      active: null, projects: [], entries: [], filter: null, form: null, projectDraft: '', renameId: null,
      loadVersion: 0, ticker: null,
    }
  },
  computed: {
    range() { return bounds(this.view, this.period, this.offset, this.anchor) },
    rangeLabel() { return datePart(this.range.from) + ' 至 ' + datePart(this.range.to - 1) },
    slices() {
      const { from, to } = this.range
      return (this.active ? [this.active, ...this.entries] : this.entries)
        .map(entry => ({ ...entry, from: Math.max(from, entry.startedAt), to: Math.min(to, entry.endedAt || this.now) }))
        .filter(entry => entry.to > entry.from)
    },
    visibleEntries() { return this.slices.filter(entry => this.filter === null || entry.projectId === this.filter) },
    total() { return this.slices.reduce((sum, entry) => sum + entry.to - entry.from, 0) },
    report() {
      const summaries = new Map(this.projects.map(project => [project.id, { ...project, ms: 0, tags: new Map() }]))
      this.slices.forEach(entry => {
        const summary = summaries.get(entry.projectId)
        if (!summary) return
        const ms = entry.to - entry.from
        summary.ms += ms
        if (entry.tag) summary.tags.set(entry.tag, (summary.tags.get(entry.tag) || 0) + ms)
      })
      return Array.from(summaries.values(), item => ({
        ...item, tags: Array.from(item.tags, ([name, ms]) => ({ name, ms })).sort((a, b) => b.ms - a.ms),
      }))
    },
  },
  onLoad(query = {}) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 0
    if (this.tabs.some(tab => tab.id === query.view)) this.view = query.view
  },
  onShow() {
    if (!isLoggedIn()) { uni.reLaunch({ url: '/pages/login/login' }); return }
    this.anchor = Date.now()
    this.tick()
    this.load()
    clearInterval(this.ticker)
    this.ticker = setInterval(this.tick, 1000)
  },
  onHide() { clearInterval(this.ticker) },
  onUnload() { clearInterval(this.ticker) },
  methods: {
    datePart,
    back() { uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/home/home' }) }) },
    tick() {
      const now = Date.now()
      this.now = now + this.serverOffset
      if (datePart(now) !== datePart(this.anchor) && !this.busy) {
        this.anchor = now
        this.load()
      }
    },
    clock(ms) {
      const seconds = Math.max(0, Math.floor(ms / 1000))
      return [pad(Math.floor(seconds / 3600)), pad(Math.floor(seconds / 60) % 60), pad(seconds % 60)].join(':')
    },
    duration(ms) {
      const minutes = Math.floor(ms / 60000)
      if (!minutes) return ms > 0 ? '不足 1 分钟' : '0 分钟'
      const hours = Math.floor(minutes / 60)
      return hours ? hours + ' 小时 ' + minutes % 60 + ' 分钟' : minutes + ' 分钟'
    },
    timeLabel(ms) { return (this.view === 'report' ? datePart(ms).slice(5) + ' ' : '') + timePart(ms) },
    projectName(id) {
      const project = this.projects.find(item => item.id === id)
      return project ? project.name : '项目'
    },
    show(view) {
      if (view === this.view || this.busy) return
      this.view = view
      this.filter = null
      this.form = null
      this.load()
    },
    selectPeriod(period) {
      if (period === this.period || this.busy) return
      this.period = period
      this.offset = 0
      this.filter = null
      this.form = null
      this.load()
    },
    movePeriod(delta) {
      if (this.busy) return
      this.offset += delta
      this.filter = null
      this.form = null
      this.load()
    },
    async load() {
      const version = ++this.loadVersion
      const { from, to } = this.range
      this.loading = true
      this.loadFailed = false
      this.error = ''
      try {
        const snapshot = await request(API + '?from=' + from + '&to=' + to)
        if (version !== this.loadVersion) return
        this.projects = snapshot.projects
        this.entries = snapshot.entries
        this.active = snapshot.active
        this.serverOffset = snapshot.serverNow - Date.now()
        this.now = snapshot.serverNow
        this.ready = true
      } catch (error) {
        if (version === this.loadVersion) {
          this.loadFailed = true
          this.error = error.statusCode === 404 ? '服务端尚未更新，暂时无法使用时间记录' : error.message
        }
      } finally {
        if (version === this.loadVersion) this.loading = false
      }
    },
    async write(path, options, onSuccess = () => {}) {
      if (this.busy) return
      this.busy = true
      this.error = ''
      try {
        await request(API + path, options)
        onSuccess()
        await this.load()
      } catch (error) {
        if (path === '/switch') await this.load()
        this.error = error.message
      } finally {
        this.busy = false
      }
    },
    switchTimer(projectId) {
      return this.write('/switch', { method: 'POST', data: { projectId, activeId: this.active ? this.active.id : null } })
    },
    openEntry(entry) {
      this.error = ''
      const activeStart = this.active && this.active.startedAt > this.range.from
        ? this.active.startedAt : this.now
      const end = Math.min(activeStart, this.range.to - 1)
      const start = end - 3600000
      const form = entry ? { ...entry } : {
        id: null, projectId: this.filter || this.projects[0].id,
        startedAt: start, endedAt: end, tag: '',
      }
      this.endpoints.forEach(({ id }) => {
        form[id + 'Date'] = datePart(form[id])
        form[id + 'Time'] = timePart(form[id])
      })
      this.form = form
      this.$nextTick(() => uni.pageScrollTo({ selector: '.form', duration: 180 }))
    },
    cancelEntry() { this.form = null; this.error = '' },
    saveEntry() {
      const form = this.form
      const startedAt = parseField(form, 'startedAt')
      const endedAt = parseField(form, 'endedAt')
      if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt) || startedAt >= endedAt) {
        this.error = '请选择有效的开始和结束时间'
        return
      }
      const path = form.id ? '/entries/' + form.id : '/entries'
      return this.write(path, {
        method: form.id ? 'PUT' : 'POST', data: { projectId: form.projectId, startedAt, endedAt, tag: form.tag },
      }, this.cancelEntry)
    },
    deleteEntry(id) {
      uni.showModal({
        title: '删除这条时间记录？',
        success: result => {
          if (result.confirm) this.write('/entries/' + id, { method: 'DELETE' },
            () => { if (this.form && this.form.id === id) this.cancelEntry() })
        },
      })
    },
    resetProject() { this.renameId = null; this.projectDraft = '' },
    saveProject() {
      const name = this.projectDraft.trim()
      if (!name) return
      return this.write(this.renameId ? '/projects/' + this.renameId : '/projects',
        { method: this.renameId ? 'PUT' : 'POST', data: { name } }, this.resetProject)
    },
  },
}
</script>

<style lang="scss" scoped>
.page { box-sizing: border-box; min-height: 100vh; background: $surface; color: $ink; }
.shell { box-sizing: border-box; max-width: 660px; margin: 0 auto; padding: 14px 18px calc(28px + env(safe-area-inset-bottom)); }
.header, .section-head, .period-range, .timer, .entry, .field, .summary-button {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
}
.header { justify-content: flex-start; margin-bottom: 12px; }
.title { font-size: 25px; font-weight: 650; }
.refresh { margin-left: auto; }
button { margin: 0; box-sizing: border-box; min-height: 44px; padding: 8px 12px; border-radius: 10px;
  line-height: 1.35; font-size: 14px; background: $surface-press; color: $ink; overflow-wrap: anywhere; }
button::after { border: 0; }
button[disabled] { opacity: .5; }
.back { height: 44px; width: 44px; padding: 0; font-size: 30px; background: transparent; }
.tabs, .project-buttons, .form-actions, .new-project, .date-fields, .row-buttons {
  display: flex; flex-wrap: wrap; gap: 6px;
}
.tabs { padding: 4px; background: $surface-press; border-radius: 12px; margin-bottom: 16px; }
.tabs button { flex: 1 1 0; }
.selected { background: $primary-tint; color: $primary-deep; font-weight: 650; }
.primary { background: $primary; color: $on-primary; }
.plain { background: transparent; color: $primary-deep; }
.timer, .total, .form { padding: 16px; border-radius: 12px; background: $surface-press; margin: 12px 0; }
.elapsed { display: block; margin-top: 4px; font-size: 26px; font-weight: 650; font-variant-numeric: tabular-nums; }
.stop { background: $surface; }
.muted, .tag-total, .empty { display: block; color: $text-dim; font-size: 13px; line-height: 1.5; }
.project-buttons { margin-bottom: 22px; }
.project-buttons button { max-width: 100%; }
.heading { font-size: 17px; font-weight: 650; }
.section-head { margin-top: 12px; }
.period { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.period-tabs { flex: 1 1 126px; margin-bottom: 0; }
.period-range { flex: 1 1 230px; font-size: 13px; }
.period-range button { font-size: 20px; }
.summary { padding: 6px 0; border-bottom: 1px solid $hairline; }
.summary-button { width: 100%; text-align: left; padding-inline: 8px; background: transparent; }
.summary-button.selected { background: $primary-tint; }
.amount { flex-shrink: 0; font-size: 13px; font-variant-numeric: tabular-nums; }
.bar { margin: 0 8px 4px; height: 4px; background: $surface-press; border-radius: 4px; }
.bar view { height: 100%; border-radius: 4px; background: $primary; }
.tag-total { padding: 2px 8px; }
.entry { padding: 8px 0; border-bottom: 1px solid $hairline; overflow-wrap: anywhere; }
.entry-info, .entry-actions { min-width: 0; }
.entry-actions { flex-shrink: 0; text-align: right; }
.entry .muted { margin-top: 4px; }
.tag { color: $text-dim; font-size: 13px; }
.row-buttons { justify-content: flex-end; }
.row-buttons button { padding: 6px 8px; font-size: 13px; }
.form .heading { display: block; margin-bottom: 6px; }
.field { min-height: 44px; flex-wrap: wrap; padding-block: 4px; font-size: 14px; }
.date-fields text { display: inline-block; padding: 10px; border-radius: 8px; background: $surface; }
.input { box-sizing: border-box; display: block; min-width: 0; width: 100%; height: 44px; padding: 8px 12px;
  border-radius: 8px; background: $surface; border: 1px solid $hairline; color: $ink; font-size: 16px; }
.form-actions { justify-content: flex-end; margin-top: 12px; }
.new-project { align-items: center; }
.new-project .input { flex: 1 1 130px; }
.notice { display: flex; align-items: center; gap: 8px; padding: 8px 12px; margin: 8px 0;
  border-radius: 8px; background: $surface-press; font-size: 14px; }
.empty { padding: 10px 0; }
.timer, .total, .form { box-shadow: inset 0 0 0 1px $hairline; }
.input:focus-within { border-color: $primary; box-shadow: 0 0 0 3px $primary-tint; }
</style>
