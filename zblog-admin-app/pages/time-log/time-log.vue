<template>
  <view class="page" :style="{ paddingTop: statusBarHeight + 'px' }">
    <view class="shell">
      <view class="header">
        <button class="back" role="button" aria-label="返回" @click="back">‹</button>
        <text class="title">时间记录</text>
        <!-- 刷新改成下拉（见 pages.json 的 enablePullDownRefresh） -->
        <text v-if="loading && ready" class="muted refresh">刷新中…</text>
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
        <view class="timer" :class="{ 'timer--on': active }">
          <view class="timer-main">
            <text class="muted">{{ active ? '正在记录 · ' + projectName(active.projectId) : '当前没有计时' }}</text>
            <text v-if="active" class="elapsed">{{ clock(now - active.startedAt) }}</text>
            <text v-else class="elapsed elapsed--idle">—— : —— : ——</text>
          </view>
          <button v-if="active" class="stop" :disabled="busy || loading" @click="switchTimer(null)">停止</button>
        </view>

        <!-- 计时中就能打标签。原来标签只在补记 / 编辑表单里有，
             实时计时这条路永远拿不到标签，只能事后再去翻记录补。 -->
        <view v-if="active" class="live-tag">
          <input v-model="activeTag" class="input" maxlength="30" placeholder="在做什么？例如写代码、开会（选填）"
            aria-label="当前活动标签" @blur="saveActiveTag" @confirm="saveActiveTag">
        </view>

        <text class="field-label">{{ active ? '换一件事做' : '点一下开始计时' }}</text>
        <view class="project-buttons">
          <button v-for="project in livingProjects" :key="project.id" class="project-btn" :disabled="busy || loading"
            :class="{ selected: active && active.projectId === project.id }"
            :style="active && active.projectId === project.id ? {} : { borderLeftColor: projectColor(project.id) }"
            @click="switchTimer(project.id)">{{ project.name }}</button>
          <button v-if="!livingProjects.length" class="plain" @click="show('projects')">先去添加一个项目</button>
        </view>

        <view class="section-head">
          <!-- 「今天一共花了多少」正是这一页该回答的问题，原来却要切到统计页再选周期 -->
          <text class="heading">今日记录</text>
          <text class="amount">{{ duration(total) }}</text>
        </view>
        <view v-if="total" class="daybar">
          <view v-for="item in report.filter(r => r.ms)" :key="item.id" class="daybar-part"
            :style="{ width: (100 * item.ms / total) + '%', background: projectColor(item.id) }" />
        </view>
        <view class="section-head">
          <text class="muted">{{ todaySummary }}</text>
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
            <text class="muted">{{ activeDays }} 天有记录 · 平均每天 {{ duration(dailyAverage) }}</text>
          </view>

          <!-- 按天分布。一周报表最该回答的是「哪天重哪天轻」，
               原来只有四个项目的总时长，看不出任何节奏。 -->
          <text class="field-label">按天</text>
          <view class="days">
            <view v-for="day in dayBuckets" :key="day.key" class="day">
              <view class="day-track">
                <view class="day-fill" :style="{ height: day.ms ? Math.max(4, 100 * day.ms / dayPeak) + '%' : '0' }" />
              </view>
              <text class="day-label" :class="{ 'day-label--today': day.isToday }">{{ day.label }}</text>
              <text class="day-value">{{ day.ms ? shortDuration(day.ms) : '' }}</text>
            </view>
          </view>

          <text class="field-label">按项目</text>
          <!-- 0 分钟的项目不再占一整行：它没有信息，只是噪声 -->
          <view v-for="item in reportWithTime" :key="item.id" class="summary">
            <button class="summary-button" :class="{ selected: filter === item.id }"
              @click="filter = filter === item.id ? null : item.id">
              <text class="summary-name"><text class="dot" :style="{ background: projectColor(item.id) }" />{{ item.name }}</text>
              <text class="amount">{{ percent(item.ms) }} · {{ duration(item.ms) }} ›</text>
            </button>
            <view class="bar"><view :style="{ width: Math.max(2, 100 * item.ms / total) + '%', background: projectColor(item.id) }" /></view>
            <text v-for="tag in item.tags" :key="tag.name" class="tag-total">其中 {{ tag.name }} · {{ duration(tag.ms) }}</text>
          </view>
          <text v-if="!reportWithTime.length" class="empty">这段时间没有记录</text>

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
          <!-- 删除从每一行挪到这里：误删的代价高，放在要先点开的地方更合适 -->
          <button v-if="form.id" class="plain danger" :disabled="busy" @click="deleteEntry(form.id)">删除</button>
          <button class="plain" :disabled="busy" @click="cancelEntry">取消</button>
          <button class="primary" :disabled="busy" @click="saveEntry">保存</button>
        </view>
      </view>

      <!-- 按天分组。原来是一条平铺的流水，每行还把日期打印两遍
           （「11-17 09:00 — 11-17 13:00」），一周的记录就是一面噪声墙。
           日期提到分组标题里，行内只留时分；「编辑/删除」也不再每行常驻 ——
           点整行即可编辑，删除放进编辑表单里。 -->
      <view v-if="ready && view !== 'projects' && !loading">
        <text v-if="!visibleEntries.length" class="empty">这段时间暂无记录</text>
        <view v-for="group in groupedEntries" :key="group.key" class="day-group">
          <view v-if="view === 'report'" class="day-head">
            <text class="day-head__date">{{ group.label }}</text>
            <text class="amount">{{ duration(group.ms) }}</text>
          </view>
          <view v-for="entry in group.items" :key="entry.id" class="entry"
            :class="{ 'entry--tappable': entry.endedAt !== null }" @click="entry.endedAt !== null && openEntry(entry)">
            <view class="entry-info">
              <text><text class="dot" :style="{ background: projectColor(entry.projectId) }" />{{ projectName(entry.projectId) }}<text v-if="entry.tag" class="tag"> · {{ entry.tag }}</text></text>
              <text class="muted">{{ clockLabel(entry.from) }} — {{ entry.endedAt === null ? '现在' : clockLabel(entry.to) }}</text>
            </view>
            <view class="entry-actions">
              <text class="amount">{{ duration(entry.to - entry.from) }}</text>
              <text class="muted">{{ entry.endedAt === null ? '计时中' : '点一下编辑' }}</text>
            </view>
          </view>
        </view>
      </view>

      <view v-if="ready && view === 'projects'" class="projects">
        <view class="new-project">
          <input v-model="projectDraft" class="input" maxlength="30" placeholder="例如健身、学习" aria-label="项目名" @confirm="saveProject">
          <button class="primary" :disabled="busy || !projectDraft.trim()" @click="saveProject">{{ renameId ? '保存' : '添加' }}</button>
          <button v-if="renameId" class="plain" @click="resetProject">取消</button>
        </view>
        <!-- 原来这里只能改名：不再用的项目删不掉也藏不起来，计时按钮越积越多。
             归档而不是删除，是因为 time_entries 的外键是 CASCADE，删项目会把
             那个项目下的历史记录一起带走。顺序也能调 —— 计时按钮排成一行，
             顺序就是点击成本，每天都点的那个该排第一。 -->
        <text class="field-label">在用</text>
        <view v-for="(project, index) in livingProjects" :key="project.id" class="entry">
          <view class="entry-info">
            <text><text class="dot" :style="{ background: projectColor(project.id) }" />{{ project.name }}</text>
            <text class="muted">{{ project.entries ? '累计 ' + duration(project.totalMs) + ' · ' + project.entries + ' 条' : '还没有记录' }}</text>
          </view>
          <view class="row-buttons">
            <button class="plain" :disabled="busy || index === 0" @click="moveProject(project.id, -1)">↑</button>
            <button class="plain" :disabled="busy || index === livingProjects.length - 1" @click="moveProject(project.id, 1)">↓</button>
            <button class="plain" @click="renameId = project.id; projectDraft = project.name">改名</button>
            <button class="plain" :disabled="busy" @click="archiveProject(project, true)">归档</button>
            <!-- 只有一条记录都没有的项目才给删（多半是刚建错名字）；
                 有历史的一律走归档，服务端同样会拦。 -->
            <button v-if="!project.entries" class="plain danger" :disabled="busy" @click="deleteProject(project)">删除</button>
          </view>
        </view>
        <template v-if="archivedProjects.length">
          <text class="field-label">已归档</text>
          <text class="muted">归档的项目不再出现在计时按钮里，历史记录和统计照旧保留。</text>
          <view v-for="project in archivedProjects" :key="project.id" class="entry">
            <text class="muted">{{ project.name }}</text>
            <button class="plain" :disabled="busy" @click="archiveProject(project, false)">恢复</button>
          </view>
        </template>
      </view>
    </view>
  </view>
