export function createLoginPage(deps) {
  const { t, esc, icon, getLanguage, LOCALES, localizeDom, api, showChangePasswordModal, rerender, goOnboard } = deps;

  return function renderLoginPage() {
    document.querySelector('#app').innerHTML = `
      <div class="login-page">
        <div class="login-container">
          <div class="login-brand">
            <div class="login-logo">${icon('gem')}</div>
            <h1 class="login-title">RatnaOS</h1>
            <p class="login-subtitle">${t('Jewellery Control System')}</p>
            <div class="lang-switch" role="group" aria-label="${esc(t('Language'))}" style="margin-top:var(--space-2);display:inline-flex;justify-content:center">${[['en','EN'],['ne','ने'],['hi','हि']].map(([code,label])=>`<button type="button" class="lang-btn ${getLanguage()===code?'active':''}" data-lang-set="${code}" aria-pressed="${getLanguage()===code?'true':'false'}" title="${esc(LOCALES[code]?.native||label)}">${label}</button>`).join('')}</div>
          </div>
          <div class="login-card">
            <h2 class="login-heading">${t('Sign in to your account')}</h2>
            <form id="loginForm" class="login-form">
              <div class="field">
                <label class="field-label" for="username">${t('Username')}</label>
                <div class="field-with-icon">
                  ${icon('user')}
                  <input class="field-input" id="username" name="username" type="text" required autocomplete="username" placeholder="${t('Enter your username')}">
                </div>
              </div>
              <div class="field">
                <label class="field-label" for="password">${t('Password')}</label>
                <div class="field-with-icon">
                  ${icon('lock')}
                  <input class="field-input" id="password" name="password" type="password" required autocomplete="current-password" placeholder="${t('Enter your password')}">
                </div>
              </div>
              <div id="loginError" class="login-error" style="display:none"></div>
              <button class="btn btn-champagne btn-block login-submit" type="submit">${icon('logout')}<span>${t('Sign In')}</span></button>
            </form>
          </div>
          <p class="login-footer">${t('RatnaOS')} · ${t('Secure multi-tenant')}</p>
          <p class="login-footer-link"><button type="button" class="btn-link" data-to-onboard>${t('Create a new business')}</button></p>
        </div>
      </div>
    `;

    localizeDom(document.querySelector('#app'));

    const form = document.getElementById('loginForm');
    const errorEl = document.getElementById('loginError');
    const toOnboard = document.querySelector('[data-to-onboard]');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = form.username.value.trim();
      const password = form.password.value;

      try {
        if (window.RatnaOS.login && api.online) {
          try {
            const res = await window.RatnaOS.login({ username, password });
            if (res && res.success && res.user) {
              window.RatnaOS.auth.applyBackendSession(res.user, res.accessToken);
              if (res.shopId) api.setShopId(res.shopId);
              if (res.user.mustChangePassword) {
                showChangePasswordModal(username);
              } else {
                rerender();
              }
              return;
            }
            // Backend responded but rejected credentials (e.g. 401/403).
            const msg = (res && (res.message || res.error)) || 'Invalid username or password';
            errorEl.textContent = msg;
            errorEl.style.display = 'block';
            form.password.value = '';
            return;
          } catch (netErr) {
            if (netErr && netErr.status) {
              errorEl.textContent = netErr.data?.message || netErr.message || 'Login failed';
              errorEl.style.display = 'block';
              form.password.value = '';
              return;
            }
          }
        }

        // Offline fallback: local auth (localStorage).
        const result = await window.RatnaOS.auth.login(username, password);
        if (result.success) {
          if (result.mustChangePassword) {
            showChangePasswordModal(username);
          } else {
            rerender();
          }
        } else {
          errorEl.textContent = result.error || 'Login failed';
          errorEl.style.display = 'block';
          form.password.value = '';
        }
      } catch (err) {
        errorEl.textContent = err.message;
        errorEl.style.display = 'block';
      }
    });

    toOnboard?.addEventListener('click', (e) => {
      e.preventDefault();
      goOnboard();
    });

    // Focus username field
    setTimeout(() => form.username.focus(), 100);
  };
}