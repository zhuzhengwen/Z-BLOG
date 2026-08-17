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

/** 所有一级视图；edit-view 是文章列表的子页面，不在顶栏出现 */
const VIEWS = ['list', 'edit', 'menus', 'labels', 'photos', 'profile'];

/** 切到某个视图并高亮对应的顶栏标签 */
function showView(name) {
  VIEWS.forEach((v) => { $(v + '-view').hidden = v !== name; });

  // 编辑器属于「文章」这一栏，高亮不跟着切走
  const active = name === 'edit' ? 'list' : name;
  document.querySelectorAll('#main-tabs .tab').forEach((t) => {
    t.classList.toggle('is-active', t.dataset.view === active);
  });
}

function showApp() {
  $('login-view').hidden = true;
  $('app-view').hidden = false;
  showList();
}

function showList() {
  showView('list');
  loadPosts();
}

function showEditor() {
  showView('edit');
}

$('main-tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (!tab) return;

  const view = tab.dataset.view;
  if (view === 'list')        showList();
  else if (view === 'menus')  { showView('menus');  loadMenus();  }
  else if (view === 'labels') { showView('labels'); loadLabels(); }
  else if (view === 'photos') { showView('photos'); loadPhotos(); }
  else if (view === 'profile'){ showView('profile'); loadProfile(); }
});

// ── 登录 ──────────────────────────────────────────────────

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('login-error');
  err.hidden = true;

  const submitBtn = e.target.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = '登录中…';
  const resetBtn = () => { submitBtn.disabled = false; submitBtn.textContent = '登录'; };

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
  } finally {
    resetBtn();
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

/** 加载骨架屏：宽度错落的灰条，比一句"加载中"更接近最终形态 */
function skeletonRows(n = 6) {
  const widths = [28, 72, 55, 44, 30, 62];
  let html = '';
  for (let i = 0; i < n; i++) {
    const w = widths[i % widths.length];
    html += `<tr>
      <td><span class="sk" style="width:26px"></span></td>
      <td><span class="sk" style="width:${w}%"></span></td>
      <td><span class="sk" style="width:80px"></span></td>
      <td><span class="sk" style="width:48px"></span></td>
      <td><span class="sk" style="width:24px"></span></td>
      <td><span class="sk" style="width:70px"></span></td>
      <td></td>
    </tr>`;
  }
  return html;
}

async function loadPosts() {
  const tbody = $('post-rows');
  tbody.innerHTML = skeletonRows();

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
  <tr data-number="${p.number}" data-title="${escapeHtml(p.title)}">
    <td>${p.number}</td>
    <td class="cell-title" data-act="edit" title="${escapeHtml(p.title)}">
      ${p.pinned ? '<span class="pin">置顶</span>' : ''}${escapeHtml(p.title)}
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
    const title = row.dataset.title || row.querySelector('.cell-title').textContent.trim();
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

// 本地草稿：编辑中的内容随手落到 localStorage，防止误关页面丢稿。
// 保存成功后清除；打开编辑器时若有残留草稿且与服务器内容不同则恢复。

function draftKey(number) {
  return 'zblog:draft:' + (number == null ? 'new' : number);
}

function snapshotEditor() {
  return {
    title: $('post-title').value,
    body: $('post-body').value,
    labels: $('post-labels').value,
    pinned: $('post-pinned').checked,
    // 存成排好序的字符串，比对时不必逐项比数组
    menus: selectedMenuIds().sort((a, b) => a - b).join(','),
  };
}

let draftTimer = null;
function queueDraftSave() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    if ($('edit-view').hidden) return;
    const snap = snapshotEditor();
    if (!snap.title && !snap.body && !snap.labels) return;   // 空编辑器不留垃圾
    try {
      localStorage.setItem(draftKey(state.editing), JSON.stringify(snap));
    } catch (e) { /* 存储满/隐私模式，忽略 */ }
  }, 600);
}

function clearDraft(number) {
  try { localStorage.removeItem(draftKey(number)); } catch (e) { /* 忽略 */ }
}

