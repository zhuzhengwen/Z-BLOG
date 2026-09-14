/**
 * APP 主题色。
 *
 * 大部分页面的色值在样式里写死了（历史原因），这里做不到给整个 App 换皮。
 * 这个模块管的是「响应主题色的那批组件」——底部 tab 栏、以及后续新写的按主题色渲染的地方。
 * 用户在设置页选一个预设（或用色相拖条自定一个），写进本地存储；
 * App.vue 启动时读一次，之后组件通过 getTheme() 拿当前色，
 * 切换时全局广播事件让底 tab 立刻重绘。
 */

// 老的键，只存预设名，兼容早前版本
const STORAGE_KEY_NAME = 'app.themeName'
// 新键：直接存整支自定义主题（primary/deep/tint），支持任意 hex
const STORAGE_KEY_CUSTOM = 'app.themeCustom'

/** 预设色板：名字 + 主色 + 加深色 + 淡底。加新预设直接往这里加 */
export const THEMES = [
  { name: 'ink',    label: '墨黑',   primary: '#1a1a1a', deep: '#000000', tint: 'rgba(26, 26, 26, .10)' },
  { name: 'blue',   label: '默认蓝', primary: '#2563eb', deep: '#1d4ed8', tint: 'rgba(37, 99, 235, .10)' },
  { name: 'indigo', label: '靛蓝',   primary: '#4d5edb', deep: '#3a48b8', tint: 'rgba(77, 94, 219, .10)' },
  { name: 'teal',   label: '墨青',   primary: '#12808c', deep: '#0c626c', tint: 'rgba(18, 128, 140, .10)' },
  { name: 'violet', label: '梅紫',   primary: '#7c3aed', deep: '#5b21b6', tint: 'rgba(124, 58, 237, .10)' },
  { name: 'rose',   label: '珊瑚',   primary: '#e11d48', deep: '#9f1239', tint: 'rgba(225, 29, 72, .10)' },
  { name: 'amber',  label: '暖橙',   primary: '#d97706', deep: '#b45309', tint: 'rgba(217, 119, 6, .10)' },
  { name: 'slate',  label: '石墨',   primary: '#334155', deep: '#1e293b', tint: 'rgba(51, 65, 85, .10)' },
]

/** 系统默认走「墨黑」——三端统一品牌主色（以博客 PC 浅色为参考） */
const DEFAULT_NAME = 'ink'

function findByName(name) {
  return THEMES.find(t => t.name === name) || THEMES.find(t => t.name === DEFAULT_NAME) || THEMES[0]
}

/** 取当前生效的主题（对象）：优先看自定义，再退回预设名 */
export function getTheme() {
  try {
    const custom = uni.getStorageSync(STORAGE_KEY_CUSTOM)
    if (custom && custom.primary) {
      return { name: 'custom', label: '自定义', primary: custom.primary, deep: custom.deep, tint: custom.tint }
    }
  } catch (_) { /* 读不到就走预设 */ }
  let name = DEFAULT_NAME
  try { name = uni.getStorageSync(STORAGE_KEY_NAME) || DEFAULT_NAME } catch (_) { /* 存储不可用就用默认 */ }
  return findByName(name)
}

/** 只取当前主色，图标一类不需要整块的地方用它够了 */
export function getPrimary() {
  return getTheme().primary
}

/**
 * 切换到预设主题：写存储 + 触发全局事件，订阅者（tab 栏等）自己重绘。
 * 会顺手把之前的「自定义」记录抹掉，避免下次读回来还是自定义。
 */
export function setTheme(name) {
  const t = findByName(name)
  try { uni.setStorageSync(STORAGE_KEY_NAME, t.name) } catch (_) { /* 存储写失败当次会话仍可用 */ }
  try { uni.removeStorageSync(STORAGE_KEY_CUSTOM) } catch (_) { /* 没自定义就没得清 */ }
  try { uni.$emit('theme:change', t) } catch (_) { /* 环境无事件总线也不炸 */ }
  return t
}

/**
 * 用一支任意 hex 覆盖主题：拖色相条 / 输入 hex 时调用。
 * 自动算加深色和淡底，不用调用方再算一遍。
 */
export function setCustomTheme(hex) {
  const primary = normalizeHex(hex)
  if (!primary) return null
  const rgb = hexToRgb(primary)
  const deep = rgbToHex(darken(rgb, 0.18))
  const tint = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, .10)`
  const t = { name: 'custom', label: '自定义', primary, deep, tint }
  try { uni.setStorageSync(STORAGE_KEY_CUSTOM, { primary, deep, tint }) } catch (_) {}
  try { uni.$emit('theme:change', t) } catch (_) {}
  return t
}

// ── 颜色工具 ────────────────────────────────────────────

/** 规整成 #rrggbb；不合法返回空串 */
function normalizeHex(s) {
  if (!s) return ''
  let h = String(s).trim().replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map(c => c + c).join('')
  if (!/^[0-9a-f]{6}$/i.test(h)) return ''
  return '#' + h.toLowerCase()
}

function hexToRgb(hex) {
  const h = hex.replace('#', '')
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  }
}

function rgbToHex({ r, g, b }) {
  const to2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return '#' + to2(r) + to2(g) + to2(b)
}

/** 简单加深：把三通道各乘 (1 - amount) */
function darken({ r, g, b }, amount) {
  const k = 1 - amount
  return { r: r * k, g: g * k, b: b * k }
}

/**
 * HSL → hex。饱和度和明度给固定值，只让色相跟着拖条走，
 * 拉出来的都是「像样的」颜色，不会拖到发白发灰。
 */
export function hslToHex(h, s = 0.72, l = 0.5) {
  const _h = ((h % 360) + 360) % 360 / 360
  const _s = Math.max(0, Math.min(1, s))
  const _l = Math.max(0, Math.min(1, l))
  const q = _l < 0.5 ? _l * (1 + _s) : _l + _s - _l * _s
  const p = 2 * _l - q
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  const r = hue2rgb(p, q, _h + 1 / 3) * 255
  const g = hue2rgb(p, q, _h) * 255
  const b = hue2rgb(p, q, _h - 1 / 3) * 255
  return rgbToHex({ r, g, b })
}
