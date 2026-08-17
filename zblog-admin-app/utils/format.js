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

/** 正文摘要：抹掉 Markdown 记号，压成一行 */
export function excerpt(markdown = '', maxLen = 60) {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>~\-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  return text.length > maxLen ? text.slice(0, maxLen) + '…' : text
}

/** 不含空白的字数，编辑器右下角那个计数 */
export function charCount(text = '') {
  return text.replace(/\s/g, '').length
}
