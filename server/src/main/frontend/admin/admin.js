/**
 * Z-BLOG 后台
 *
 * 认证走 session cookie（HttpOnly，JS 读不到），所有写操作都要带
 * CSRF token —— Spring Security 把它放在 XSRF-TOKEN cookie 里，
 * 我们读出来塞进 X-XSRF-TOKEN 请求头。
 */

const PER_PAGE = 20;

const state = {
  page: 1,
  total: 0,
  query: '',
  editing: null,   // null = 新建，否则是文章 number
};

// ── 工具 ──────────────────────────────────────────────────

const $ = (id) => document.getElementById(id);

function readCookie(name) {
  const hit = document.cookie.split('; ').find((c) => c.startsWith(name + '='));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : '';
}

let toastTimer = null;
function toast(msg, isError) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.toggle('is-error', !!isError);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 统一的请求封装：自动带 CSRF，401 时回到登录页 */
async function api(path, options = {}) {
  const opts = Object.assign({ credentials: 'same-origin', headers: {} }, options);

  if (opts.method && opts.method !== 'GET') {
    const token = readCookie('XSRF-TOKEN');
    if (token) opts.headers['X-XSRF-TOKEN'] = token;
  }
  if (opts.body && !(opts.body instanceof FormData)) {
    opts.headers['Content-Type'] = 'application/json';
  }

  const res = await fetch('/api/admin' + path, opts);

  if (res.status === 401) {
    showLogin();
    throw new Error('未登录');
  }
  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const body = await res.json();
      if (body && body.message) msg = body.message;
    } catch (e) { /* 响应体不是 JSON，用默认文案 */ }
    throw new Error(msg);
  }

  return res.status === 204 ? null : res.json();
}

// ── 视图切换 ──────────────────────────────────────────────

function showLogin() {
  $('login-view').hidden = false;
  $('app-view').hidden = true;
}

function showApp() {
  $('login-view').hidden = true;
  $('app-view').hidden = false;
  showList();
}

function showList() {
  $('list-view').hidden = false;
  $('edit-view').hidden = true;
  loadPosts();
}

function showEditor() {
  $('list-view').hidden = true;
  $('edit-view').hidden = false;
}

// ── 登录 ──────────────────────────────────────────────────

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('login-error');
  err.hidden = true;

  // 先摸一次接口，确保拿到 XSRF-TOKEN cookie
  try { await fetch('/api/admin/csrf', { credentials: 'same-origin' }); } catch (e2) { /* 忽略 */ }

  // Spring Security 的 formLogin 收表单编码，不是 JSON
  const form = new URLSearchParams();
  form.set('username', $('login-user').value);
  form.set('password', $('login-pass').value);

  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-XSRF-TOKEN': readCookie('XSRF-TOKEN'),
      },
      body: form.toString(),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      err.textContent = body.message || '登录失败';
      err.hidden = false;
      return;
    }

    const me = await res.json();
    $('current-user').textContent = me.login || '';
    $('login-pass').value = '';
    showApp();
  } catch (e3) {
    err.textContent = '网络错误：' + e3.message;
    err.hidden = false;
  }
});

$('logout-btn').addEventListener('click', async () => {
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-XSRF-TOKEN': readCookie('XSRF-TOKEN') },
    });
  } catch (e) { /* 就算失败也回登录页 */ }
  showLogin();
});

// ── 列表 ──────────────────────────────────────────────────

async function loadPosts() {
  const tbody = $('post-rows');
  tbody.innerHTML = '<tr><td colspan="7" class="empty">加载中…</td></tr>';

  try {
    const params = new URLSearchParams({ page: state.page, per_page: PER_PAGE });
    if (state.query) params.set('q', state.query);

    const data = await api('/posts?' + params.toString());
    state.total = data.total;

    if (!data.items.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty">${
        state.query ? '没有匹配的文章' : '还没有文章，点右上角新建一篇'
      }</td></tr>`;
    } else {
      tbody.innerHTML = data.items.map(rowHtml).join('');
    }

    const totalPages = Math.max(1, Math.ceil(state.total / PER_PAGE));
    $('page-info').textContent = `第 ${state.page} / ${totalPages} 页 · 共 ${state.total} 篇`;
    $('prev-page').disabled = state.page <= 1;
    $('next-page').disabled = state.page >= totalPages;
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty">${escapeHtml(e.message)}</td></tr>`;
  }
}

