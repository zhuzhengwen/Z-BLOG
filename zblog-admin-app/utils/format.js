/** 列表用的相对时间："刚刚 / 3 小时前 / 2026-08-02" */
export function relativeDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''

  const diff = (Date.now() - d.getTime()) / 1000
  if (diff < 60)    return '刚刚'
  if (diff < 3600)  return `${Math.floor(diff / 60)} 分钟前`
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`
  if (diff < 604800) return `${Math.floor(diff / 86400)} 天前`
  return absoluteDate(iso)
}

/** "2026-08-02" */
export function absoluteDate(iso) {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/**
 * 聊天气泡里的时间标签。
 * 今天只显示 HH:mm，昨天显示「昨天 HH:mm」，更早显示完整日期 + 时间。
 */
export function chatTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''

  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const time = hh + ':' + mm

  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const diff = (today - day) / 86400000

  if (diff === 0) return time
  if (diff === 1) return '昨天 ' + time
  if (diff < 7) {
    const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
    return weekday[d.getDay()] + ' ' + time
  }
  const p = (n) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + time
}

/**
 * 正文摘要：抹掉 Markdown 记号、截断，换行保留。
 *
 * 原先连 \n 一起压成空格，作者分好的段到了卡片上全挤成一行。空行压成一个
 * 换行（摘要就几十个字，留空行是浪费），横向空白照旧压成一个空格。
 * 和后端 SocialService#excerpt 同一套规则。
 */
export function excerpt(markdown = '', maxLen = 60) {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>~\-]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/(?:[^\S\n]*\n[^\S\n]*)+/g, '\n')
    .trim()

  return text.length > maxLen ? text.slice(0, maxLen) + '…' : text
}

/** 不含空白的字数，编辑器右下角那个计数 */
export function charCount(text = '') {
  return text.replace(/\s/g, '').length
}

/**
 * 轻触反馈。
 * 只用在「确实发生了状态切换」的动作上（切 tab、发出一条消息），
 * 不要给普通列表点击加——每点一下都震会很烦。
 * 系统关了震动或不支持时静默失败，不影响主流程。
 */
export function tapFeedback() {
  try { uni.vibrateShort({ type: 'light' }) } catch (_) { /* 不支持就算了 */ }
}