/** 有草稿且和当前内容不一致时恢复，返回是否恢复了 */
function restoreDraftIfAny() {
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(draftKey(state.editing))); } catch (e) { /* 忽略 */ }
  if (!draft) return false;

  const cur = snapshotEditor();
  const same = draft.title === cur.title && draft.body === cur.body &&
               draft.labels === cur.labels && !!draft.pinned === cur.pinned &&
               (draft.menus || '') === cur.menus;
  if (same) {
    clearDraft(state.editing);   // 草稿已同步到服务器，没必要留着
    return false;
  }

  $('post-title').value = draft.title || '';
  $('post-body').value = draft.body || '';
  $('post-labels').value = draft.labels || '';
  $('post-pinned').checked = !!draft.pinned;
  // menus 是旧版草稿里没有的字段，undefined 时保持服务器上的归属不动
  if (draft.menus !== undefined) {
    checkMenuPicks(String(draft.menus).split(',').filter(Boolean).map(Number));
  }
  return true;
}

async function openEditor(number) {
  state.editing = number;

  $('post-title').value = '';
  $('post-body').value = '';
  $('post-labels').value = '';
  $('post-pinned').checked = false;
  $('upload-status').textContent = '';

  let menuIds = [];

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
      menuIds = p.menus || [];
      $('edit-badge').innerHTML =
        `#${p.number} · <span class="badge badge--${p.source === 'local' ? 'local' : 'github'}">` +
        `${p.source === 'local' ? '本地' : '来自 GitHub'}</span>`;
    } catch (e) {
      toast(e.message, true);
      return;
    }
  }

  // 必须排在恢复草稿之前：草稿比对要读菜单的当前勾选状态
  await loadMenuPicks(menuIds);

  if (restoreDraftIfAny()) toast('已恢复未保存的本地草稿');

  renderPreview();
  loadLabelChips();
  showEditor();
  $('post-title').focus();
}

// ── 编辑器里的菜单归属 ────────────────────────────────────

/** 渲染菜单勾选项；selected 是要勾上的菜单 id */
async function loadMenuPicks(selected) {
  const wrap = $('menu-picks');
  let list = [];

  try {
    list = await api('/menus');
  } catch (e) {
    // 菜单拉不到不该挡住写文章，留空就是了
    wrap.innerHTML = '';
    return;
  }

  const chosen = new Set(selected || []);
  wrap.innerHTML = list.map((m) => `
    <label class="menu-pick${chosen.has(m.id) ? ' is-on' : ''}" data-id="${m.id}">
      <input type="checkbox"${chosen.has(m.id) ? ' checked' : ''}>
      <span class="menu-pick__mark" style="background:#${escapeHtml(m.color)}">${chosen.has(m.id) ? '✓' : ''}</span>
      <span>${m.icon ? escapeHtml(m.icon) + ' ' : ''}${escapeHtml(m.title)}</span>
    </label>`).join('');
}

function selectedMenuIds() {
  const wrap = $('menu-picks');
  if (!wrap) return [];
  return Array.prototype.slice.call(wrap.querySelectorAll('input:checked'))
    .map((el) => Number(el.closest('.menu-pick').dataset.id));
}

/** 按 id 重新设置勾选状态，恢复草稿时用 */
function checkMenuPicks(ids) {
  const chosen = new Set(ids || []);
  $('menu-picks').querySelectorAll('.menu-pick').forEach((pick) => {
    const on = chosen.has(Number(pick.dataset.id));
    pick.querySelector('input').checked = on;
    pick.classList.toggle('is-on', on);
    pick.querySelector('.menu-pick__mark').textContent = on ? '✓' : '';
  });
}

$('menu-picks').addEventListener('change', (e) => {
  const pick = e.target.closest('.menu-pick');
  if (!pick) return;

  const on = e.target.checked;
  pick.classList.toggle('is-on', on);
  pick.querySelector('.menu-pick__mark').textContent = on ? '✓' : '';
  queueDraftSave();
});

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
  queueDraftSave();
});

let saving = false;

