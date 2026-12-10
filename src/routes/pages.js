import { Router } from 'express';

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderHeader(user) {
  const authControls = user
    ? `<span class="session-pill"><strong>${escapeHtml(user.username)}</strong><span>(${escapeHtml(user.role)})</span></span>
       <button type="button" id="logout-btn" class="btn btn-secondary btn-sm">Deconectare</button>`
    : `<a class="btn btn-primary btn-sm" href="/login">Autentificare</a>`;

  return `<header class="app-header">
    <div class="app-header-inner">
      <a class="brand" href="/">
        <span class="brand-mark" aria-hidden="true">P36</span>
        <span class="brand-text">
          <span class="brand-title">P36 · Râul Cibin · Sibiu</span>
          <span class="brand-subtitle">Cotele râurilor și alerte de inundații</span>
        </span>
      </a>
      <div class="header-actions">
        <button type="button" id="theme-toggle" class="btn btn-secondary btn-sm" aria-pressed="false">Temă: Luminos</button>
        ${authControls}
      </div>
    </div>
  </header>`;
}

function renderLayout({ title, user, mainClass = 'container stack-lg', body }) {
  return `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="/public/styles.css">
</head>
<body>
  <a class="skip-link" href="#main-content">Sari la conținutul principal</a>
  ${renderHeader(user)}
  <main id="main-content" class="${mainClass}">
    ${body}
  </main>
  <footer class="app-footer">
    <div class="app-footer-inner">
      <span>P36 · Râul Cibin · Sibiu — Monitorizare hidrologică</span>
      <span>Surse oficiale vizate: INHGA (hidro.ro) &amp; ABA Olt (apeolt.ro) · <a href="/health">Stare sistem</a></span>
    </div>
  </footer>
  <script src="/public/login.js" defer></script>
</body>
</html>`;
}

export function createPagesRouter() {
  const router = Router();

  router.get('/', (req, res) => {
    const authAction = req.user
      ? `<p class="status-note">Autentificat ca <strong>${escapeHtml(req.user.username)}</strong> (rol: <code>${escapeHtml(req.user.role)}</code>).</p>`
      : `<div class="state-actions">
           <a class="btn btn-primary" href="/login">Autentificare</a>
         </div>`;

    const html = renderLayout({
      title: 'P36 · Râul Cibin · Sibiu — Situație hidrologică',
      user: req.user,
      body: `<div class="page-header">
        <div class="page-header-copy">
          <p class="eyebrow">P36 · Râul Cibin · Sibiu</p>
          <h1>Situație hidrologică și hartă stații</h1>
          <p class="lead">Monitorizare publică a cotelor apelor de pe Râul Cibin și afluenții din județul Sibiu față de pragurile oficiale CA / CI / CP și tendințele pe 6, 12 și 24 de ore.</p>
        </div>
      </div>

      <section class="legend-bar" aria-labelledby="legend-heading">
        <h2 id="legend-heading" class="legend-title">Legenda pragurilor oficiale INHGA / ABA Olt</h2>
        <ul class="legend-items">
          <li class="legend-item">
            <span class="status-badge status-badge--normal"><span aria-hidden="true">●</span> Normal</span>
            <span class="muted">Sub Cota de Atenție (CA)</span>
          </li>
          <li class="legend-item">
            <span class="status-badge status-badge--atentie"><span aria-hidden="true">▲</span> Atenție · CA</span>
            <span class="muted">Cod Galben</span>
          </li>
          <li class="legend-item">
            <span class="status-badge status-badge--inundatie"><span aria-hidden="true">◆</span> Inundație · CI</span>
            <span class="muted">Cod Portocaliu</span>
          </li>
          <li class="legend-item">
            <span class="status-badge status-badge--pericol"><span aria-hidden="true">■</span> Pericol · CP</span>
            <span class="muted">Cod Roșu</span>
          </li>
          <li class="legend-item">
            <span class="status-badge status-badge--stale"><span aria-hidden="true">○</span> Fără date</span>
            <span class="muted">Fără citiri recente</span>
          </li>
        </ul>
      </section>

      <section class="state-panel" aria-labelledby="stations-pending-heading">
        <span class="status-badge status-badge--stale"><span aria-hidden="true">○</span> În așteptarea datelor oficiale</span>
        <h2 id="stations-pending-heading">Stațiile hidrometrice de pe Râul Cibin vor apărea aici</h2>
        <p class="lead">Lista stațiilor reale, cotele zilnice (cm), pragurile oficiale CA / CI / CP, tendințele pe 6 / 12 / 24h și avertizările oficiale vor fi afișate automat după documentarea surselor în <code>DATA.md</code> și activarea ingestiei din INHGA (<code>hidro.ro</code>) și ABA Olt (<code>apeolt.ro</code>).</p>
        ${authAction}
      </section>`,
    });

    res.status(200).type('html').send(html);
  });

  router.get('/login', (req, res) => {
    const notice = req.user
      ? `<p class="status-note">Ești deja autentificat ca <strong>${escapeHtml(req.user.username)}</strong> (${escapeHtml(req.user.role)}). <a href="/">Înapoi la pagina principală</a></p>`
      : '';

    const html = renderLayout({
      title: 'Autentificare — P36 · Râul Cibin · Sibiu',
      user: req.user,
      mainClass: 'container container--narrow',
      body: `<section class="card">
        <p class="eyebrow">P36 · Râul Cibin · Sibiu</p>
        <h1>Autentificare</h1>
        ${notice}
        <form id="login-form" method="post" action="/api/auth/login" novalidate>
          <div class="field">
            <label for="username">Utilizator sau email</label>
            <input id="username" name="username" type="text" autocomplete="username" required>
          </div>
          <div class="field">
            <label for="password">Parolă</label>
            <input id="password" name="password" type="password" autocomplete="current-password" required>
          </div>
          <div id="login-error" class="alert-error" role="alert" hidden></div>
          <div class="actions">
            <button type="submit" id="login-submit" class="btn btn-primary">Intră în cont</button>
            <a class="btn btn-secondary" href="/">Înapoi</a>
          </div>
        </form>
      </section>`,
    });

    res.status(200).type('html').send(html);
  });

  return router;
}
