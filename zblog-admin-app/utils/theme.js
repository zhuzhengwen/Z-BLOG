/**
 * APP 主题色 + 深色模式。
 *
 * 用户在设置页选一个预设（或用色相拖条自定一个），写进本地存储。
 * 取色走 getTheme()；真正「上色」走 applyThemeVars()——它把主色一族写成
 * CSS 变量挂到根节点，样式里的 $primary/$primary-tint/$on-primary 全指向
 * 这几个变量，所以换主题是整屏一起换，不是只换底 tab。
 *
 * app-plus 每个页面是独立 webview（各有各的 document），所以 main.js 里挂了
 * 全局 mixin，每页 onLoad 都会再注入一次；切换主题时另有事件广播即时重绘。
 *
 * 深色由系统决定（prefers-color-scheme）：明暗两套色值在 App.vue，
 * 主色则在这里按亮度自动提亮，免得「墨黑」放到暗底上直接消失。
 */

// 老的键，只存预设名，兼容早前版本
const STORAGE_KEY_NAME = 'app.themeName'
// 新键：直接存整支自定义主题（primary/deep/tint），支持任意 hex
const STORAGE_KEY_CUSTOM = 'app.themeCustom'

/** 预设色板：名字 + 主色 + 加深色 + 淡底。加新预设直接往这里加 */
export const THEMES = [
  { name: 'ink',    label: '墨黑',   primary: '#1a1a1a', deep: '#000000', tint: 'rgba(26, 26, 26, .10)' },
  { name: 'blue',   label: '默认蓝', primary: '#0863de', deep: '#114abd', tint: 'rgba(8, 99, 222, .10)' },
  { name: 'indigo', label: '靛蓝',   primary: '#4d5edb', deep: '#3a48b8', tint: 'rgba(77, 94, 219, .10)' },
  { name: 'teal',   label: '墨青',   primary: '#12808c', deep: '#0c626c', tint: 'rgba(18, 128, 140, .10)' },
  { name: 'violet', label: '梅紫',   primary: '#7c3aed', deep: '#5b21b6', tint: 'rgba(124, 58, 237, .10)' },
  { name: 'rose',   label: '珊瑚',   primary: '#e11d48', deep: '#9f1239', tint: 'rgba(225, 29, 72, .10)' },
  { name: 'amber',  label: '暖橙',   primary: '#d97706', deep: '#b45309', tint: 'rgba(217, 119, 6, .10)' },
  { name: 'slate',  label: '石墨',   primary: '#334155', deep: '#1e293b', tint: 'rgba(51, 65, 85, .10)' },
]

const DEFAULT_NAME = 'blue'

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
  applyThemeVars(t)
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
  applyThemeVars(t)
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

// ── 深色模式 ────────────────────────────────────────────

/**
 * 当前系统是不是深色。
 * 优先问 webview 自己的 matchMedia（App/H5 都在 webview 里跑，最准），
 * 拿不到再退回 uni 的系统信息（osTheme/theme）。都拿不到当浅色。
 */
export function isDark() {
  try {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches
    }
  } catch (_) { /* 无 window 的端走下面 */ }
  try {
    const info = uni.getSystemInfoSync()
    return (info.osTheme || info.theme) === 'dark'
  } catch (_) { return false }
}

// ── 运行时主题注入 ──────────────────────────────────────

/**
 * 把当前主题写成 CSS 变量挂到根节点上。
 *
 * 为什么需要：样式里的 $primary 编译成 var(--c-primary)，默认值在 App.vue，
 * 是「墨黑/暗色蓝」这支固定色；用户在设置页挑的颜色以前只喂给了底 tab，
 * 全站其实没变。这里把它写到 documentElement 的行内样式上——行内优先级
 * 高于 App.vue 里的选择器，于是整屏（按钮、链接、选中态、淡底）一起跟着换。
 *
 * app-plus 里每个页面是独立 webview，各有各的 document，所以不能只在启动时
 * 调一次：main.js 挂了个全局 mixin，每个页面 onLoad 都会再调一遍。
 *
 * 深色下会把主色提亮：墨黑这类深色直接放到暗背景上根本看不见。
 */
export function applyThemeVars(theme) {
  const t = theme || getTheme()
  if (!t || !t.primary) return
  const dark = isDark()
  const primary = dark ? forDark(t.primary) : t.primary
  const rgb = hexToRgb(primary)
  const deep = dark ? rgbToHex(darken(rgb, 0.16)) : (t.deep || rgbToHex(darken(rgb, 0.18)))
  const vars = {
    '--c-primary': primary,
    '--c-primary-deep': deep,
    '--c-primary-rgb': rgb.r + ', ' + rgb.g + ', ' + rgb.b,
    '--c-primary-tint': 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', ' + (dark ? '.16' : '.10') + ')',
    // 主色块上的前景：按主色亮度自动选黑或白，保证对比度够
    '--c-on-primary': onPrimary(rgb),
  }
  try {
    const root = document.documentElement
    Object.keys(vars).forEach(k => root.style.setProperty(k, vars[k]))
  } catch (_) { /* 没有 DOM 的端（nvue/小程序）就退回 App.vue 的默认主色 */ }
}

/** 取当前生效的主色实际值（已按深色调整），给 JS 画图标用 */
export function effectivePrimary() {
  const t = getTheme()
  return isDark() ? forDark(t.primary) : t.primary
}

/**
 * 把一支颜色调整到「能放在暗背景上」：亮度不足就整体提亮到 L≈0.64，
 * 纯黑/纯灰这种没有色相的，直接给回暗色默认蓝，免得提亮成一片死灰。
 */
function forDark(hex) {
  const rgb = hexToRgb(normalizeHex(hex) || '#1a1a1a')
  const { h, s, l } = rgbToHsl(rgb)
  if (s < 0.12) return '#6e9bf8'          // 墨黑 / 石墨：暗色下换成暗色主题蓝
  if (l >= 0.58) return normalizeHex(hex) // 本来就够亮，原样用
  return hslToHex(h * 360, Math.max(s, 0.55), 0.64)
}

/** Use linear sRGB luminance to keep labels legible on custom theme colors. */
function luminance({ r, g, b }) {
  const linear = value => {
    const channel = value / 255
    return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

function onPrimary(rgb) {
  const light = luminance(rgb)
  const dark = luminance({ r: 17, g: 23, b: 32 })
  const darkContrast = (light + 0.05) / (dark + 0.05)
  const whiteContrast = 1.05 / (light + 0.05)
  if (whiteContrast >= darkContrast && whiteContrast >= 4.5) return '#ffffff'
  return darkContrast >= 4.5 ? '#111720' : '#000000'
}

function rgbToHsl({ r, g, b }) {
  const _r = r / 255, _g = g / 255, _b = b / 255
  const max = Math.max(_r, _g, _b), min = Math.min(_r, _g, _b)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h
  if (max === _r) h = ((_g - _b) / d + (_g < _b ? 6 : 0)) / 6
  else if (max === _g) h = ((_b - _r) / d + 2) / 6
  else h = ((_r - _g) / d + 4) / 6
  return { h, s, l }
}
