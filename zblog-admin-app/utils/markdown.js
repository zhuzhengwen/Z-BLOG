/**
 * 极简 Markdown → HTML，只服务编辑器的预览。
 *
 * 不追求完整实现：App 端用 rich-text 渲染，它只认少量标签且不支持 class，
 * 所以样式一律写成内联 style。
 */

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export function renderMarkdown(text = '', serverBase = '') {
  if (!text) return ''

  // 相对路径的图片（后端上传返回的就是 /uploads/xxx）得补上服务器地址才显示得出来
  const absolutize = (url) =>
    /^https?:\/\//i.test(url) || !serverBase ? url : serverBase + url

  const blocks = []   // 代码块先抽走，免得内部符号被后面的规则误伤

  let html = text
    .replace(/\r\n/g, '\n')
    .replace(/```[\w]*\n([\s\S]*?)```/g, (_, code) => {
      blocks.push(
        `<pre style="background:#0f172a;color:#e2e8f0;padding:12px;border-radius:8px;font-size:13px">` +
        `<code>${escapeHtml(code)}</code></pre>`
      )
      return ` BLOCK${blocks.length - 1} `
    })

  html = escapeHtml(html)
    // 标题
    .replace(/^###\s+(.*)$/gm, '<h3 style="font-size:17px;font-weight:700;margin:18px 0 8px">$1</h3>')
    .replace(/^##\s+(.*)$/gm,  '<h2 style="font-size:19px;font-weight:700;margin:20px 0 10px">$1</h2>')
    .replace(/^#\s+(.*)$/gm,   '<h1 style="font-size:22px;font-weight:800;margin:20px 0 10px">$1</h1>')
    // 引用
    .replace(/^&gt;\s?(.*)$/gm,
      '<blockquote style="border-left:3px solid #12808c;background:#e6f2f3;margin:10px 0;padding:8px 12px;color:#465a61">$1</blockquote>')
    // 分隔线
    .replace(/^---+$/gm, '<hr style="border:none;border-top:1px solid #e2e9ea;margin:18px 0">')
    // 图片、链接
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g,
      (_, alt, url) => `<img src="${absolutize(url)}" alt="${alt}" style="max-width:100%;border-radius:8px;margin:8px 0">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" style="color:#12808c">$1</a>')
    // 行内强调
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/`([^`\n]+)`/g,
      '<code style="background:#e6f2f3;color:#12808c;padding:1px 5px;border-radius:4px;font-size:13px">$1</code>')
    // 列表：App 端 rich-text 不认 <ul> 的 list-style-type，硬拼一个圆点。
    // 有序列表沿用源码里的编号；rich-text 也不给 <ol> 自动加序号。
    .replace(/^\s*[-*+]\s+(.*)$/gm,
      '<div style="margin:6px 0 6px 32px;text-indent:-16px;line-height:1.7">• $1</div>')
    .replace(/^\s*(\d+)\.\s+(.*)$/gm,
      '<div style="margin:6px 0 6px 32px;text-indent:-24px;line-height:1.7">$1. $2</div>')

  // 段落：空行分段，剩下的换行转 <br>
  html = html
    .split(/\n{2,}/)
    .map((chunk) => {
      const t = chunk.trim()
      if (!t) return ''
      // 已经是块级标签的就别再包 p 了
      if (/^<(h[1-3]|ul|ol|div|blockquote|pre|hr| BLOCK)/.test(t)) return t
      return `<p style="margin:10px 0;line-height:1.75">${t.replace(/\n/g, '<br>')}</p>`
    })
    .join('')

  // 把代码块放回去
  return html.replace(/ BLOCK(\d+) /g, (_, i) => blocks[Number(i)] || '')
}