async function save(publish) {
  if (saving) return;   // Ctrl+S 连按 / 双击不重复提交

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
    menus: selectedMenuIds(),
  };

  const isNew = state.editing == null;
  const saveBtn = $('save-btn');
  const draftBtn = $('save-draft-btn');
  const activeBtn = publish ? saveBtn : draftBtn;
  const originalText = activeBtn.textContent;

  saving = true;
  saveBtn.disabled = draftBtn.disabled = true;
  activeBtn.textContent = publish ? '发布中…' : '保存中…';

  try {
    const saved = await api(isNew ? '/posts' : '/posts/' + state.editing, {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(payload),
    });
    clearTimeout(draftTimer);
    if (isNew) clearDraft(null);
    clearDraft(saved.number);
    state.editing = saved.number;
    toast(publish ? '已发布' : '已存为草稿');
    showList();
  } catch (e) {
    toast(e.message, true);
  } finally {
    saving = false;
    saveBtn.disabled = draftBtn.disabled = false;
    activeBtn.textContent = originalText;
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
  } else {
    box.innerHTML = marked.parse(md || '');
  }
  const chars = md.replace(/\s/g, '').length;
  $('word-count').textContent = chars ? `${chars} 字` : '';
}

$('post-body').addEventListener('input', () => { renderPreview(); queueDraftSave(); });
$('post-title').addEventListener('input', queueDraftSave);
$('post-labels').addEventListener('input', queueDraftSave);
$('post-pinned').addEventListener('change', queueDraftSave);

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
  queueDraftSave();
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
    queueDraftSave();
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

/* ══════════════════════════════════════════════════════════
   站点管理：菜单 / 标签 / 相册 / 个人信息
   ══════════════════════════════════════════════════════════ */

// ── 通用弹窗 ──────────────────────────────────────────────
//
// 三个模块的编辑表单结构一模一样（几个字段 + 保存），各写一份 HTML
// 只会重复三遍。这里用字段描述生成表单，调用方只关心数据。

let modalSubmit = null;

/**
 * fields: [{ key, label, type, value, placeholder, hint, options, list, half }]
 * type 支持 text / number / date / color / select / switch，默认 text。
 * 相邻两个 half 字段会并排放一行。
 */
function openModal(title, fields, onSubmit) {
  $('modal-title').textContent = title;

  const html = [];
  for (let i = 0; i < fields.length; i++) {
    if (fields[i].half && fields[i + 1] && fields[i + 1].half) {
      html.push('<div class="modal__row">' + fieldHtml(fields[i]) + fieldHtml(fields[i + 1]) + '</div>');
      i++;
    } else {
      html.push(fieldHtml(fields[i]));
    }
  }
  $('modal-body').innerHTML = html.join('');

  // 色块和十六进制输入互相同步，改哪边都行
  $('modal-body').querySelectorAll('[data-color-for]').forEach((picker) => {
    const text = $('f-' + picker.dataset.colorFor);
    picker.addEventListener('input', () => { text.value = picker.value.replace('#', ''); });
    text.addEventListener('input', () => {
      const v = text.value.trim().replace('#', '');
      if (/^[0-9a-fA-F]{6}$/.test(v)) picker.value = '#' + v;
    });
  });

  modalSubmit = onSubmit;
  $('modal').hidden = false;

  const first = $('modal-body').querySelector('input:not([type=color]), select, textarea');
  if (first) first.focus();
}

function fieldHtml(f) {
  const id = 'f-' + f.key;
  const val = f.value == null ? '' : String(f.value);
  const hint = f.hint ? `<p class="field-hint">${escapeHtml(f.hint)}</p>` : '';
  let control;

  if (f.type === 'select') {
    const opts = (f.options || [])
      .map((o) => `<option value="${escapeHtml(o.value)}"${o.value === val ? ' selected' : ''}>${escapeHtml(o.label)}</option>`)
      .join('');
    control = `<select class="meta-input" id="${id}">${opts}</select>`;

  } else if (f.type === 'switch') {
    return `<div class="meta-item"><div class="switch-row">
      <label class="switch"><input type="checkbox" id="${id}"${val === 'true' ? ' checked' : ''}><span></span></label>
      <label class="meta-label" for="${id}">${escapeHtml(f.label)}</label>
    </div>${hint}</div>`;

  } else if (f.type === 'color') {
    const hex = /^[0-9a-fA-F]{6}$/.test(val) ? val : '64748b';
    control = `<div class="color-pick">
      <input type="color" value="#${hex}" data-color-for="${f.key}" aria-label="选择颜色">
      <input class="meta-input" type="text" id="${id}" value="${escapeHtml(hex)}" placeholder="64748b" maxlength="7">
    </div>`;

  } else {
    const listAttr = f.list ? ` list="dl-${f.key}"` : '';
    const dl = f.list
      ? `<datalist id="dl-${f.key}">${f.list.map((o) => `<option value="${escapeHtml(o)}"></option>`).join('')}</datalist>`
      : '';
    control = `<input class="meta-input" type="${f.type || 'text'}" id="${id}" value="${escapeHtml(val)}"
                 placeholder="${escapeHtml(f.placeholder || '')}"${listAttr}>${dl}`;
  }

  return `<div class="meta-item">
    <label class="meta-label" for="${id}">${escapeHtml(f.label)}</label>
    ${control}${hint}
  </div>`;
}

