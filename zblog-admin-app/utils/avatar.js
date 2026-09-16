/**
 * 没头像时的占位色。
 *
 * 以前占位头像一律刷品牌主色，于是消息列表变成一整列一模一样的黑方块——
 * 扫一眼谁也认不出谁，整屏也压得很沉。改成「按账号取一支固定色」：同一个人
 * 永远是同一支色，列表就有了辨识度，也不再是一堵墙。
 *
 * 色板是一组同饱和、同明度的宝石色，彼此和谐、各有辨识；深色模式下整体
 * 压暗一档，免得在暗底上几块高饱和色跳出来刺眼。
 *
 * 用法：给占位头像元素加内联 `background: avatarBg(login)`，
 * 字母颜色固定白（这几支色明暗两套下都够深，白字对比度都够）。
 */

import { isDark } from './theme.js'

// [浅色起, 浅色止, 暗色起, 暗色止]
const PALETTE = [
  ['#17919c', '#0f6b74', '#137680', '#0c565d'],  // 青（品牌）
  ['#3aa0e8', '#2472c7', '#2f83bf', '#1d5ea3'],  // 天蓝
  ['#8b78e6', '#6a53c9', '#7263bd', '#5744a4'],  // 紫罗兰
  ['#f2ab3c', '#d9822b', '#c78b30', '#b06a23'],  // 琥珀
  ['#f2617a', '#dc4257', '#c75065', '#b33647'],  // 玫瑰
  ['#35b98a', '#1f9d6b', '#2b9771', '#198057'],  // 翡翠
  ['#e8734a', '#c95331', '#be5f3d', '#a34428'], // 赤陶
  ['#5f8fd6', '#3f6cb3', '#4e769f', '#345a93'],  // 黛蓝
]

/** 把任意字符串摊成一个稳定的下标：同一个 login 每次都落在同一支色上 */
function hashOf(seed) {
  const s = String(seed || '')
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100000
  return h
}

/** 占位头像底色（渐变字符串，直接塞进内联 style 的 background） */
export function avatarBg(seed) {
  const p = PALETTE[hashOf(seed) % PALETTE.length]
  const dark = isDark()
  return 'linear-gradient(135deg, ' + (dark ? p[2] : p[0]) + ' 0%, ' + (dark ? p[3] : p[1]) + ' 100%)'
}

/** 取名字的首字（中文一个字、英文一个大写字母），拿不到给个问号 */
export function initialOf(name, fallback) {
  const s = String(name || fallback || '').trim()
  return s ? s.charAt(0).toUpperCase() : '?'
}
