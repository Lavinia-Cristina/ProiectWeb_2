(function () {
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