function readModal(fields) {
  const out = {};
  fields.forEach((f) => {
    const el = $('f-' + f.key);
    if (!el) return;
    out[f.key] = f.type === 'switch' ? el.checked
               : f.type === 'number' ? (el.value === '' ? null : Number(el.value))
               : el.value.trim();
  });
  return out;
}

function closeModal() {
  $('modal').hidden = true;
  $('modal-body').innerHTML = '';
  modalSubmit = null;
}

$('modal').addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) closeModal();
});

$('modal-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!modalSubmit) return;

  const btn = $('modal-save');
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = '保存中…';

  try {
    await modalSubmit();
    closeModal();
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('modal').hidden) closeModal();
});

// ── 菜单 ──────────────────────────────────────────────────

let menuList = [];

async function loadMenus() {
  const tbody = $('menu-rows');
  tbody.innerHTML = `<tr><td colspan="7"><span class="sk" style="width:40%"></span></td></tr>`;

  try {
    menuList = await api('/menus');
    tbody.innerHTML = menuList.length
      ? menuList.map(menuRowHtml).join('')
      : `<tr><td colspan="7" class="empty">还没有菜单，点右上角新建一个</td></tr>`;
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty">${escapeHtml(e.message)}</td></tr>`;
  }
}

function menuRowHtml(m, i) {
  return `
  <tr data-id="${m.id}">
    <td class="col-sort">
      <button class="sort-btn" data-act="up" title="上移" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="sort-btn" data-act="down" title="下移" ${i === menuList.length - 1 ? 'disabled' : ''}>↓</button>
    </td>
    <td class="cell-title" data-act="edit">
      ${m.icon ? escapeHtml(m.icon) + ' ' : ''}<span class="dot" style="background:#${escapeHtml(m.color)}"></span>${escapeHtml(m.title)}
    </td>
    <td><span class="badge ${m.kind === 'link' ? 'badge--github' : 'badge--local'}">${m.kind === 'link' ? '链接' : '标签'}</span></td>
    <td><span class="mono-sm truncate" title="${escapeHtml(m.target)}">${escapeHtml(m.target)}</span></td>
    <td><span class="truncate" title="${escapeHtml(m.description)}">${escapeHtml(m.description || '—')}</span></td>
    <td><span class="badge badge--${m.visible ? 'open' : 'draft'}">${m.visible ? '显示' : '隐藏'}</span></td>
    <td class="col-act">
      <button class="btn--link" data-act="edit">编辑</button>
      <button class="btn--link is-danger" data-act="delete">删除</button>
    </td>
  </tr>`;
}

function menuFields(m) {
  return [
    { key: 'title', label: '名称', value: m.title, placeholder: '导航上显示的文字' },
    { key: 'icon',  label: '图标', value: m.icon, placeholder: '一个 emoji 即可', half: true },
    { key: 'color', label: '颜色', type: 'color', value: m.color, half: true },
    {
      key: 'kind', label: '类型', type: 'select', value: m.kind,
      options: [{ value: 'label', label: '标签 —— 筛出该标签下的文章' },
                { value: 'link',  label: '链接 —— 跳到指定地址' }],
    },
    { key: 'target', label: '目标', value: m.target,
      placeholder: 'article 或 /photos.html',
      hint: '类型选「标签」填标签名，选「链接」填地址。' },
    { key: 'description', label: '说明', value: m.description, placeholder: '选填，鼠标悬停时显示' },
    { key: 'visible', label: '在导航中显示', type: 'switch', value: m.visible },
  ];
}

