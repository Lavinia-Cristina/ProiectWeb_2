import { STATUS_META } from '../domain/stationMetrics.js';

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatDateTimeRo(iso) {
  if (!iso) {
    return '—';
  }
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) {
    return '—';
  }
  try {
    return new Intl.DateTimeFormat('ro-RO', {
      timeZone: 'Europe/Bucharest',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function formatMetersAndDm(cm) {
  if (cm === null || cm === undefined || !Number.isFinite(Number(cm))) {
    return '—';
  }
  const num = Number(cm);
  const meters = (num / 100).toFixed(2).replace('.', ',');
  const dm = (num / 10).toFixed(1).replace('.', ',').replace(',0', '');
  return `${meters} m (${dm} dm)`;
}

export function formatDurationRo(minutes) {
  if (!Number.isFinite(Number(minutes))) {
    return '—';
  }
  const mins = Math.round(Number(minutes));
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours === 0) {
    return `${rem} minute`;
  }
  const hourWord = hours === 1 ? '1 oră' : `${hours} ore`;
  return rem === 0 ? hourWord : `${hourWord} și ${rem} minute`;
}

export function renderStatusBadge(statusCode) {
  const meta = STATUS_META[statusCode] || STATUS_META.stale;
  return `<span class="status-badge status-badge--${escapeHtml(meta.code)}"><span aria-hidden="true">${escapeHtml(meta.symbol)}</span><span>${escapeHtml(meta.label)}</span></span>`;
}

const SOURCE_STATUS_META = {
  ok: { tone: 'normal', symbol: '●', label: 'Activ / OK' },
  partial: { tone: 'atentie', symbol: '▲', label: 'Parțial' },
  running: { tone: 'stale', symbol: '○', label: 'În curs' },
  error: { tone: 'pericol', symbol: '■', label: 'Eroare sursă' },
};

export function renderSourceStatusBadge(runStatus) {
  const meta = SOURCE_STATUS_META[runStatus] || SOURCE_STATUS_META.error;
  return `<span class="status-badge status-badge--${escapeHtml(meta.tone)}"><span aria-hidden="true">${escapeHtml(meta.symbol)}</span><span>${escapeHtml(meta.label)}</span></span>`;
}

function formatTrendChip(label, delta, unit) {
  if (delta === null || delta === undefined) {
    return `<span class="trend-chip trend-chip--steady tabular">${escapeHtml(label)}: —</span>`;
  }
  const sign = delta > 0 ? '+' : '';
  const arrow = delta > 0 ? '↗' : delta < 0 ? '↘' : '→';
  const cls = delta > 0 ? 'trend-chip--up' : delta < 0 ? 'trend-chip--down' : 'trend-chip--steady';
  return `<span class="trend-chip ${cls} tabular">${escapeHtml(label)}: ${arrow} ${sign}${escapeHtml(delta)} ${escapeHtml(unit || '')}</span>`;
}

export function renderTrendChips(trends, rapidRise) {
  const unit = trends?.unit || '';
  const rapidTag = rapidRise?.rapidRise
    ? '<span class="rapid-rise-tag">▲ Creștere rapidă detectată</span>'
    : '';
  return `<div class="trend-list">
    ${formatTrendChip('6h', trends?.delta6h, unit)}
    ${formatTrendChip('12h', trends?.delta12h, unit)}
    ${formatTrendChip('24h', trends?.delta24h, unit)}
    ${rapidTag}
  </div>`;
}

export function renderWarningBanner(warnings = []) {
  const active = warnings.filter((w) => w.is_active);
  if (active.length === 0) {
    const latest = warnings[0];
    const latestNote = latest
      ? `Ultima atenționare arhivată INHGA: ${escapeHtml(latest.title)} (${escapeHtml(formatDateTimeRo(latest.starts_at))} – ${escapeHtml(formatDateTimeRo(latest.ends_at))}).`
      : 'Nu există avertizări oficiale active în baza de date.';
    return `<section class="warning-banner warning-banner--normal" aria-labelledby="official-warning-heading">
      <div class="warning-banner-header">
        <h2 id="official-warning-heading" class="warning-banner-title">
          <span aria-hidden="true">●</span>
          <span>Nicio avertizare hidrologică oficială activă pentru Râul Cibin</span>
        </h2>
        <span class="warning-banner-meta">Sursă: INHGA (hidro.ro)</span>
      </div>
      <p class="warning-banner-body">${latestNote}</p>
    </section>`;
  }

  const primary = active[0];
  const severityMap = {
    galben: { cls: 'atentie', symbol: '▲', label: 'Cod Galben' },
    portocaliu: { cls: 'inundatie', symbol: '◆', label: 'Cod Portocaliu' },
    rosu: { cls: 'pericol', symbol: '■', label: 'Cod Roșu' },
  };
  const sev = severityMap[primary.severity] || severityMap.galben;
  const basinsText =
    Array.isArray(primary.affected_basins) && primary.affected_basins.length > 0
      ? primary.affected_basins.join(', ')
      : 'Vezi comunicatul oficial INHGA';

  return `<section class="warning-banner warning-banner--${sev.cls}" aria-labelledby="official-warning-heading">
    <div class="warning-banner-header">
      <h2 id="official-warning-heading" class="warning-banner-title">
        <span aria-hidden="true">${sev.symbol}</span>
        <span>Avertizare hidrologică oficială · ${sev.label} — ${escapeHtml(primary.title)}</span>
      </h2>
      <span class="warning-banner-meta tabular">Valabil: ${escapeHtml(formatDateTimeRo(primary.starts_at))} – ${escapeHtml(formatDateTimeRo(primary.ends_at))}</span>
    </div>
    <p class="warning-banner-body">${escapeHtml(primary.summary)}</p>
    <div class="warning-banner-footer">
      <span><strong>Zone vizate:</strong> ${escapeHtml(basinsText)}</span>
      <span><a href="${escapeHtml(primary.source_url)}" rel="noopener noreferrer" target="_blank">Vezi comunicatul oficial INHGA</a></span>
    </div>
  </section>`;
}

export function renderThresholdLegend() {
  return `<section class="legend-bar" aria-labelledby="legend-heading">
    <h2 id="legend-heading" class="legend-title">Legenda pragurilor oficiale INHGA / ABA Olt</h2>
    <ul class="legend-items">
      <li class="legend-item">
        ${renderStatusBadge('normal')}
        <span class="muted">Sub Cota de Atenție (CA)</span>
      </li>
      <li class="legend-item">
        ${renderStatusBadge('atentie')}
        <span class="muted">Cod Galben</span>
      </li>
      <li class="legend-item">
        ${renderStatusBadge('inundatie')}
        <span class="muted">Cod Portocaliu</span>
      </li>
      <li class="legend-item">
        ${renderStatusBadge('pericol')}
        <span class="muted">Cod Roșu</span>
      </li>
      <li class="legend-item">
        ${renderStatusBadge('stale')}
        <span class="muted">Fără citiri în ultimele 36h</span>
      </li>
    </ul>
  </section>`;
}

function renderNavLink(href, label, activeNav, key) {
  const currentAttr = activeNav === key ? ' aria-current="page"' : '';
  return `<a class="nav-link" href="${href}"${currentAttr}>${escapeHtml(label)}</a>`;
}

function renderHeader(user, activeNav) {
  const adminNav =
    user?.role === 'admin' ? renderNavLink('/admin', 'Admin', activeNav, 'admin') : '';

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
      <nav class="main-nav" aria-label="Navigare principală">
        ${renderNavLink('/', 'Situație stații', activeNav, 'home')}
        ${renderNavLink('/localitati', 'Localități', activeNav, 'localities')}
        ${renderNavLink('/calitate-date', 'Calitate date', activeNav, 'quality')}
        ${renderNavLink('/alerte', 'Alerte', activeNav, 'alerts')}
        ${adminNav}
      </nav>
      <div class="header-actions">
        <button type="button" id="theme-toggle" class="btn btn-secondary btn-sm" aria-pressed="false">Temă: Luminos</button>
        ${authControls}
      </div>
    </div>
  </header>`;
}

export function renderLayout({
  title,
  user,
  activeNav = 'home',
  mainClass = 'container stack-lg',
  body,
}) {
  return `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <link rel="icon" type="image/svg+xml" href="/public/favicon.svg">
  <link rel="stylesheet" href="/public/styles.css">
</head>
<body>
  <a class="skip-link" href="#main-content">Sari la conținutul principal</a>
  ${renderHeader(user, activeNav)}
  <main id="main-content" class="${mainClass}">
    ${body}
  </main>
  <footer class="app-footer">
    <div class="app-footer-inner">
      <span>P36 · Râul Cibin · Sibiu — Monitorizare hidrologică publică</span>
      <span>Surse: Open-Meteo Copernicus GloFAS v4, INHGA (hidro.ro) &amp; praguri ABA Olt · <a href="/calitate-date">Calitate date</a> · <a href="/health">Stare sistem</a></span>
    </div>
  </footer>
  <script src="/public/login.js" defer></script>
</body>
</html>`;
}
