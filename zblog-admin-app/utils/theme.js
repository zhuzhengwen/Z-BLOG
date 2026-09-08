/**
 * APP 主题色。
 *
 * 大部分页面的色值在样式里写死了（历史原因），这里做不到给整个 App 换皮。
 * 这个模块管的是「响应主题色的那批组件」——底部 tab 栏、以及后续新写的按主题色渲染的地方。
 * 用户在设置页选一个预设，写进本地存储；App.vue 启动时读一次，
 * 之后组件通过 getTheme() 拿当前色，切换时全局广播事件让底 tab 立刻重绘。
 */

const STORAGE_KEY = 'app.themeName'

/** 预设色板：名字 + 主色 + 加深色 + 淡底。加新预设直接往这里加 */
export const THEMES = [
  { name: 'blue',   label: '默认蓝', primary: '#2563eb', deep: '#1d4ed8', tint: 'rgba(37, 99, 235, .10)' },
  { name: 'indigo', label: '靛蓝',   primary: '#4d5edb', deep: '#3a48b8', tint: 'rgba(77, 94, 219, .10)' },
  { name: 'teal',   label: '墨青',   primary: '#12808c', deep: '#0c626c', tint: 'rgba(18, 128, 140, .10)' },
  { name: 'violet', label: '梅紫',   primary: '#7c3aed', deep: '#5b21b6', tint: 'rgba(124, 58, 237, .10)' },
  { name: 'rose',   label: '珊瑚',   primary: '#e11d48', deep: '#9f1239', tint: 'rgba(225, 29, 72, .10)' },
  { name: 'amber',  label: '暖橙',   primary: '#d97706', deep: '#b45309', tint: 'rgba(217, 119, 6, .10)' },
  { name: 'slate',  label: '石墨',   primary: '#334155', deep: '#1e293b', tint: 'rgba(51, 65, 85, .10)' },
]

/** 系统默认走「默认蓝」——正蓝配黑字，跟系统 App 观感一致 */
const DEFAULT_NAME = 'blue'

function findByName(name) {
  return THEMES.find(t => t.name === name) || THEMES.find(t => t.name === DEFAULT_NAME) || THEMES[0]
}

/** 取当前生效的主题（对象） */
export function getTheme() {
  let name = DEFAULT_NAME
  try { name = uni.getStorageSync(STORAGE_KEY) || DEFAULT_NAME } catch (_) { /* 存储不可用就用默认 */ }
  return findByName(name)
}

/** 只取当前主色，图标一类不需要整块的地方用它够了 */
export function getPrimary() {
  return getTheme().primary
}

/**
 * 切换主题：写存储 + 触发全局事件，订阅者（tab 栏等）自己重绘。
 * 用 uni.$emit 而不是 vuex：这个 App 没接 vuex，多一层不值当。
 */
export function setTheme(name) {
  const t = findByName(name)
  try { uni.setStorageSync(STORAGE_KEY, t.name) } catch (_) { /* 存储写失败当次会话仍可用 */ }
  try { uni.$emit('theme:change', t) } catch (_) { /* 环境无事件总线也不炸 */ }
  return t
}
