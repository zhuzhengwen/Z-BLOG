/**
 * 极简 Markdown → HTML，只服务编辑器预览和文章详情。
 *
 * App 端用 rich-text 渲染，它只认少量标签且不支持 class，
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

  const blocks = []   // 代码块、表格先抽走，免得内部符号被后面的规则误伤

  let html = text
    .replace(/\r\n/g, '\n')

    // ── 围栏代码块（带可选语言标签）──────────────────────────
    .replace(/```([\w]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const label = lang
        ? `<div style="background:#1e293b;color:#94a3b8;padding:4px 12px;font-size:11px;border-radius:8px 8px 0 0;font-family:monospace">${escapeHtml(lang)}</div>`
        : ''
      const preRadius = lang ? '0 0 8px 8px' : '8px'
      blocks.push(
        label +
        `<pre style="background:#0f172a;color:#e2e8f0;padding:12px;border-radius:${preRadius};font-size:13px;line-height:1.6;overflow-x:auto">` +
        `<code>${escapeHtml(code)}</code></pre>`
      )
      return ` BLOCK${blocks.length - 1} `
    })

    // ── 表格（GFM：| 列 | 列 | 分隔行 | 数据行 ）───────────────
    .replace(/^(\|.+\|)\n(\|[\s:|-]+\|)\n((?:\|.+\|\n?)+)/gm, (match, headerLine, sepLine, bodyLines) => {
      const parseRow = (line) =>
        line.replace(/^\||\|$/g, '').split('|').map(c => c.trim())

      const headers = parseRow(headerLine)
      // 解析对齐
      const seps = parseRow(sepLine)
      const aligns = seps.map(s => {
        if (/^:-+:$/.test(s)) return 'center'
        if (/^-+:$/.test(s))  return 'right'
        return 'left'
      })

      const thStyle = 'background:#f1f5f9;font-weight:700;padding:8px 10px;border:1px solid #e2e8f0;font-size:13px'
      const tdStyle = 'padding:8px 10px;border:1px solid #e2e8f0;font-size:13px'

      let tbl = '<div style="overflow-x:auto;margin:10px 0"><table style="border-collapse:collapse;width:100%"><thead><tr>'
      headers.forEach((h, i) => {
        const a = aligns[i] || 'left'
        tbl += `<th style="${thStyle};text-align:${a}">${escapeHtml(h)}</th>`
      })
      tbl += '</tr></thead><tbody>'

      bodyLines.trim().split('\n').forEach((line, ri) => {
        const cols = parseRow(line)
        const bgColor = ri % 2 === 1 ? ';background:#f8fafc' : ''
        tbl += '<tr>'
        cols.forEach((c, i) => {
          const a = aligns[i] || 'left'
          tbl += `<td style="${tdStyle};text-align:${a}${bgColor}">${escapeHtml(c)}</td>`
        })
        tbl += '</tr>'
      })

      tbl += '</tbody></table></div>'
      blocks.push(tbl)
      return ` BLOCK${blocks.length - 1} `
    })

  html = escapeHtml(html)
    // 标题（h1 ~ h6）
    .replace(/^######\s+(.*)$/gm, '<h6 style="font-size:12px;font-weight:700;margin:14px 0 6px;color:#8f9fa4;text-transform:uppercase;letter-spacing:0.5px">$1</h6>')
    .replace(/^#####\s+(.*)$/gm,  '<h5 style="font-size:13px;font-weight:700;margin:14px 0 6px;color:#6b7e85">$1</h5>')
    .replace(/^####\s+(.*)$/gm,   '<h4 style="font-size:15px;font-weight:700;margin:16px 0 8px;color:#465a61">$1</h4>')
    .replace(/^###\s+(.*)$/gm,    '<h3 style="font-size:17px;font-weight:700;margin:18px 0 8px">$1</h3>')
    .replace(/^##\s+(.*)$/gm,     '<h2 style="font-size:19px;font-weight:700;margin:20px 0 10px">$1</h2>')
    .replace(/^#\s+(.*)$/gm,      '<h1 style="font-size:22px;font-weight:800;margin:20px 0 10px">$1</h1>')
    // 引用（支持多行合并）
    .replace(/^&gt;\s?(.*)$/gm,
      '<blockquote style="border-left:3px solid #12808c;background:#e6f2f3;margin:10px 0;padding:8px 12px;color:#465a61">$1</blockquote>')
    // 分隔线
    .replace(/^---+$/gm, '<hr style="border:none;height:1px;background:linear-gradient(90deg,transparent,#d1dde0,transparent);margin:18px 0">')
    .replace(/^\*\*\*+$/gm, '<hr style="border:none;height:1px;background:linear-gradient(90deg,transparent,#d1dde0,transparent);margin:18px 0">')
    // 任务列表（要在普通列表之前匹配）
    .replace(/^\s*[-*+]\s+\[x\]\s+(.*)$/gm,
      '<div style="margin:6px 0 6px 12px;line-height:1.7;display:flex;align-items:center">' +
      '<span style="display:inline-block;width:16px;height:16px;border-radius:4px;background:#12808c;color:#fff;font-size:11px;text-align:center;line-height:16px;margin-right:8px;flex-shrink:0">✓</span>' +
      '<span style="color:#8f9fa4;text-decoration:line-through">$1</span></div>')
    .replace(/^\s*[-*+]\s+\[\s\]\s+(.*)$/gm,
      '<div style="margin:6px 0 6px 12px;line-height:1.7;display:flex;align-items:center">' +
      '<span style="display:inline-block;width:16px;height:16px;border-radius:4px;border:1.5px solid #c0cdd0;margin-right:8px;flex-shrink:0"></span>' +
      '<span>$1</span></div>')
    // 图片、链接
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g,
      (_, alt, url) => `<img src="${absolutize(url)}" alt="${alt}" style="max-width:100%;border-radius:8px;margin:8px 0">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" style="color:#12808c;font-weight:600">$1</a>')
    // 行内强调
    .replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    // 删除线
    .replace(/~~([^~\n]+)~~/g, '<del style="color:#8f9fa4;text-decoration:line-through">$1</del>')
    // 高亮 ==text==
    .replace(/==([^=\n]+)==/g, '<span style="background:rgba(250,204,21,.32);padding:1px 4px;border-radius:3px">$1</span>')
    // 行内代码
    .replace(/`([^`\n]+)`/g,
      '<code style="background:#e6f2f3;color:#12808c;padding:2px 6px;border-radius:4px;font-size:13px">$1</code>')
    // 上标 / 下标
    .replace(/\^([^\s^]+)\^/g, '<sup style="font-size:0.78em">$1</sup>')
    .replace(/~([^\s~]+)~/g, '<sub style="font-size:0.78em">$1</sub>')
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
      if (/^<(h[1-6]|ul|ol|div|blockquote|pre|hr|table| BLOCK)/.test(t)) return t
      return `<p style="margin:10px 0;line-height:1.75">${t.replace(/\n/g, '<br>')}</p>`
    })
    .join('')

  // 把代码块和表格放回去
  return html.replace(/ BLOCK(\d+) /g, (_, i) => blocks[Number(i)] || '')
}
