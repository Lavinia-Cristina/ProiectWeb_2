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

  // DS-01: Login & Logout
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

        const nextUrl = form.getAttribute('data-next-url') || '/';
        window.location.assign(nextUrl.startsWith('/') ? nextUrl : '/');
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

  // DS-02: Interactive Schematic Map Pins
  const mapPins = document.querySelectorAll('[data-station-pin]');
  if (mapPins.length > 0) {
    const pName = document.getElementById('panel-station-name');
    const pRiver = document.getElementById('panel-station-river');
    const pBadge = document.getElementById('panel-station-badge');
    const pReading = document.getElementById('panel-station-reading');
    const pUpdated = document.getElementById('panel-station-updated');
    const pCa = document.getElementById('panel-station-ca');
    const pCi = document.getElementById('panel-station-ci');
    const pCp = document.getElementById('panel-station-cp');
    const pLink = document.getElementById('panel-station-link');

    mapPins.forEach((pin) => {
      pin.addEventListener('click', () => {
        mapPins.forEach((other) => other.setAttribute('aria-pressed', 'false'));
        pin.setAttribute('aria-pressed', 'true');

        if (pName) pName.textContent = pin.getAttribute('data-name') || '';
        if (pRiver) pRiver.textContent = pin.getAttribute('data-river') || '';
        if (pReading) pReading.textContent = pin.getAttribute('data-reading') || '';
        if (pUpdated) pUpdated.textContent = pin.getAttribute('data-updated') || '';
        if (pCa) pCa.textContent = pin.getAttribute('data-ca') || '—';
        if (pCi) pCi.textContent = pin.getAttribute('data-ci') || '—';
        if (pCp) pCp.textContent = pin.getAttribute('data-cp') || '—';
        if (pLink) pLink.setAttribute('href', pin.getAttribute('data-detail-href') || '/');

        if (pBadge) {
          const status = pin.getAttribute('data-status') || 'stale';
          const label = pin.getAttribute('data-status-label') || '';
          const badge = document.createElement('span');
          badge.className = 'status-badge status-badge--' + status;
          badge.textContent = label;
          pBadge.replaceChildren(badge);
        }
      });
    });
  }

  // DS-02: Station Filter Chips
  const filterBtns = document.querySelectorAll('[data-station-filter]');
  if (filterBtns.length > 0) {
    const items = document.querySelectorAll('[data-status-group]');
    filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-station-filter');
        filterBtns.forEach((b) => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
        items.forEach((el) => {
          const group = el.getAttribute('data-status-group');
          const show =
            mode === 'all' ||
            (mode === 'alert' &&
              (group === 'atentie' || group === 'inundatie' || group === 'pericol')) ||
            group === mode;
          el.hidden = !show;
        });
      });
    });
  }

  function showFeedback(el, message, isError) {
    if (!el) return;
    el.className = isError ? 'alert-error' : 'alert-success';
    el.textContent = message;
    el.hidden = false;
  }

  // DS-05: Subscriber Alerts & Subscriptions
  const subForm = document.getElementById('subscription-form');
  const subFeedback = document.getElementById('sub-feedback');
  if (subForm) {
    subForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const body = {
        station_slug: document.getElementById('sub-station').value || undefined,
        locality_slug: document.getElementById('sub-locality').value || undefined,
        channel: document.getElementById('sub-channel').value,
        destination: document.getElementById('sub-destination').value.trim(),
        min_severity: document.getElementById('sub-severity').value,
      };
      try {
        const res = await fetch('/api/subscriptions', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showFeedback(subFeedback, data.error || 'Nu s-a putut salva abonamentul.', true);
          return;
        }
        window.location.reload();
      } catch {
        showFeedback(subFeedback, 'Eroare de rețea la salvarea abonamentului.', true);
      }
    });
  }

  document.querySelectorAll('[data-sub-test]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-sub-test');
      btn.disabled = true;
      try {
        const res = await fetch('/api/subscriptions/' + id + '/test', { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showFeedback(subFeedback, data.error || 'Trimiterea testului a eșuat.', true);
        } else {
          showFeedback(
            subFeedback,
            'Notificare de test trimisă prin ' + data.channel + ' (' + data.masked_destination + ').',
            false
          );
        }
      } catch {
        showFeedback(subFeedback, 'Eroare de rețea la trimiterea testului.', true);
      } finally {
        btn.disabled = false;
      }
    });
  });

  document.querySelectorAll('[data-sub-delete]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!window.confirm('Ștergi acest abonament de alerte?')) {
        return;
      }
      const id = btn.getAttribute('data-sub-delete');
      btn.disabled = true;
      try {
        const res = await fetch('/api/subscriptions/' + id, { method: 'DELETE' });
        if (res.ok) {
          window.location.reload();
        } else {
          const data = await res.json().catch(() => ({}));
          showFeedback(subFeedback, data.error || 'Nu s-a putut șterge abonamentul.', true);
        }
      } finally {
        btn.disabled = false;
      }
    });
  });

  // DS-07: Admin Panel Controls
  const adminFeedback = document.getElementById('admin-feedback');

  document.querySelectorAll('[data-admin-station-form]').forEach((stForm) => {
    stForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const slug = stForm.getAttribute('data-admin-station-form');
      const getNum = (name) => {
        const raw = stForm.elements[name]?.value?.trim();
        return raw === '' || raw === undefined ? null : Number(raw);
      };
      const payload = {
        ca_cm: getNum('ca_cm'),
        ci_cm: getNum('ci_cm'),
        cp_cm: getNum('cp_cm'),
        hysteresis_drop_cm: getNum('hysteresis_drop_cm'),
        hysteresis_hold_hours: getNum('hysteresis_hold_hours'),
        rapid_rise_cm_per_hour: getNum('rapid_rise_cm_per_hour'),
      };
      const res = await fetch('/api/admin/stations/' + slug, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback(adminFeedback, data.error || 'Nu s-a putut salva stația.', true);
      } else {
        showFeedback(adminFeedback, 'Stația ' + slug + ' a fost actualizată.', false);
      }
    });
  });

  document.querySelectorAll('[data-admin-locality-form]').forEach((locForm) => {
    locForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const slug = locForm.getAttribute('data-admin-locality-form');
      const payload = {
        propagation_delay_minutes: Number(locForm.elements.propagation_delay_minutes.value),
        plain_language_summary: locForm.elements.plain_language_summary.value.trim(),
      };
      const res = await fetch('/api/admin/localities/' + slug, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback(adminFeedback, data.error || 'Nu s-a putut salva localitatea.', true);
      } else {
        showFeedback(adminFeedback, 'Localitatea ' + slug + ' a fost actualizată.', false);
      }
    });
  });

  const adminIngestBtn = document.getElementById('admin-run-ingest');
  if (adminIngestBtn) {
    adminIngestBtn.addEventListener('click', async () => {
      adminIngestBtn.disabled = true;
      try {
        const res = await fetch('/api/admin/ingest', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ pastDays: 30, forecastDays: 7 }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showFeedback(adminFeedback, data.error || 'Ingestia manuală a eșuat.', true);
        } else {
          showFeedback(
            adminFeedback,
            'Ingestie finalizată (' + (data.ok ? 'OK' : 'parțial') + '). Verifică Calitate Date.',
            false
          );
        }
      } finally {
        adminIngestBtn.disabled = false;
      }
    });
  }

  const adminEvalBtn = document.getElementById('admin-run-eval');
  if (adminEvalBtn) {
    adminEvalBtn.addEventListener('click', async () => {
      adminEvalBtn.disabled = true;
      try {
        const res = await fetch('/api/admin/alerts/evaluate', { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showFeedback(adminFeedback, data.error || 'Evaluarea alertelor a eșuat.', true);
        } else {
          showFeedback(
            adminFeedback,
            'Evaluare finalizată: ' +
              data.alertsCreated +
              ' alerte noi (' +
              data.alertsSent +
              ' trimise, ' +
              data.alertsSuppressed +
              ' suprimate).',
            false
          );
        }
      } finally {
        adminEvalBtn.disabled = false;
      }
    });
  }
})();