function openMenuModal(menu) {
  const isNew = !menu;
  const m = menu || { title: '', icon: '', color: '64748b', kind: 'label', target: '', description: '', visible: true };
  const fields = menuFields(m);

  openModal(isNew ? '新建菜单' : '编辑菜单', fields, async () => {
    const payload = readModal(fields);
    await api(isNew ? '/menus' : '/menus/' + m.id, {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(payload),
    });
    toast(isNew ? '已创建' : '已保存');
    loadMenus();
  });
}

$('new-menu-btn').addEventListener('click', () => openMenuModal(null));

$('menu-rows').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const id = Number(e.target.closest('tr').dataset.id);
  const index = menuList.findIndex((m) => m.id === id);
  const menu = menuList[index];
  const act = btn.dataset.act;

  if (act === 'edit') {
    openMenuModal(menu);

  } else if (act === 'delete') {
    if (!confirm(`确定删除菜单「${menu.title}」？`)) return;
    try {
      await api('/menus/' + id, { method: 'DELETE' });
      toast('已删除');
      loadMenus();
    } catch (err) { toast(err.message, true); }

  } else if (act === 'up' || act === 'down') {
    // 本地换位后把整串 id 发回去，服务端按数组顺序重排
    const to = act === 'up' ? index - 1 : index + 1;
    if (to < 0 || to >= menuList.length) return;

    const order = menuList.map((m) => m.id);
    const swap = order[index];
    order[index] = order[to];
    order[to] = swap;

    try {
      menuList = await api('/menus/order', { method: 'PUT', body: JSON.stringify(order) });
      $('menu-rows').innerHTML = menuList.map(menuRowHtml).join('');
    } catch (err) { toast(err.message, true); }
  }
});

// ── 标签 ──────────────────────────────────────────────────

let labelList = [];

async function loadLabels() {
  const tbody = $('label-rows');
  tbody.innerHTML = `<tr><td colspan="5"><span class="sk" style="width:40%"></span></td></tr>`;

  try {
    labelList = await api('/labels/detail');
    tbody.innerHTML = labelList.length
      ? labelList.map(labelRowHtml).join('')
      : `<tr><td colspan="5" class="empty">还没有标签，写文章时填上就会自动创建</td></tr>`;
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty">${escapeHtml(e.message)}</td></tr>`;
  }
}

function labelRowHtml(l) {
  return `
  <tr data-id="${l.id}">
    <td class="cell-title" data-act="edit">
      <span class="dot" style="background:#${escapeHtml(l.color)}"></span>${escapeHtml(l.name)}
    </td>
    <td><span class="mono-sm">#${escapeHtml(l.color)}</span></td>
    <td><span class="truncate" title="${escapeHtml(l.description)}">${escapeHtml(l.description || '—')}</span></td>
    <td>${l.posts}</td>
    <td class="col-act">
      <button class="btn--link" data-act="edit">编辑</button>
      <button class="btn--link is-danger" data-act="delete">删除</button>
    </td>
  </tr>`;
}

function openLabelModal(label) {
  const isNew = !label;
  const l = label || { name: '', color: '64748b', description: '' };
  const fields = [
    { key: 'name', label: '标签名', value: l.name, placeholder: 'article',
      hint: isNew ? '' : '改名是原地修改，已用这个标签的文章会自动跟着变。' },
    { key: 'color', label: '颜色', type: 'color', value: l.color },
    { key: 'description', label: '描述', value: l.description, placeholder: '选填' },
  ];

  openModal(isNew ? '新建标签' : '编辑标签', fields, async () => {
    const payload = readModal(fields);
    await api(isNew ? '/labels' : '/labels/' + l.id, {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(payload),
    });
    toast(isNew ? '已创建' : '已保存');
    loadLabels();
  });
}

$('new-label-btn').addEventListener('click', () => openLabelModal(null));

$('label-rows').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const id = Number(e.target.closest('tr').dataset.id);
  const label = labelList.find((l) => l.id === id);

  if (btn.dataset.act === 'edit') {
    openLabelModal(label);
    return;
  }

  const warn = label.posts > 0
    ? `确定删除标签「${label.name}」？\n\n还有 ${label.posts} 篇文章在用它，删除后这些文章会失去该标签（文章本身不受影响）。`
    : `确定删除标签「${label.name}」？`;
  if (!confirm(warn)) return;

  try {
    // 有文章在用时后端要求 force，前面已经确认过了
    await api('/labels/' + id + (label.posts > 0 ? '?force=true' : ''), { method: 'DELETE' });
    toast('已删除');
    loadLabels();
  } catch (err) { toast(err.message, true); }
});