function rowHtml(p) {
  const labels = p.labels.slice(0, 3)
    .map((l) => `<span class="tag">${escapeHtml(l)}</span>`).join('');

  return `
  <tr data-number="${p.number}">
    <td>${p.number}</td>
    <td class="cell-title" data-act="edit" title="${escapeHtml(p.title)}">
      ${p.pinned ? '📌 ' : ''}${escapeHtml(p.title)}
    </td>
    <td>${labels || '<span class="tag">无</span>'}</td>
    <td>
      <span class="badge badge--${p.state === 'open' ? 'open' : 'draft'}">
        ${p.state === 'open' ? '已发布' : '草稿'}
      </span>
    </td>
    <td>${p.views}</td>
    <td>${formatDate(p.createdAt)}</td>
    <td class="col-act">
      <button class="btn--link" data-act="edit">编辑</button>
      <button class="btn--link is-danger" data-act="delete">删除</button>
    </td>
  </tr>`;
}

$('post-rows').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const row = e.target.closest('tr');
  const number = Number(row.dataset.number);

  if (btn.dataset.act === 'edit') {
    openEditor(number);
  } else if (btn.dataset.act === 'delete') {
    const title = row.querySelector('.cell-title').textContent.trim();
    if (!confirm(`确定删除《${title}》？\n\n此操作不可撤销，评论也会一并删除。`)) return;
    try {
      await api('/posts/' + number, { method: 'DELETE' });
      toast('已删除');
      loadPosts();
    } catch (err) {
      toast(err.message, true);
    }
  }
});

let searchTimer = null;
$('search-input').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = e.target.value.trim();
    state.page = 1;
    loadPosts();
  }, 300);
});

$('prev-page').addEventListener('click', () => { state.page--; loadPosts(); });
$('next-page').addEventListener('click', () => { state.page++; loadPosts(); });
$('new-btn').addEventListener('click', () => openEditor(null));
$('back-btn').addEventListener('click', showList);

// ── 编辑器 ────────────────────────────────────────────────

async function openEditor(number) {
  state.editing = number;

  $('post-title').value = '';
  $('post-body').value = '';
  $('post-labels').value = '';
  $('post-pinned').checked = false;
  $('upload-status').textContent = '';

  if (number == null) {
    $('edit-badge').textContent = '新建文章';
  } else {
    $('edit-badge').textContent = '加载中…';
    try {
      const p = await api('/posts/' + number);
      $('post-title').value = p.title;
      $('post-body').value = p.body;
      $('post-labels').value = p.labels.join(', ');
      $('post-pinned').checked = p.pinned;
      $('edit-badge').innerHTML =
        `#${p.number} · <span class="badge badge--${p.source === 'local' ? 'local' : 'github'}">` +
        `${p.source === 'local' ? '本地' : '来自 GitHub'}</span>`;
    } catch (e) {
      toast(e.message, true);
      return;
    }
  }

  renderPreview();
  loadLabelChips();
  showEditor();
  $('post-title').focus();
}

async function loadLabelChips() {
  try {
    const names = await api('/labels');
    $('label-chips').innerHTML = names
      .map((n) => `<span class="chip" data-name="${escapeHtml(n)}">+ ${escapeHtml(n)}</span>`)
      .join('');
  } catch (e) {
    $('label-chips').innerHTML = '';
  }
}

$('label-chips').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;

  const input = $('post-labels');
  const current = input.value.split(',').map((s) => s.trim()).filter(Boolean);
  const name = chip.dataset.name;

  if (current.includes(name)) return;
  current.push(name);
  input.value = current.join(', ');
});