</template>

<script>
import { request } from '../../utils/request.js'
import { isLoggedIn } from '../../utils/auth.js'

const API = '/api/me/time-log'
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
/**
 * 项目配色。原来条形图和按钮全是一个主色，四个项目并排时只能靠读字分辨。
 * 颜色按项目 id 取模固定下来，同一个项目在计时按钮、条形图、明细圆点上
 * 永远是同一个颜色 —— 这样统计才扫得动。
 */
const PROJECT_COLORS = ['#3b6fb0', '#2f8f6f', '#b5793a', '#8a5fb0', '#b04f6a', '#4f8fb0', '#7a8f3a', '#9a6b4f']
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
      loadVersion: 0, ticker: null, activeTag: '',
    }
  },
  computed: {
    livingProjects() { return this.projects.filter(p => !p.archived) },
    archivedProjects() { return this.projects.filter(p => p.archived) },
    reportWithTime() { return this.report.filter(item => item.ms > 0).sort((a, b) => b.ms - a.ms) },
    /** 今天那句「上班 7 小时 · 通勤 1 小时」的摘要，省得再去统计页看 */
    todaySummary() {
      if (!this.total) return '还没有记录'
      return this.reportWithTime.slice(0, 3).map(item => item.name + ' ' + this.shortDuration(item.ms)).join(' · ')
    },
    /**
     * 期间按天切分。跨天的记录按日切开分别计入，所以一条「23:00—次日 1:00」
     * 会在两天上各记一截，而不是整段算给开始那天。
     */
    dayBuckets() {
      const { from, to } = this.range
      const buckets = []
      const cursor = new Date(from)
      const todayKey = datePart(this.now)
      while (cursor.getTime() < to) {
        const start = cursor.getTime()
        const next = new Date(cursor)
        next.setDate(next.getDate() + 1)
        const end = Math.min(next.getTime(), to)
        const ms = this.slices.reduce((sum, entry) =>
          sum + Math.max(0, Math.min(end, entry.to) - Math.max(start, entry.from)), 0)
        const key = datePart(start)
        buckets.push({ key, ms, isToday: key === todayKey, label: WEEKDAYS[new Date(start).getDay()] + key.slice(8) })
        cursor.setTime(next.getTime())
      }
      return buckets
    },
    dayPeak() { return Math.max(1, ...this.dayBuckets.map(d => d.ms)) },
    activeDays() { return this.dayBuckets.filter(d => d.ms > 0).length },
    dailyAverage() { return this.activeDays ? Math.round(this.total / this.activeDays) : 0 },
    /** 明细按天分组，日期只在组标题上出现一次 */
    groupedEntries() {
      const groups = []
      const index = {}
      this.visibleEntries.forEach(entry => {
        const key = datePart(entry.from)
        if (index[key] === undefined) {
          index[key] = groups.length
          groups.push({ key, label: key.slice(5) + ' ' + WEEKDAYS[new Date(entry.from).getDay()], ms: 0, items: [] })
        }
        const group = groups[index[key]]
        group.items.push(entry)
        group.ms += entry.to - entry.from
      })
      return groups
    },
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
  async onPullDownRefresh() {
    try { await this.load() } finally { uni.stopPullDownRefresh() }
  },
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
    /**
     * 时长文案。原来「4 小时 0 分钟」「0 分钟」「不足 1 分钟」三套写法并存，
     * 整页读下来满屏的「0 分钟」。整点就只说小时，不再补一个没信息的 0。
     */
    duration(ms) {
      const minutes = Math.floor(ms / 60000)
      if (!minutes) return ms > 0 ? '不足 1 分钟' : '0 分钟'
      const hours = Math.floor(minutes / 60)
      const rest = minutes % 60
      if (!hours) return minutes + ' 分钟'
      return rest ? hours + ' 小时 ' + rest + ' 分钟' : hours + ' 小时'
    },
    /** 柱状图和摘要里用的紧凑写法：3.5h / 40m */
    shortDuration(ms) {
      const minutes = Math.round(ms / 60000)
      if (minutes < 60) return minutes + 'm'
      const hours = minutes / 60
      return (hours >= 10 ? Math.round(hours) : Math.round(hours * 10) / 10) + 'h'
    },
    percent(ms) { return this.total ? Math.round(100 * ms / this.total) + '%' : '0%' },
    projectColor(id) { return PROJECT_COLORS[Math.abs(Number(id) || 0) % PROJECT_COLORS.length] },
    clockLabel(ms) { return timePart(ms) },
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
        // 标签输入框只在「换了另一段计时」时跟着服务端刷新。
        // 每秒的 tick 不会走到这里，但手动刷新会 —— 正在敲的字不该被冲掉。
        const previous = this.active && this.active.id
        this.active = snapshot.active
        if (!this.active) this.activeTag = ''
        else if (this.active.id !== previous) this.activeTag = this.active.tag || ''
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
      // 切项目时标签要清空：标签描述的是「正在做的这件事」，换了项目就不再成立
      const tag = this.active && this.active.projectId === projectId ? this.activeTag : ''
      if (!projectId || !this.active || this.active.projectId !== projectId) this.activeTag = ''
      return this.write('/switch', { method: 'POST', data: { projectId, tag, activeId: this.active ? this.active.id : null } })
    },
    /** 失焦就存，不额外放一个保存按钮 —— 打完标签顺手去点别处是最自然的动作 */
    saveActiveTag() {
      if (!this.active || this.busy) return
      if ((this.active.tag || '') === this.activeTag.trim()) return
      return this.write('/active/tag', { method: 'POST', data: { tag: this.activeTag.trim() } })
    },
    moveProject(id, delta) { return this.write('/projects/' + id + '/move', { method: 'POST', data: { delta } }) },
    archiveProject(project, archived) {
      const run = () => this.write('/projects/' + project.id + '/archive', { method: 'POST', data: { archived } })
      if (!archived) return run()
      uni.showModal({
        title: '归档「' + project.name + '」？',
        content: '它会从计时按钮里消失，已有的记录和统计都保留。随时可以恢复。',
        success: result => { if (result.confirm) run() },
      })
    },
    deleteProject(project) {
      uni.showModal({
        title: '删除「' + project.name + '」？',
        content: '这个项目下还没有任何时间记录，删掉不会影响统计。',
        success: result => { if (result.confirm) this.write('/projects/' + project.id, { method: 'DELETE' }) },
      })
    },
    openEntry(entry) {
      this.error = ''
      const activeStart = this.active && this.active.startedAt > this.range.from
        ? this.active.startedAt : this.now
      const end = Math.min(activeStart, this.range.to - 1)
      const start = end - 3600000
      const fallback = this.livingProjects[0] || this.projects[0]
      if (!entry && !fallback) { this.error = '请先添加一个项目'; return }
      const form = entry ? { ...entry } : {
        id: null, projectId: this.filter || fallback.id,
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

/* 没在计时时也给个占位的表盘，这张卡片才像「计时器」而不是一条空提示 */
.timer-main { min-width: 0; }
.elapsed--idle { color: $text-mute; letter-spacing: 1px; }
.timer--on { box-shadow: inset 0 0 0 2px $primary; }
.live-tag { margin: -4px 0 14px; }

/* 项目按钮是这一页最重要的操作，原来和筛选 chip 长得一模一样。
   加大、左侧一道项目色，一眼看得出这是「开始计时」的入口。 */
.field-label { display: block; margin: 16px 0 8px; font-size: 13px; color: $text-dim; }
.project-btn { flex: 1 1 calc(50% - 6px); min-height: 52px; justify-content: flex-start;
  background: $surface; box-shadow: inset 0 0 0 1px $border; border-left: 4px solid transparent; font-size: 15px; }
.project-btn.selected { background: $primary-tint; color: $primary-deep; box-shadow: inset 0 0 0 1px $primary; }

/* 今日构成条：一条就能看出今天被什么占满了 */
.daybar { display: flex; height: 10px; border-radius: 6px; overflow: hidden; background: $surface-press; margin: 4px 0 2px; }
.daybar-part { height: 100%; }

/* 按天柱状图 */
.days { display: flex; align-items: flex-end; gap: 6px; height: 120px; margin-bottom: 8px; }
.day { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.day-track { width: 100%; height: 72px; display: flex; align-items: flex-end;
  background: $surface-press; border-radius: 6px; overflow: hidden; }
.day-fill { width: 100%; background: $primary; border-radius: 6px; }
.day-label { font-size: 11px; color: $text-dim; }
.day-label--today { color: $primary-deep; font-weight: 650; }
.day-value { font-size: 11px; color: $text-mute; font-variant-numeric: tabular-nums; }

/* 项目圆点：统计、明细、项目页共用同一套颜色 */
.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; }
.summary-name { min-width: 0; overflow: hidden; }

/* 明细按天分组 */
.day-group { margin-bottom: 10px; }
.day-head { display: flex; align-items: center; justify-content: space-between;
  padding: 10px 0 4px; border-bottom: 1px solid $border; }
.day-head__date { font-size: 13px; font-weight: 650; color: $text-dim; }
.entry--tappable { padding-inline: 4px; border-radius: 8px; }
.total .muted:last-child { margin-top: 6px; }
.danger { color: $danger; }
.form-actions .danger { margin-right: auto; }
</style>
