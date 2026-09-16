/**
 * 极简 Markdown → HTML，只服务编辑器预览和文章详情。
 *
 * App 端用 rich-text 渲染，它只认少量标签且不支持 class，所以样式一律写成
 * 内联 style。颜色写成 var(--c-x, 浅色兜底)：这样正文也跟着系统深色翻转，
 * 不会出现「暗色下一片深色底上写深色字」。兜底值 = 浅色，var() 不生效也不会崩。
 * 代码块例外，深色底在明暗两套下都保持——这是各家阅读器的通行做法。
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
        ? `<div style="background:#1e293b;color:#94a3b8;padding:6px 14px;font-size:12px;border-radius:10px 10px 0 0;font-family:monospace">${escapeHtml(lang)}</div>`
        : ''
      const preRadius = lang ? '0 0 10px 10px' : '10px'
      blocks.push(
        '<div style="margin:22px 0">' +
        label +
        `<pre style="background:#0f172a;color:#e2e8f0;padding:14px 16px;border-radius:${preRadius};font-size:13px;line-height:1.7;overflow-x:auto;margin:0">` +
        `<code>${escapeHtml(code)}</code></pre>` +
        '</div>'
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

      const thStyle = 'background:var(--c-surface-2,#e9eff0);font-weight:700;padding:8px 10px;border:1px solid var(--c-border,#e2e9ea);font-size:13px'
      const tdStyle = 'padding:8px 10px;border:1px solid var(--c-border,#e2e9ea);font-size:13px'

      let tbl = '<div style="overflow-x:auto;margin:10px 0"><table style="border-collapse:collapse;width:100%"><thead><tr>'
      headers.forEach((h, i) => {
        const a = aligns[i] || 'left'
        tbl += `<th style="${thStyle};text-align:${a}">${escapeHtml(h)}</th>`
      })
      tbl += '</tr></thead><tbody>'

      bodyLines.trim().split('\n').forEach((line, ri) => {
        const cols = parseRow(line)
        const bgColor = ri % 2 === 1 ? ';background:var(--c-surface-press,#f2f6f6)' : ''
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
    .replace(/^######\s+(.*)$/gm, '<h6 style="font-size:13px;font-weight:700;margin:22px 0 8px;color:var(--c-text-faint,#869aa1);text-transform:uppercase;letter-spacing:0.6px">$1</h6>')
    .replace(/^#####\s+(.*)$/gm,  '<h5 style="font-size:14px;font-weight:700;margin:22px 0 8px;color:var(--c-text-dim,#566a71)">$1</h5>')
    .replace(/^####\s+(.*)$/gm,   '<h4 style="font-size:16px;font-weight:700;margin:24px 0 10px;color:var(--c-text-dim,#566a71)">$1</h4>')
    .replace(/^###\s+(.*)$/gm,    '<h3 style="font-size:18px;font-weight:800;margin:26px 0 10px;color:var(--c-ink,#16232b)">$1</h3>')
    .replace(/^##\s+(.*)$/gm,     '<h2 style="font-size:21px;font-weight:800;margin:28px 0 12px;color:var(--c-ink,#16232b);line-height:1.35">$1</h2>')
    .replace(/^#\s+(.*)$/gm,      '<h1 style="font-size:25px;font-weight:800;margin:30px 0 14px;color:var(--c-ink,#16232b);line-height:1.3">$1</h1>')
    // 引用（支持多行合并）
    .replace(/^&gt;\s?(.*)$/gm,
      '<blockquote style="border-left:4px solid var(--c-primary,#1a1a1a);background:var(--c-primary-tint,rgba(26,26,26,.10));margin:20px 0;padding:14px 18px;border-radius:0 10px 10px 0;color:var(--c-text-dim,#566a71);line-height:1.8">$1</blockquote>')
    // 分隔线
    .replace(/^---+$/gm, '<hr style="border:none;height:1px;background:linear-gradient(90deg,transparent,var(--c-border,#e2e9ea),transparent);margin:18px 0">')
    .replace(/^\*\*\*+$/gm, '<hr style="border:none;height:1px;background:linear-gradient(90deg,transparent,var(--c-border,#e2e9ea),transparent);margin:18px 0">')
    // 任务列表（要在普通列表之前匹配）
    .replace(/^\s*[-*+]\s+\[x\]\s+(.*)$/gm,
      '<div style="margin:8px 0;line-height:1.75;display:flex;align-items:flex-start">' +
      '<span style="display:inline-block;width:18px;height:18px;border-radius:5px;background:var(--c-primary,#1a1a1a);color:var(--c-on-primary,#fff);font-size:12px;text-align:center;line-height:18px;margin-right:10px;flex-shrink:0;margin-top:4px">✓</span>' +
      '<span style="color:var(--c-text-faint,#869aa1);text-decoration:line-through;flex:1">$1</span></div>')
    .replace(/^\s*[-*+]\s+\[\s\]\s+(.*)$/gm,
      '<div style="margin:8px 0;line-height:1.75;display:flex;align-items:flex-start">' +
      '<span style="display:inline-block;width:18px;height:18px;border-radius:5px;border:2px solid var(--c-text-mute,#b9c6c8);margin-right:10px;flex-shrink:0;margin-top:4px;box-sizing:border-box"></span>' +
      '<span style="flex:1">$1</span></div>')
    // 图片、链接：图片留白稍大；链接改主蓝
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g,
      (_, alt, url) => `<img src="${absolutize(url)}" alt="${alt}" style="max-width:100%;height:auto;border-radius:12px;margin:22px 0;display:block">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" style="color:var(--c-primary,#1a1a1a);font-weight:600;word-break:break-all">$1</a>')
    // 行内强调
    .replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    // 删除线
    .replace(/~~([^~\n]+)~~/g, '<del style="color:var(--c-text-faint,#869aa1);text-decoration:line-through">$1</del>')
    // 高亮 ==text==
    .replace(/==([^=\n]+)==/g, '<span style="background:rgba(250,204,21,.32);padding:1px 4px;border-radius:3px">$1</span>')
    // 行内代码
    .replace(/`([^`\n]+)`/g,
      '<code style="background:var(--c-primary-tint,rgba(26,26,26,.10));color:var(--c-primary,#1a1a1a);padding:2px 7px;border-radius:5px;font-size:0.88em;font-family:monospace">$1</code>')
    // 上标 / 下标
    .replace(/\^([^\s^]+)\^/g, '<sup style="font-size:0.78em">$1</sup>')
    .replace(/~([^\s~]+)~/g, '<sub style="font-size:0.78em">$1</sub>')
    // 列表：App 端 rich-text 不认 <ul> 的 list-style-type，用 flex 排出 bullet + 内容，
    // 长文本自动换行到内容列，不会跟 bullet 咬住。有序也同样处理，编号从源码取
    .replace(/^\s*[-*+]\s+(.*)$/gm,
      '<div style="margin:8px 0;line-height:1.75;display:flex;align-items:flex-start">' +
      '<span style="color:var(--c-primary,#1a1a1a);margin-right:12px;margin-left:8px;flex-shrink:0;line-height:1.75">•</span>' +
      '<span style="flex:1;min-width:0">$1</span></div>')
    .replace(/^\s*(\d+)\.\s+(.*)$/gm,
      '<div style="margin:8px 0;line-height:1.75;display:flex;align-items:flex-start">' +
      '<span style="color:var(--c-primary,#1a1a1a);font-weight:600;margin-right:10px;margin-left:6px;flex-shrink:0;line-height:1.75;min-width:20px">$1.</span>' +
      '<span style="flex:1;min-width:0">$2</span></div>')

  // 段落：空行分段，剩下的换行转 <br>
  html = html
    .split(/\n{2,}/)
    .map((chunk) => {
      const t = chunk.trim()
      if (!t) return ''
      // 已经是块级标签的就别再包 p 了
      if (/^<(h[1-6]|ul|ol|div|blockquote|pre|hr|table| BLOCK)/.test(t)) return t
      return `<p style="margin:0 0 22px;line-height:1.85;word-break:break-word">${t.replace(/\n/g, '<br>')}</p>`
    })
    .join('')

  // 把代码块和表格放回去
  return html.replace(/ BLOCK(\d+) /g, (_, i) => blocks[Number(i)] || '')
}
