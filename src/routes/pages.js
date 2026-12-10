import { Router } from 'express';

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderLayout({ title, body }) {
  return `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="/public/styles.css">
</head>
<body>
  <main class="container">
    ${body}
  </main>
  <script src="/public/login.js" defer></script>
</body>
</html>`;
}

export function createPagesRouter() {
  const router = Router();

  router.get('/', (req, res) => {
    const authBlock = req.user
      ? `<p class="status-note">Autentificat ca <strong>${escapeHtml(req.user.username)}</strong> (rol: <code>${escapeHtml(req.user.role)}</code>).</p>
         <div class="actions">
           <button type="button" id="logout-btn" class="btn btn-secondary">Deconectare</button>
           <a class="btn btn-secondary" href="/health">Stare sistem (/health)</a>
         </div>`
      : `<div class="actions">
           <a class="btn btn-primary" href="/login">Autentificare</a>
           <a class="btn btn-secondary" href="/health">Stare sistem (/health)</a>
         </div>`;

    const html = renderLayout({
      title: 'Cotele râurilor Sibiu / Bazinul Olt — P36',
      body: `<section class="card">
        <p class="eyebrow">Județul Sibiu · Bazinul hidrografic Olt</p>
        <h1>Cotele râurilor Sibiu / Bazinul Olt — P36</h1>
        <p class="lead">Platformă de monitorizare a cotelor apelor și a alertelor de inundații. Schelet de producție activ.</p>
        ${authBlock}
      </section>`,
    });

    res.status(200).type('html').send(html);
  });

  router.get('/login', (req, res) => {
    const notice = req.user
      ? `<p class="status-note">Ești deja autentificat ca <strong>${escapeHtml(req.user.username)}</strong> (${escapeHtml(req.user.role)}). <a href="/">Înapoi la pagina principală</a></p>`
      : '';

    const html = renderLayout({
      title: 'Autentificare — P36',
      body: `<section class="card">
        <p class="eyebrow">P36 · Sibiu / Bazinul Olt</p>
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