// ── 相册 ──────────────────────────────────────────────────

let photoList = [];
let albumNames = [];

async function loadPhotos() {
  const grid = $('photo-grid');
  grid.innerHTML = `<div class="empty">加载中…</div>`;

  try {
    const album = $('album-filter').value;
    const data = await api('/photos' + (album ? '?album=' + encodeURIComponent(album) : ''));
    photoList = data.items || [];
    albumNames = data.albums || [];

    renderAlbumFilter(album);
    grid.innerHTML = photoList.length
      ? photoList.map(photoCardHtml).join('')
      : `<div class="empty">${album ? '这个相册还是空的' : '还没有照片，点右上角上传'}</div>`;
  } catch (e) {
    grid.innerHTML = `<div class="empty">${escapeHtml(e.message)}</div>`;
  }
}

function renderAlbumFilter(selected) {
  $('album-filter').innerHTML =
    `<option value="">全部相册</option>` +
    albumNames.map((a) => `<option value="${escapeHtml(a)}"${a === selected ? ' selected' : ''}>${escapeHtml(a)}</option>`).join('');
}

function photoCardHtml(p) {
  const when = (p.takenAt || p.createdAt || '').slice(0, 10);
  return `
  <div class="photo-card" data-id="${p.id}">
    <img class="photo-card__img" src="${escapeHtml(p.url)}" alt="${escapeHtml(p.title)}" loading="lazy">
    <div class="photo-card__body">
      <div class="photo-card__title truncate" title="${escapeHtml(p.title)}">${escapeHtml(p.title || '未命名')}</div>
      <div class="photo-card__meta">
        <span class="truncate">${escapeHtml(p.album || '未分组')}</span>
        <span>·</span>
        <span>${escapeHtml(when)}</span>
      </div>
      <div class="photo-card__act">
        <button class="btn--link" data-act="edit">编辑</button>
        <button class="btn--link" data-act="copy">复制地址</button>
        <button class="btn--link is-danger" data-act="delete">删除</button>
      </div>
    </div>
  </div>`;
}

function openPhotoModal(photo) {
  const fields = [
    { key: 'title', label: '标题', value: photo.title, placeholder: '选填' },
    { key: 'album', label: '相册', value: photo.album, placeholder: '未分组', list: albumNames,
      hint: '填一个新名字就会创建新相册。' },
    { key: 'takenAt', label: '拍摄日期', type: 'date', value: (photo.takenAt || '').slice(0, 10), half: true },
    { key: 'sortOrder', label: '排序值', type: 'number', value: photo.sortOrder, half: true,
      hint: '越小越靠前。' },
    { key: 'description', label: '描述', value: photo.description, placeholder: '选填' },
    { key: 'url', label: '图片地址', value: photo.url },
  ];

  openModal('编辑照片', fields, async () => {
    await api('/photos/' + photo.id, { method: 'PUT', body: JSON.stringify(readModal(fields)) });
    toast('已保存');
    loadPhotos();
  });
}

$('album-filter').addEventListener('change', loadPhotos);
$('upload-photo-btn').addEventListener('click', () => $('photo-input').click());

$('photo-input').addEventListener('change', async (e) => {
  await uploadPhotos(Array.from(e.target.files));
  e.target.value = '';
});

/** 逐张串行上传：并发几十张会把连接和后端一起打满，收益也不大 */
async function uploadPhotos(files) {
  const images = files.filter((f) => f.type.startsWith('image/'));
  if (!images.length) return;

  const album = $('album-filter').value;
  const btn = $('upload-photo-btn');
  const original = btn.textContent;
  btn.disabled = true;

  let done = 0;
  for (const file of images) {
    btn.textContent = `上传中 ${done + 1}/${images.length}…`;
    try {
      const form = new FormData();
      form.append('file', file);
      // 文件名去掉扩展名当默认标题，总比一片"未命名"强
      form.append('title', file.name.replace(/\.[^.]+$/, ''));
      if (album) form.append('album', album);

      await api('/photos/upload', { method: 'POST', body: form });
      done++;
    } catch (err) {
      toast(`${file.name}：${err.message}`, true);
    }
  }

  btn.disabled = false;
  btn.textContent = original;
  if (done) toast(`已上传 ${done} 张`);
  loadPhotos();
}

