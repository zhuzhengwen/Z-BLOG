/** 博客与管理后台共享 Spring Security 会话。 */
class BlogAuth {
  constructor(api, refreshPage) {
    this.api = api;
    this.refreshPage = refreshPage;
    this.dialog = document.getElementById('blogAuth');
    this.form = document.getElementById('blogAuthForm');
    this.status = document.getElementById('blogAuthStatus');
    this.switcher = document.getElementById('blogAuthSwitch');
    this.submitButton = document.getElementById('blogAuthSubmit');
    this.form.addEventListener('submit', e => {
      e.preventDefault();
      this.submit();
    });
    document.getElementById('blogAuthClose').onclick = () => this.dialog.close();
    this.switcher.onclick = () => this.setMode(this.mode === 'login' ? 'register' : 'login');
    document.addEventListener('click', e => {
      if (!e.target.closest('.blog-account')) {
        document.querySelector('.blog-account details[open]')?.removeAttribute('open');
      }
      const control = e.target.closest('[data-blog-auth]');
      if (!control) return;
      const action = control.dataset.blogAuth;
      e.preventDefault();
      if (action === 'logout') this.signOut();
      else this.open();
    });
  }

  async init(config) {
    this.allowRegister = !config || config.allowRegister !== false;
    this.me = await this.api.getMe();
    this.paint();

    // 兼容旧版后台的回跳链接，限定为本站路径。
    const next = new URLSearchParams(location.search).get('next');
    if (!next) return;
    let url;
    try { url = new URL(next, location.origin); } catch (_) { return; }
    if (url.origin !== location.origin || !['/admin', '/admin/', '/admin/index.html', '/blog.html'].includes(url.pathname)) return;
    const go = () => { location.href = url.pathname + url.search + url.hash; };
    if (this.me) go();
    else this.open(go);
  }

  paint() {
    const account = document.getElementById('blogAccount');
    if (!this.me) {
      account.innerHTML = '<button type="button" data-blog-auth="login">登录</button>';
      return;
    }
    const name = this.me.name?.trim() || this.me.login;
    const avatar = this.me.avatarUrl?.trim();
    account.innerHTML = `<details>
      <summary>
        ${avatar
          ? `<img class="blog-account__avatar" src="${escapeHtml(avatar)}" alt="" width="28" height="28">`
          : `<span class="blog-account__avatar blog-account__avatar--initial" aria-hidden="true">${escapeHtml(Array.from(name)[0] || '?')}</span>`}
        <span class="blog-account__name">${escapeHtml(name)}</span>
      </summary>
      <div class="blog-account__menu">
        <a href="/admin#new-post">写文章</a>
        <a href="/admin">管理后台</a>
        <button type="button" data-blog-auth="logout">退出登录</button>
      </div>
    </details>`;
  }

  open(afterLogin = null) {
    if (this.submitButton.disabled) return;
    this.afterLogin = afterLogin;
    this.form.reset();
    this.setMode('login');
    if (!this.dialog.open) this.dialog.showModal();
  }

  message(text = '', error = false) {
    this.status.textContent = text;
    this.status.hidden = !text;
    this.status.classList.toggle('is-error', error);
  }

  setMode(mode) {
    this.mode = mode;
    const register = mode === 'register';
    const password = this.form.elements.password;
    password.value = '';
    password.autocomplete = register ? 'new-password' : 'current-password';
    password.minLength = register ? 6 : 0;
    document.getElementById('blogAuthTitle').textContent = register ? '注册账号' : '登录';
    document.getElementById('blogAuthName').hidden = !register;
    this.submitButton.textContent = register ? '注册' : '登录';
    this.switcher.hidden = this.allowRegister === false;
    this.switcher.textContent = register ? '返回登录' : '注册账号';
    this.message();
  }

  async submit() {
    if (this.submitButton.disabled) return;
    const fields = new FormData(this.form);
    const username = fields.get('username').trim();
    if (!username) return this.message('请输入用户名', true);
    this.message();
    this.submitButton.disabled = this.switcher.disabled = true;
    try {
      if (this.mode === 'register') {
        await this.api.register(username, fields.get('password'), fields.get('nickname').trim());
        this.setMode('login');
        this.message('注册已提交，审核通过后即可登录。');
      } else {
        this.me = await this.api.login(username, fields.get('password'));
        if (!this.me) throw new Error('无法获取登录状态，请重试');
        const afterLogin = this.afterLogin;
        this.afterLogin = null;
        this.form.reset();
        if (this.dialog.open) this.dialog.close();
        this.paint();
        if (afterLogin) {
          try { await afterLogin(); } catch (error) { showToast(error.message); }
        }
        await this.refreshPage();
      }
    } catch (error) {
      if (this.dialog.open) this.message(error.message, true);
      else showToast(error.message);
    } finally {
      this.submitButton.disabled = this.switcher.disabled = false;
    }
  }

  async signOut() {
    try {
      this.me = await this.api.logout();
      this.paint();
      await this.refreshPage();
    } catch (error) {
      showToast(error.message);
    }
  }
}