async function save(publish) {
  const title = $('post-title').value.trim();
  if (!title) {
    toast('标题不能为空', true);
    $('post-title').focus();
    return;
  }

  const payload = {
    title,
    body: $('post-body').value,
    state: publish ? 'open' : 'closed',
    pinned: $('post-pinned').checked,
    labels: $('post-labels').value.split(',').map((s) => s.trim()).filter(Boolean),
  };

  const isNew = state.editing == null;

  try {
    const saved = await api(isNew ? '/posts' : '/posts/' + state.editing, {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(payload),
    });
    state.editing = saved.number;
    toast(publish ? '已发布' : '已存为草稿');
    showList();
  } catch (e) {
    toast(e.message, true);
  }
}

$('save-btn').addEventListener('click', () => save(true));
$('save-draft-btn').addEventListener('click', () => save(false));

// ── Markdown 预览 ─────────────────────────────────────────

function renderPreview() {
  const md = $('post-body').value;
  const box = $('preview');
  if (typeof marked === 'undefined') {
    box.textContent = md;
    return;
  }
  box.innerHTML = marked.parse(md || '');
}

$('post-body').addEventListener('input', renderPreview);

// ── 编辑器工具条 ──────────────────────────────────────────

document.querySelector('.editor-toolbar').addEventListener('click', (e) => {
  const tool = e.target.closest('.tool');
  if (!tool || tool.id === 'upload-btn') return;

  const ta = $('post-body');
  const { selectionStart: s, selectionEnd: en, value } = ta;
  const selected = value.slice(s, en);

  let next, cursor;
  if (tool.dataset.wrap) {
    const w = tool.dataset.wrap;
    next = value.slice(0, s) + w + selected + w + value.slice(en);
    cursor = s + w.length + selected.length + (selected ? w.length : 0);
  } else if (tool.dataset.prefix) {
    // 前缀类作用于整行
    const lineStart = value.lastIndexOf('\n', s - 1) + 1;
    next = value.slice(0, lineStart) + tool.dataset.prefix + value.slice(lineStart);
    cursor = s + tool.dataset.prefix.length;
  } else {
    return;
  }

  ta.value = next;
  ta.focus();
  ta.setSelectionRange(cursor, cursor);
  renderPreview();
});

// ── 图片上传 ──────────────────────────────────────────────

$('upload-btn').addEventListener('click', () => $('upload-input').click());

$('upload-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  await uploadImage(file);
  e.target.value = '';   // 允许连续上传同一个文件
});

// 直接把图片粘进编辑器
$('post-body').addEventListener('paste', async (e) => {
  const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith('image/'));
  if (!item) return;
  e.preventDefault();
  await uploadImage(item.getAsFile());
});

async function uploadImage(file) {
  const status = $('upload-status');
  status.textContent = '上传中…';

  try {
    const form = new FormData();
    form.append('file', file);

    const data = await api('/upload', { method: 'POST', body: form });

    const ta = $('post-body');
    const pos = ta.selectionStart;
    ta.value = ta.value.slice(0, pos) + data.markdown + ta.value.slice(ta.selectionEnd);
    ta.focus();
    ta.setSelectionRange(pos + data.markdown.length, pos + data.markdown.length);

    renderPreview();
    status.textContent = '已插入';
    setTimeout(() => { status.textContent = ''; }, 2000);
  } catch (err) {
    status.textContent = '';
    toast(err.message, true);
  }
}

// Ctrl/Cmd + S 保存
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's' && !$('edit-view').hidden) {
    e.preventDefault();
    save(true);
  }
});

// ── 启动：先问问自己登没登 ────────────────────────────────

(async function boot() {
  try {
    const me = await api('/me');
    $('current-user').textContent = me.login || '';
    showApp();
  } catch (e) {
    showLogin();   // api() 在 401 时已经切过视图了，这里兜底
  }
})();