$('photo-grid').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;

  const id = Number(e.target.closest('.photo-card').dataset.id);
  const photo = photoList.find((p) => p.id === id);

  if (btn.dataset.act === 'edit') {
    openPhotoModal(photo);

  } else if (btn.dataset.act === 'copy') {
    const url = new URL(photo.url, location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      toast('地址已复制');
    } catch (err) {
      // 非 https 或用户拒绝了剪贴板权限，退回到让人手动复制
      prompt('复制这个地址：', url);
    }

  } else if (btn.dataset.act === 'delete') {
    if (!confirm('确定从相册移除这张照片？\n\n文件本身还留在服务器上，已插进文章的图片不会裂。')) return;
    try {
      await api('/photos/' + id, { method: 'DELETE' });
      toast('已删除');
      loadPhotos();
    } catch (err) { toast(err.message, true); }
  }
});

// 拖拽上传
const dropzone = $('photo-dropzone');
['dragenter', 'dragover'].forEach((ev) => dropzone.addEventListener(ev, (e) => {
  e.preventDefault();
  dropzone.classList.add('is-over');
}));
['dragleave', 'drop'].forEach((ev) => dropzone.addEventListener(ev, (e) => {
  e.preventDefault();
  dropzone.classList.remove('is-over');
}));
dropzone.addEventListener('drop', (e) => uploadPhotos(Array.from(e.dataTransfer.files)));

// ── 个人信息 ──────────────────────────────────────────────

const PROFILE_FIELDS = {
  'profile-name':      'name',
  'profile-avatar':    'avatarUrl',
  'profile-bio':       'bio',
  'profile-location':  'location',
  'profile-blog':      'blog',
  'profile-html':      'htmlUrl',
  'profile-followers': 'followers',
  'profile-repos':     'publicRepos',
};

async function loadProfile() {
  try {
    const p = await api('/profile');
    $('profile-login').value = p.login || '';
    Object.keys(PROFILE_FIELDS).forEach((id) => {
      const key = PROFILE_FIELDS[id];
      $(id).value = p[key] == null ? '' : p[key];
    });
    $('profile-current-pass').value = '';
    $('profile-new-pass').value = '';
    updateAvatarPreview();
  } catch (e) {
    toast(e.message, true);
  }
}

function updateAvatarPreview() {
  const url = $('profile-avatar').value.trim();
  const img = $('avatar-preview');
  img.hidden = !url;
  if (url) img.src = url;
}

$('profile-avatar').addEventListener('input', updateAvatarPreview);
$('avatar-preview').addEventListener('error', () => { $('avatar-preview').hidden = true; });

$('avatar-upload-btn').addEventListener('click', () => $('avatar-input').click());

$('avatar-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;

  const status = $('avatar-status');
  status.textContent = '上传中…';
  try {
    const form = new FormData();
    form.append('file', file);
    const data = await api('/upload', { method: 'POST', body: form });
    $('profile-avatar').value = data.url;
    updateAvatarPreview();
    status.textContent = '已上传，别忘了保存';
  } catch (err) {
    status.textContent = '';
    toast(err.message, true);
  }
});

$('profile-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const payload = {};
  Object.keys(PROFILE_FIELDS).forEach((id) => {
    const el = $(id);
    payload[PROFILE_FIELDS[id]] = el.type === 'number' ? Number(el.value || 0) : el.value.trim();
  });

  const next = $('profile-new-pass').value;
  if (next) {
    if (!$('profile-current-pass').value) {
      toast('改密码要先填当前密码', true);
      $('profile-current-pass').focus();
      return;
    }
    payload.currentPassword = $('profile-current-pass').value;
    payload.newPassword = next;
  }

  const btn = $('profile-save-btn');
  btn.disabled = true;
  btn.textContent = '保存中…';

  try {
    await api('/profile', { method: 'PUT', body: JSON.stringify(payload) });
    toast(next ? '已保存，密码也改好了' : '已保存');
    $('profile-current-pass').value = '';
    $('profile-new-pass').value = '';
    $('avatar-status').textContent = '';
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = '保存';
  }
});
