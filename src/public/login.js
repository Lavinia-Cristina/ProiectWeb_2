(function () {
  const THEME_STORAGE_KEY = 'p36_theme';
  const root = document.documentElement;
  const themeToggleBtn = document.getElementById('theme-toggle');

  function getResolvedTheme() {
    const explicit = root.getAttribute('data-theme');
    if (explicit === 'dark' || explicit === 'light') {
      return explicit;
    }
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }

  function applyTheme(mode) {
    if (mode === 'dark' || mode === 'light') {
      root.setAttribute('data-theme', mode);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, mode);
      } catch {
        // Ignore storage restrictions.
      }
    }
    if (themeToggleBtn) {
      const active = getResolvedTheme();
      themeToggleBtn.setAttribute('aria-pressed', active === 'dark' ? 'true' : 'false');
      themeToggleBtn.setAttribute(
        'aria-label',
        active === 'dark' ? 'Comută pe temă luminoasă' : 'Comută pe temă întunecată'
      );
      themeToggleBtn.textContent = active === 'dark' ? 'Temă: Întunecat' : 'Temă: Luminos';
    }
  }

  let savedTheme = null;
  try {
    savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    savedTheme = null;
  }
  applyTheme(savedTheme);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      applyTheme(getResolvedTheme() === 'dark' ? 'light' : 'dark');
    });
  }

  const form = document.getElementById('login-form');
  const errorBox = document.getElementById('login-error');
  const submitBtn = document.getElementById('login-submit');

  if (form && errorBox && submitBtn) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      errorBox.hidden = true;
      errorBox.textContent = '';

      const username = document.getElementById('username').value.trim();
      const password = document.getElementById('password').value;

      if (!username || !password) {
        errorBox.textContent = 'Completează utilizatorul și parola.';
        errorBox.hidden = false;
        return;
      }

      submitBtn.disabled = true;
      const originalLabel = submitBtn.textContent;
      submitBtn.textContent = 'Se verifică...';

      try {
        const response = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });

        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          errorBox.textContent =
            payload.error || 'Nu te-am putut autentifica. Verifică datele și încearcă din nou.';
          errorBox.hidden = false;
          return;
        }

        window.location.assign('/');
      } catch {
        errorBox.textContent = 'Eroare de rețea. Încearcă din nou.';
        errorBox.hidden = false;
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = originalLabel;
      }
    });
  }

  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      logoutBtn.disabled = true;
      try {
        await fetch('/api/auth/logout', { method: 'POST' });
        window.location.assign('/');
      } finally {
        logoutBtn.disabled = false;
      }
    });
  }
})();
