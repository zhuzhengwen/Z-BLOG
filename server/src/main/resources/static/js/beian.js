/**
 * 页脚的备案号。
 *
 * 三个前台页面（门户、博客、照片墙）都要显示它，各写一份的话，
 * 哪天备案查询地址又搬家就得改三处 —— 上一次公安备案从
 * www.beian.gov.cn 搬到 beian.mps.gov.cn 就是这么漏掉一处的。
 *
 * 数据来自 /api/site/config 的 beian 段（站长在后台「站点 → 备案信息」里填），
 * 拿不到就退回 config.js 里那份静态配置 —— 部署在 GitHub Pages 上时
 * 压根没有后端可问。
 */
(function (global) {
  'use strict';

  const ICONS = {
    // 显示器：工信部 ICP
    icp: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/>' +
      '<line x1="12" y1="17" x2="12" y2="21"/></svg>',
    // 盾牌：公安网备
    police: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  };

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /**
   * 生成两条备案链接的 HTML。备案要求号码必须可点击跳到对应的查询页，
   * 所以这里不提供「只显示号码不给链接」的形态。
   */
  function html(data) {
    const b = data || {};
    const items = [];

    if (b.icp) {
      items.push(link('https://beian.miit.gov.cn/', ICONS.icp, b.icp));
    }
    if (b.police) {
      // 有备案编号才拼得出具体那一条的查询地址，没有就退回首页
      const href = b.policeCode
        ? 'https://beian.mps.gov.cn/#/query/webSearch?code=' + encodeURIComponent(b.policeCode)
        : 'https://beian.mps.gov.cn/';
      items.push(link(href, ICONS.police, b.police));
    }

    return items.join('');
  }

  function link(href, icon, text) {
    return '<a class="beian-item" href="' + escapeHtml(href) +
      '" target="_blank" rel="noopener noreferrer">' + icon + escapeHtml(text) + '</a>';
  }

  /** 填进某个容器；没有备案号就把容器整个藏起来，别留一条空行 */
  function render(target, data) {
    const el = typeof target === 'string' ? document.getElementById(target) : target;
    if (!el) return;

    const markup = html(data);
    el.innerHTML = markup;
    el.hidden = !markup;
  }

  global.ZBeian = { render, html };
})(window);
