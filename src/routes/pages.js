import { Router } from 'express';
import {
  getDataQuality,
  getLocalityDetail,
  getStationDetail,
  listLocalities,
  listStationsWithLatest,
  listWarnings,
} from '../db/queries.js';
import { renderStationHistorySvg } from '../domain/stationMetrics.js';
import { maskDestination } from '../alerts/notifier.js';
import {
  escapeHtml,
  formatDateTimeRo,
  formatDurationRo,
  formatMetersAndDm,
  renderLayout,
  renderStatusBadge,
  renderThresholdLegend,
  renderTrendChips,
  renderWarningBanner,
} from '../views/layout.js';

const PIN_CLASS_BY_SLUG = {
  'gura-raului-cibin': 'pin-gura-raului-cibin',
  'cristian-cibin': 'pin-cristian-cibin',
  'sibiu-cibin': 'pin-sibiu-cibin',
  'casolt-hartibaciu': 'pin-casolt-hartibaciu',
  'talmaciu-cibin': 'pin-talmaciu-cibin',
  'cornet-olt': 'pin-cornet-olt',
};

function formatReadingPrimary(st) {
  const level = st.evaluation?.latest_level_cm;
  const discharge = st.evaluation?.latest_discharge_m3s;
  if (level !== null && level !== undefined) {
    return `${level} cm`;
  }
  if (discharge !== null && discharge !== undefined) {
    return `${Number(discharge).toFixed(2)} m³/s`;
  }
  return 'Fără citire';
}

function formatThresholdsInline(st) {
  const parts = [];
  parts.push(`CA: ${st.ca_cm !== null ? `${st.ca_cm} cm` : '—'}`);
  parts.push(`CI: ${st.ci_cm !== null ? `${st.ci_cm} cm` : '—'}`);
  parts.push(`CP: ${st.cp_cm !== null ? `${st.cp_cm} cm` : '—'}`);
  return parts.join(' · ');
}

function formatPinShortName(st) {
  return st.name.split('—')[0].trim().split('/')[0].trim();
}

function renderDashboardMap(stations) {
  const selected =
    stations.find((s) => s.slug === 'sibiu-cibin') || stations[0] || null;

  const pinsHtml = stations
    .map((st) => {
      const pinPos = PIN_CLASS_BY_SLUG[st.slug] || 'pin-sibiu-cibin';
      const isSelected = selected && st.slug === selected.slug;
      const readingText = formatReadingPrimary(st);
      const statusMeta = st.evaluation.status_meta;
      const updated = formatDateTimeRo(st.latest_measurement?.measured_at);
      return `<button
        type="button"
        class="map-pin map-pin--${escapeHtml(st.status)} ${pinPos}"
        data-station-pin="${escapeHtml(st.slug)}"
        data-name="${escapeHtml(st.name)}"
        data-river="Râul ${escapeHtml(st.river_name)} · Jud. ${escapeHtml(st.county)}"
        data-reading="${escapeHtml(readingText)}"
        data-status="${escapeHtml(st.status)}"
        data-status-label="${escapeHtml(`${statusMeta.symbol} ${statusMeta.label}`)}"
        data-ca="${escapeHtml(st.ca_cm !== null ? `${st.ca_cm} cm` : 'Nedocumentat')}"
        data-ci="${escapeHtml(st.ci_cm !== null ? `${st.ci_cm} cm` : 'Nedocumentat')}"
        data-cp="${escapeHtml(st.cp_cm !== null ? `${st.cp_cm} cm` : 'Nedocumentat')}"
        data-updated="${escapeHtml(updated)}"
        data-detail-href="/statii/${escapeHtml(st.slug)}"
        aria-pressed="${isSelected ? 'true' : 'false'}"
        aria-label="${escapeHtml(`Stația ${st.name}, ${readingText}, stare ${statusMeta.label}`)}"
      >
        <span aria-hidden="true">${escapeHtml(statusMeta.symbol)}</span>
        <span>${escapeHtml(formatPinShortName(st))}</span>
      </button>`;
    })
    .join('\n');

  const selectedPanel = selected
    ? `<aside class="selected-station-panel" id="selected-station-panel" aria-live="polite">
        <div class="stack-sm">
          <span class="eyebrow">Stație selectată pe hartă</span>
          <h3 id="panel-station-name">${escapeHtml(selected.name)}</h3>
          <p class="muted" id="panel-station-river">Râul ${escapeHtml(selected.river_name)} · Jud. ${escapeHtml(selected.county)}</p>
          <div id="panel-station-badge">${renderStatusBadge(selected.status)}</div>
          <p class="hero-level-number tabular" id="panel-station-reading">${escapeHtml(formatReadingPrimary(selected))}</p>
          <p class="muted">Ultima citire: <span class="tabular" id="panel-station-updated">${escapeHtml(formatDateTimeRo(selected.latest_measurement?.measured_at))}</span></p>
        </div>
        <div class="threshold-row">
          <div class="threshold-box threshold-box--ca">
            <span class="threshold-box-label">CA</span>
            <span class="threshold-box-val tabular" id="panel-station-ca">${escapeHtml(selected.ca_cm !== null ? `${selected.ca_cm} cm` : '—')}</span>
          </div>
          <div class="threshold-box threshold-box--ci">
            <span class="threshold-box-label">CI</span>
            <span class="threshold-box-val tabular" id="panel-station-ci">${escapeHtml(selected.ci_cm !== null ? `${selected.ci_cm} cm` : '—')}</span>
          </div>
          <div class="threshold-box threshold-box--cp">
            <span class="threshold-box-label">CP</span>
            <span class="threshold-box-val tabular" id="panel-station-cp">${escapeHtml(selected.cp_cm !== null ? `${selected.cp_cm} cm` : '—')}</span>
          </div>
        </div>
        <div class="state-actions">
          <a class="btn btn-primary btn-sm" id="panel-station-link" href="/statii/${escapeHtml(selected.slug)}">Vezi graficul și regula Twist</a>
        </div>
      </aside>`
    : '';

  return `<section class="card" aria-labelledby="map-section-heading">
    <div class="card-header">
      <div>
        <h2 id="map-section-heading">Hartă schematică — Râul Cibin, Hârtibaciu și Olt</h2>
        <p class="muted">Selectează o stație (mouse sau Tab + Enter) pentru detalii rapide și pragurile CA / CI / CP.</p>
      </div>
    </div>
    <div class="map-layout">
      <div>
        <div class="basin-map-canvas" role="region" aria-label="Hartă schematică a rețelei hidrometrice din județul Sibiu">
          <svg class="basin-map-svg" viewBox="0 0 800 450" aria-hidden="true">
            <path class="map-contour-line" d="M 40 390 Q 220 260 420 210 T 760 120"></path>
            <path class="map-contour-line" d="M 40 120 Q 260 110 460 150 T 760 280"></path>
            <path class="map-river-tributary" d="M 650 65 Q 610 130 580 230 L 575 262"></path>
            <path class="map-river-main" d="M 70 355 Q 160 315 270 252 T 450 198 T 575 262 T 680 355 L 755 410"></path>
            <text class="map-svg-flow" x="72" y="392">Amonte (Cindrel) ↗</text>
            <text class="map-svg-label" x="340" y="176">Râul Cibin</text>
            <text class="map-svg-label" x="620" y="138">Râul Hârtibaciu</text>
            <text class="map-svg-flow" x="595" y="428">↘ Aval · Confluență Râul Olt</text>
          </svg>
          ${pinsHtml}
        </div>
        <div class="map-caption">
          <span>Amonte → Aval: Gura Râului → Cristian → Sibiu → Tălmaciu → Cornet (+ afluent Hârtibaciu)</span>
          <span>Unitățile cm (miră) și m³/s (GloFAS) sunt afișate distinct.</span>
        </div>
      </div>
      ${selectedPanel}
    </div>
  </section>`;
}

export function createPagesRouter({ pool, notifier = null } = {}) {
  const router = Router();

  // DS-02: Main Hydrological Dashboard & Station Map
  router.get('/', async (req, res) => {
    const [stations, warnings] = await Promise.all([
      listStationsWithLatest(pool),
      listWarnings(pool),
    ]);

    const alertCount = stations.filter((s) =>
      ['atentie', 'inundatie', 'pericol'].includes(s.status)
    ).length;
    const staleCount = stations.filter((s) => s.is_stale).length;
    const latestTs = stations
      .map((s) => s.latest_measurement?.measured_at)
      .filter(Boolean)
      .sort()
      .pop();

    const stationsContent =
      stations.length === 0
        ? `<section class="state-panel" aria-labelledby="stations-empty-heading">
            ${renderStatusBadge('stale')}
            <h2 id="stations-empty-heading">Nu există stații hidrometrice încărcate</h2>
            <p class="lead">Rulează seed-ul de domeniu sau declanșează ingestia programată pentru a afișa rețeaua Râul Cibin — Județul Sibiu.</p>
          </section>`
        : `${renderDashboardMap(stations)}
          <section class="card stack-md" aria-labelledby="stations-list-heading">
            <div class="filter-bar">
              <div>
                <h2 id="stations-list-heading">Stații hidrometrice monitorizate (${stations.length})</h2>
                <p class="muted">Ordonate din amonte spre aval; apasă pe o stație pentru graficul pe 7 / 30 / 90 zile și regula Twist.</p>
              </div>
              <div class="filter-chips" role="group" aria-label="Filtrare stații după stare">
                <button type="button" class="filter-chip" data-station-filter="all" aria-pressed="true">Toate (${stations.length})</button>
                <button type="button" class="filter-chip" data-station-filter="alert" aria-pressed="false">În alertă (${alertCount})</button>
                <button type="button" class="filter-chip" data-station-filter="normal" aria-pressed="false">Normal</button>
                <button type="button" class="filter-chip" data-station-filter="stale" aria-pressed="false">Fără date (${staleCount})</button>
              </div>
            </div>

            <div class="station-table-wrap">
              <table class="hydro-table">
                <thead>
                  <tr>
                    <th>Stație / Râu</th>
                    <th>Valoare curentă</th>
                    <th>Praguri oficiale (CA / CI / CP)</th>
                    <th>Stare</th>
                    <th>Tendință 6h / 12h / 24h</th>
                    <th>Ultima citire</th>
                    <th>Detalii</th>
                  </tr>
                </thead>
                <tbody>
                  ${stations
                    .map(
                      (st) => `<tr data-station-row="${escapeHtml(st.slug)}" data-status-group="${escapeHtml(st.status)}">
                        <td>
                          <div class="station-name-cell">
                            <a class="station-name-primary" href="/statii/${escapeHtml(st.slug)}">${escapeHtml(st.name)}</a>
                            <span class="station-river-sub">Râul ${escapeHtml(st.river_name)} · Jud. ${escapeHtml(st.county)}${st.external_code ? ` · Cod ${escapeHtml(st.external_code)}` : ''}</span>
                          </div>
                        </td>
                        <td class="level-readout tabular">${escapeHtml(formatReadingPrimary(st))}</td>
                        <td class="thresholds-inline tabular">${escapeHtml(formatThresholdsInline(st))}</td>
                        <td>${renderStatusBadge(st.status)}</td>
                        <td>${renderTrendChips(st.evaluation.trends, st.evaluation.rapid_rise)}</td>
                        <td class="tabular muted">${escapeHtml(formatDateTimeRo(st.latest_measurement?.measured_at))}</td>
                        <td><a class="btn btn-secondary btn-sm" href="/statii/${escapeHtml(st.slug)}">Grafic</a></td>
                      </tr>`
                    )
                    .join('\n')}
                </tbody>
              </table>
            </div>

            <div class="station-cards">
              ${stations
                .map(
                  (st) => `<article class="station-card station-card--${escapeHtml(st.status)}" data-station-card="${escapeHtml(st.slug)}" data-status-group="${escapeHtml(st.status)}">
                    <div class="station-card-top">
                      <div>
                        <h3><a href="/statii/${escapeHtml(st.slug)}">${escapeHtml(st.name)}</a></h3>
                        <p class="muted">Râul ${escapeHtml(st.river_name)} · Jud. ${escapeHtml(st.county)}</p>
                      </div>
                      ${renderStatusBadge(st.status)}
                    </div>
                    <div class="station-card-metrics">
                      <div>
                        <span class="metric-label">Valoare curentă</span>
                        <span class="metric-value tabular">${escapeHtml(formatReadingPrimary(st))}</span>
                      </div>
                      <div>
                        <span class="metric-label">Ultima citire</span>
                        <span class="muted tabular">${escapeHtml(formatDateTimeRo(st.latest_measurement?.measured_at))}</span>
                      </div>
                    </div>
                    <p class="thresholds-inline tabular">${escapeHtml(formatThresholdsInline(st))}</p>
                    ${renderTrendChips(st.evaluation.trends, st.evaluation.rapid_rise)}
                    <div>
                      <a class="btn btn-secondary btn-sm" href="/statii/${escapeHtml(st.slug)}">Vezi detalii stație</a>
                    </div>
                  </article>`
                )
                .join('\n')}
            </div>
          </section>`;

    const html = renderLayout({
      title: 'P36 · Râul Cibin · Sibiu — Situație hidrologică',
      user: req.user,
      activeNav: 'home',
      body: `<div class="page-header">
        <div class="page-header-copy">
          <p class="eyebrow">P36 · Râul Cibin · Sibiu</p>
          <h1>Situație hidrologică și hartă stații</h1>
          <p class="lead">Monitorizare publică a cotelor și debitelor de pe Râul Cibin și afluenții din județul Sibiu față de pragurile oficiale CA / CI / CP și avertizările INHGA.</p>
        </div>
        <div class="header-actions">
          <a class="btn btn-primary" href="/localitati">Verifică localitatea ta</a>
          <a class="btn btn-secondary" href="/alerte">Alerte Email &amp; Telegram</a>
        </div>
      </div>

      ${renderWarningBanner(warnings)}

      <section aria-label="Rezumat rețea hidrometrică">
        <div class="kpi-grid">
          <article class="kpi-card">
            <span class="kpi-label">Stații monitorizate</span>
            <span class="kpi-value tabular">${stations.length}</span>
            <span class="kpi-sub">Rețea Cibin · Hârtibaciu · Olt</span>
          </article>
          <article class="kpi-card">
            <span class="kpi-label">Stații în atenție / alertă</span>
            <span class="kpi-value tabular">${alertCount}</span>
            <span class="kpi-sub">Cu histereză activă (CA / CI / CP)</span>
          </article>
          <article class="kpi-card">
            <span class="kpi-label">Fără date recente</span>
            <span class="kpi-value tabular">${staleCount}</span>
            <span class="kpi-sub">Fereastră prospețime &gt; 36h</span>
          </article>
          <article class="kpi-card">
            <span class="kpi-label">Ultima citire</span>
            <span class="kpi-value tabular">${escapeHtml(latestTs ? formatDateTimeRo(latestTs).split(',')[0] : '—')}</span>
            <span class="kpi-sub">${escapeHtml(latestTs ? formatDateTimeRo(latestTs) : 'Fără date')}</span>
          </article>
        </div>
      </section>

      ${stationsContent}
      ${renderThresholdLegend()}`,
    });

    return res.status(200).type('html').send(html);
  });

  // DS-03: Station Detail Screen
  router.get('/statii/:slug', async (req, res) => {
    const reqDays = Number.parseInt(String(req.query.days || '30'), 10);
    const days = reqDays === 7 || reqDays === 30 || reqDays === 90 ? reqDays : 30;
    const detail = await getStationDetail(pool, req.params.slug, { days });

    if (!detail) {
      return res.status(404).type('html').send(
        renderLayout({
          title: 'Stație inexistentă — P36 · Râul Cibin · Sibiu',
          user: req.user,
          activeNav: 'home',
          body: `<section class="state-panel state-panel--error">
            <h1>Stația solicitată nu există</h1>
            <p>Verifică adresa sau alege o stație din panoul principal.</p>
            <div class="state-actions"><a class="btn btn-primary" href="/">Înapoi la toate stațiile</a></div>
          </section>`,
        })
      );
    }

    const { station, measurements, evaluation, localities } = detail;
    const svgChart = renderStationHistorySvg({
      measurements,
      thresholds: { caCm: station.ca_cm, ciCm: station.ci_cm, cpCm: station.cp_cm },
      days,
    });

    const recentRows = [...measurements].reverse().slice(0, 30);
    const levelHeadline =
      evaluation.latest_level_cm !== null
        ? `${evaluation.latest_level_cm} cm (${formatMetersAndDm(evaluation.latest_level_cm)})`
        : 'Nedisponibil public (doar debit GloFAS)';
    const dischargeHeadline =
      evaluation.latest_discharge_m3s !== null
        ? `${Number(evaluation.latest_discharge_m3s).toFixed(2)} m³/s`
        : '—';

    const daysTabs = [7, 30, 90]
      .map(
        (d) =>
          `<a class="filter-chip" href="/statii/${escapeHtml(station.slug)}?days=${d}"${days === d ? ' aria-current="page"' : ''}>${d} zile</a>`
      )
      .join('\n');

    const html = renderLayout({
      title: `${station.name} — P36 · Râul Cibin · Sibiu`,
      user: req.user,
      activeNav: 'home',
      body: `<div class="page-header">
        <div class="page-header-copy">
          <p class="eyebrow"><a href="/">← Înapoi la toate stațiile</a> · Râul ${escapeHtml(station.river_name)} · Jud. ${escapeHtml(station.county)}</p>
          <h1>${escapeHtml(station.name)}</h1>
          <p class="lead">Serie istorică pe ${days} zile, praguri oficiale CA / CI / CP și evaluare live Twist (histereză și creștere rapidă pe serii cu găuri).</p>
        </div>
        <div class="header-actions">
          ${renderStatusBadge(evaluation.status)}
          <a class="btn btn-primary btn-sm" href="/alerte">Abonează-te la această stație</a>
        </div>
      </div>

      <section class="kpi-grid" aria-label="Indicatori stație">
        <article class="kpi-card">
          <span class="kpi-label">Cotă la miră (cm)</span>
          <span class="kpi-value tabular">${escapeHtml(evaluation.latest_level_cm !== null ? `${evaluation.latest_level_cm} cm` : '—')}</span>
          <span class="kpi-sub">${escapeHtml(levelHeadline)}</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">Debit modelat GloFAS (m³/s)</span>
          <span class="kpi-value tabular">${escapeHtml(dischargeHeadline)}</span>
          <span class="kpi-sub">Copernicus EMS via Open-Meteo (fără conversie artificială în cm)</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">Praguri oficiale (CA / CI / CP)</span>
          <span class="kpi-value tabular">${escapeHtml(station.ca_cm !== null ? `${station.ca_cm} cm` : '—')}</span>
          <span class="kpi-sub tabular">${escapeHtml(formatThresholdsInline(station))}</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">Ultima actualizare</span>
          <span class="kpi-value tabular">${escapeHtml(evaluation.latest_measured_at ? formatDateTimeRo(evaluation.latest_measured_at).split(',')[0] : '—')}</span>
          <span class="kpi-sub">${escapeHtml(formatDateTimeRo(evaluation.latest_measured_at))}</span>
        </article>
      </section>

      <section class="card stack-md" aria-labelledby="chart-heading">
        <div class="card-header">
          <div>
            <h2 id="chart-heading">Evoluție istorică (${days} zile)</h2>
            <p class="muted">Grafic SVG generat server-side fără librării externe, conform politicii CSP stricte.</p>
          </div>
          <nav class="filter-chips" aria-label="Interval grafic">${daysTabs}</nav>
        </div>
        <div class="chart-wrap">${svgChart}</div>
        <div>
          <h3>Tendință 6h / 12h / 24h</h3>
          ${renderTrendChips(evaluation.trends, evaluation.rapid_rise)}
        </div>
      </section>

      <div class="two-col-grid">
        <section class="card stack-sm" aria-labelledby="twist-hysteresis-heading">
          <h2 id="twist-hysteresis-heading">Histereză activă (TWIST-01)</h2>
          <p class="muted">Intrare în alertă la <strong>CA = ${escapeHtml(station.ca_cm !== null ? `${station.ca_cm} cm` : 'nedocumentat')}</strong>; ieșire la <strong>Normal</strong> abia când cota scade sub <strong class="tabular">${escapeHtml(evaluation.hysteresis.exitThresholdCm !== null ? `${evaluation.hysteresis.exitThresholdCm} cm` : '—')}</strong> (CA − ${escapeHtml(station.hysteresis_drop_cm)} cm) timp de cel puțin <strong>${escapeHtml(station.hysteresis_hold_hours)} ore</strong> consecutiv.</p>
          <p class="status-note">Stare histereză: <strong>${evaluation.hysteresis.hysteresisActive ? 'Histereză activă (menține alerta împotriva oscilațiilor)' : 'În afara benzii de histereză'}</strong>.</p>
        </section>

        <section class="card stack-sm" aria-labelledby="twist-rapid-heading">
          <h2 id="twist-rapid-heading">Detecție creștere rapidă (TWIST-02)</h2>
          <p class="muted">Fereastră glisantă <strong>${escapeHtml(station.rapid_rise_window_hours)} h</strong> (prag <strong>${escapeHtml(station.rapid_rise_cm_per_hour)} cm/h</strong> sau +30 cm continuu). Golurile &gt; 3h nu sunt interpolate artificial.</p>
          <p class="status-note">
            Rezultat: <strong>${evaluation.rapid_rise.rapidRise ? 'Creștere rapidă detectată' : 'Fără creștere rapidă'}</strong> ·
            Rată maximă: <span class="tabular">${escapeHtml(evaluation.rapid_rise.maxRateCmPerHour)} cm/h</span> ·
            Gol detectat: <strong>${evaluation.rapid_rise.gapDetected ? `Da (${evaluation.rapid_rise.maxGapHoursObserved} h)` : 'Nu'}</strong>
          </p>
        </section>
      </div>

      ${
        localities.length > 0
          ? `<section class="card stack-sm" aria-labelledby="downstream-loc-heading">
              <h2 id="downstream-loc-heading">Localități din aval corelate cu această stație</h2>
              <div class="state-actions">
                ${localities
                  .map(
                    (loc) =>
                      `<a class="btn btn-secondary btn-sm" href="/localitati/${escapeHtml(loc.slug)}">${escapeHtml(loc.name)} (+${escapeHtml(loc.propagation_delay_minutes)} min estimat)</a>`
                  )
                  .join('\n')}
              </div>
            </section>`
          : ''
      }

      <section class="card stack-md" aria-labelledby="readings-table-heading">
        <h2 id="readings-table-heading">Ultimele citiri înregistrate (${recentRows.length})</h2>
        <div class="station-table-wrap station-table-wrap--always">
          <table class="hydro-table">
            <thead>
              <tr>
                <th>Dată și oră</th>
                <th>Cotă (cm)</th>
                <th>Debit (m³/s)</th>
                <th>Tendință</th>
                <th>Precipitații (mm)</th>
                <th>Sursă</th>
              </tr>
            </thead>
            <tbody>
              ${
                recentRows.length === 0
                  ? '<tr><td colspan="6" class="muted">Nu există citiri în această fereastră.</td></tr>'
                  : recentRows
                      .map(
                        (m) => `<tr>
                          <td class="tabular">${escapeHtml(formatDateTimeRo(m.measured_at))}</td>
                          <td class="tabular">${m.level_cm !== null ? `${escapeHtml(m.level_cm)} cm` : '—'}</td>
                          <td class="tabular">${m.discharge_m3s !== null ? `${escapeHtml(Number(m.discharge_m3s).toFixed(2))} m³/s` : '—'}</td>
                          <td class="tabular">${escapeHtml(m.trend_symbol || '—')}</td>
                          <td class="tabular">${m.precipitation_mm !== null ? `${escapeHtml(m.precipitation_mm)} mm` : '—'}</td>
                          <td><code>${escapeHtml(m.source_code)}</code></td>
                        </tr>`
                      )
                      .join('\n')
              }
            </tbody>
          </table>
        </div>
      </section>`,
    });

    return res.status(200).type('html').send(html);
  });

  // DS-04 Index: Localities list
  router.get('/localitati', async (req, res) => {
    const localities = await listLocalities(pool);

    const cards =
      localities.length === 0
        ? `<section class="state-panel"><h2>Nu există localități configurate încă</h2></section>`
        : `<div class="plain-thresholds">
            ${localities
              .map((loc) => {
                const st = loc.reference_station;
                const status = st?.status || 'stale';
                return `<article class="card stack-sm">
                  <div class="station-card-top">
                    <div>
                      <h2><a href="/localitati/${escapeHtml(loc.slug)}">${escapeHtml(loc.name)}</a></h2>
                      <p class="muted">Râul ${escapeHtml(loc.river_name)} · Jud. ${escapeHtml(loc.county)}</p>
                    </div>
                    ${renderStatusBadge(status)}
                  </div>
                  <p>${escapeHtml(loc.plain_language_summary || '')}</p>
                  <p class="muted">Stație de referință: <strong>${escapeHtml(st?.name || '—')}</strong> · Propagare estimată: <strong class="tabular">${escapeHtml(formatDurationRo(loc.propagation_delay_minutes))}</strong> (${escapeHtml(loc.propagation_delay_minutes)} min)</p>
                  <div class="state-actions">
                    <a class="btn btn-primary btn-sm" href="/localitati/${escapeHtml(loc.slug)}">Deschide pagina localității</a>
                  </div>
                </article>`;
              })
              .join('\n')}
          </div>`;

    const html = renderLayout({
      title: 'Localități din aval — P36 · Râul Cibin · Sibiu',
      user: req.user,
      activeNav: 'localities',
      body: `<div class="page-header">
        <div class="page-header-copy">
          <p class="eyebrow">Pagini publice în limbaj simplu (DS-04)</p>
          <h1>Localități monitorizate în aval</h1>
          <p class="lead">Alege localitatea ta pentru a vedea starea râului fără jargon tehnic, explicația pragurilor CA / CI / CP, timpul estimat de propagare și numerele de urgență.</p>
        </div>
      </div>
      ${cards}`,
    });

    return res.status(200).type('html').send(html);
  });

  // DS-04 Detail: Plain-Language Locality Page
  router.get('/localitati/:slug', async (req, res) => {
    const detail = await getLocalityDetail(pool, req.params.slug);
    if (!detail) {
      return res.status(404).type('html').send(
        renderLayout({
          title: 'Localitate inexistentă — P36 · Râul Cibin · Sibiu',
          user: req.user,
          activeNav: 'localities',
          body: `<section class="state-panel state-panel--error">
            <h1>Localitatea nu a fost găsită</h1>
            <div class="state-actions"><a class="btn btn-primary" href="/localitati">Vezi toate localitățile</a></div>
          </section>`,
        })
      );
    }

    const { locality, reference_station: refStation, propagation_chain: chain, active_warnings: activeWarnings, latest_warning: latestWarning, propagation_explanation: propExp } = detail;
    const status = refStation?.status || 'stale';
    const heroTone = ['normal', 'atentie', 'inundatie', 'pericol'].includes(status)
      ? status
      : 'normal';

    const heroHeadline =
      status === 'pericol'
        ? 'Risc major de inundații (peste Cota de Pericol). Respectă imediat indicațiile ISU / 112.'
        : status === 'inundatie'
          ? 'Apa a depășit Cota de Inundație (CI). Protejează bunurile și evită zonele joase din luncă.'
          : status === 'atentie'
            ? 'Apa a depășit Cota de Atenție (CA). Urmărește evoluția și pregătește curtea joasă.'
            : status === 'stale'
              ? 'Momentan nu există citiri recente (ultimele 36h). Verifică pagina Calitate Date.'
              : 'Râul este în limite normale (sub Cota de Atenție). Nu sunt necesare măsuri de urgență.';

    const contacts = Array.isArray(locality.emergency_contacts) && locality.emergency_contacts.length > 0
      ? locality.emergency_contacts
      : [
          { label: 'Număr unic de urgență', phone: '112' },
          { label: 'ISU Sibiu', phone: '0269 211 212' },
        ];

    const warningsToShow = activeWarnings.length > 0 ? activeWarnings : latestWarning ? [latestWarning] : [];

    const html = renderLayout({
      title: `${locality.name} — Râul tău acum — P36`,
      user: req.user,
      activeNav: 'localities',
      body: `<div class="page-header">
        <div class="page-header-copy">
          <p class="eyebrow"><a href="/localitati">← Toate localitățile</a> · Pagină publică în limbaj simplu</p>
          <h1>${escapeHtml(locality.name)} — Râul ${escapeHtml(locality.river_name)}</h1>
          <p class="lead">${escapeHtml(locality.plain_language_summary || 'Starea actuală a râului explicată clar pentru locuitori, fără jargon tehnic.')}</p>
        </div>
        <div class="header-actions">
          <a class="btn btn-primary" href="/alerte">Primește alerte Telegram &amp; Email</a>
          ${refStation ? `<a class="btn btn-secondary" href="/statii/${escapeHtml(refStation.slug)}">Vezi graficul stației</a>` : ''}
        </div>
      </div>

      ${renderWarningBanner(warningsToShow)}

      <section class="locality-hero locality-hero--${heroTone}" aria-labelledby="river-now-heading">
        <div class="locality-hero-grid">
          <div class="stack-md">
            <div>
              <span class="eyebrow">Râul tău acum · Stația de referință: ${escapeHtml(refStation?.name || '—')}</span>
              <h2 id="river-now-heading">${escapeHtml(heroHeadline)}</h2>
            </div>
            <div>${renderStatusBadge(status)}</div>
            <div class="hero-level-block">
              <span class="hero-level-number tabular">${escapeHtml(refStation ? formatReadingPrimary(refStation) : '—')}</span>
              <span class="muted">Actualizat: <strong class="tabular">${escapeHtml(formatDateTimeRo(refStation?.latest_measurement?.measured_at))}</strong></span>
            </div>
            ${refStation ? renderTrendChips(refStation.evaluation.trends, refStation.evaluation.rapid_rise) : ''}
          </div>

          <div class="card stack-md">
            <h3>Unde este apa față de praguri</h3>
            <div class="threshold-gauge">
              <div class="gauge-track">
                <div class="gauge-fill gauge-fill--${heroTone}"></div>
              </div>
              <div class="gauge-markers">
                <div class="gauge-marker gauge-marker--normal">
                  <strong>Normal</strong>
                  <span class="tabular muted">&lt; ${escapeHtml(refStation?.ca_cm !== null && refStation?.ca_cm !== undefined ? `${refStation.ca_cm} cm` : 'CA')}</span>
                </div>
                <div class="gauge-marker gauge-marker--ca">
                  <strong>CA · Galben</strong>
                  <span class="tabular muted">${escapeHtml(refStation?.ca_cm !== null && refStation?.ca_cm !== undefined ? `${refStation.ca_cm} cm` : '—')}</span>
                </div>
                <div class="gauge-marker gauge-marker--ci">
                  <strong>CI · Portocaliu</strong>
                  <span class="tabular muted">${escapeHtml(refStation?.ci_cm !== null && refStation?.ci_cm !== undefined ? `${refStation.ci_cm} cm` : '—')}</span>
                </div>
                <div class="gauge-marker gauge-marker--cp">
                  <strong>CP · Roșu</strong>
                  <span class="tabular muted">${escapeHtml(refStation?.cp_cm !== null && refStation?.cp_cm !== undefined ? `${refStation.cp_cm} cm` : '—')}</span>
                </div>
              </div>
            </div>
            <p class="muted">Pe mira fizică de la mal, gradațiile sunt scrise în <strong>decimetri (dm)</strong>: <code>1 dm = 10 cm</code> (de ex., <code>30 dm = 300 cm = 3,00 m</code>).</p>
          </div>
        </div>
      </section>

      <div class="two-col-grid">
        <section class="explain-box" aria-labelledby="explain-alert-heading">
          <h2 id="explain-alert-heading">Ai primit alerta pentru că…</h2>
          <p class="muted">Explicație transparentă a regulilor automate (bazată pe feedback-ul locuitorilor din Sibiu):</p>
          <ul class="explain-list">
            ${
              propExp
                ? `<li><strong>Propagare din amonte:</strong> ${escapeHtml(propExp.explanation)}</li>`
                : `<li><strong>Timp de propagare estimat:</strong> o creștere importantă la stația din amonte (${escapeHtml(refStation?.name || '—')}) ajunge spre <strong>${escapeHtml(locality.name)}</strong> în aproximativ <strong class="tabular">${escapeHtml(formatDurationRo(locality.propagation_delay_minutes))} (${escapeHtml(locality.propagation_delay_minutes)} min)</strong>.</li>`
            }
            <li><strong>Alertă rapidă vs. lentă:</strong> la creșteri bruște (regula „creștere rapidă”), notificarea pleacă imediat pe Telegram / email; la creșteri lente, poți urmări din timp evoluția zilnică.</li>
            <li><strong>Fără alerte repetitive (histereză):</strong> odată intrată în atenție peste CA, starea nu oscilează la fiecare centimetru — revine la Normal abia după scădere stabilă sub <code>CA − ${escapeHtml(refStation?.hysteresis_drop_cm ?? 15)} cm</code> timp de <code>${escapeHtml(refStation?.hysteresis_hold_hours ?? 3)} ore</code>.</li>
          </ul>
        </section>

        <section class="card stack-md" aria-labelledby="propagation-heading">
          <div>
            <h2 id="propagation-heading">Timp estimat de propagare din amonte</h2>
            <p class="muted">Traseul apei din amonte către <strong>${escapeHtml(locality.name)}</strong> (timpi hidrologici orientativi):</p>
          </div>
          <ol class="propagation-steps">
            ${chain
              .map(
                (step, idx) => `<li class="propagation-step">
                  <span class="step-badge tabular">${idx === 0 ? 'Amonte' : `Stația ${idx + 1}`}</span>
                  <div class="stack-sm">
                    <strong><a href="/statii/${escapeHtml(step.slug)}">${escapeHtml(step.name)}</a></strong>
                    <p class="muted">
                      ${step.latest_level_cm !== null ? `Cotă: ${escapeHtml(step.latest_level_cm)} cm` : step.latest_discharge_m3s !== null ? `Debit modelat: ${escapeHtml(Number(step.latest_discharge_m3s).toFixed(2))} m³/s` : 'Fără citire'}
                      · ${renderStatusBadge(step.status)}
                    </p>
                  </div>
                </li>`
              )
              .join('\n')}
            <li class="propagation-step propagation-step--target">
              <span class="step-badge tabular">+${escapeHtml(locality.propagation_delay_minutes)} min</span>
              <div class="stack-sm">
                <strong>Localitatea ta · ${escapeHtml(locality.name)}</strong>
                <p class="muted">Întârziere estimată de la stația de referință: <strong>${escapeHtml(formatDurationRo(locality.propagation_delay_minutes))}</strong>.</p>
              </div>
            </li>
          </ol>
        </section>
      </div>

      <section class="card stack-md" aria-labelledby="plain-thresholds-heading">
        <div>
          <h2 id="plain-thresholds-heading">Ce înseamnă pragurile CA, CI, CP și mira (dm vs. cm)</h2>
          <p class="muted">Ghid practic pentru locuitori, redactat clar pe baza discuțiilor din comunitate:</p>
        </div>
        <div class="plain-thresholds">
          <article class="plain-threshold-card plain-threshold-card--normal">
            <h3>● Normal (sub CA)</h3>
            <p>Apa curge în limite obișnuite în albie. Nu există risc de revărsare.</p>
          </article>
          <article class="plain-threshold-card plain-threshold-card--ca">
            <h3>▲ CA — Cota de Atenție (Cod Galben)</h3>
            <p>Primul prag de avertizare: apa a crescut vizibil. Verifică curțile joase, subsolurile și urmărește alertele pe Telegram.</p>
          </article>
          <article class="plain-threshold-card plain-threshold-card--ci">
            <h3>◆ CI — Cota de Inundație (Cod Portocaliu)</h3>
            <p>Risc real de revărsare în zonele joase și inundare de gospodării. Mută bunurile de valoare și mașinile din zonele expuse.</p>
          </article>
          <article class="plain-threshold-card plain-threshold-card--cp">
            <h3>■ CP — Cota de Pericol (Cod Roșu)</h3>
            <p>Nivel critic cu risc major pentru vieți și bunuri. Urmează imediat instrucțiunile autorităților și pregătește evacuarea dacă se impune.</p>
          </article>
        </div>
      </section>

      <section class="card stack-md" aria-labelledby="contacts-heading">
        <h2 id="contacts-heading">Cine sună la cine în caz de urgență</h2>
        <div class="contact-grid">
          ${contacts
            .map(
              (c, idx) => `<article class="contact-card${idx === 0 ? ' contact-card--emergency' : ''}">
                <h3>${escapeHtml(c.label || 'Contact urgență')}</h3>
                <p class="contact-phone tabular">${escapeHtml(c.phone || c.number || '112')}</p>
                <p class="muted">${idx === 0 ? 'Apel gratuit în situații de pericol imediat.' : 'Dispecerat județean pentru situații de urgență.'}</p>
              </article>`
            )
            .join('\n')}
          <article class="contact-card">
            <h3>Alerte rapide pe telefon</h3>
            <p class="muted">Configurează alerte instant pe Telegram (~30 min în avans) sau Email din contul tău de abonat.</p>
            <div><a class="btn btn-secondary btn-sm" href="/alerte">Configurează alertele</a></div>
          </article>
        </div>
      </section>`,
    });

    return res.status(200).type('html').send(html);
  });

  // DS-06: Data Quality Screen
  router.get('/calitate-date', async (req, res) => {
    const dq = await getDataQuality(pool);

    const sourceCards =
      dq.latest_runs_by_source.length === 0
        ? `<section class="state-panel"><h2>Nu există încă rulări de ingestie înregistrate</h2></section>`
        : `<div class="plain-thresholds">
            ${dq.latest_runs_by_source
              .map((run) => {
                const badge =
                  run.status === 'ok'
                    ? renderStatusBadge('normal')
                    : run.status === 'partial'
                      ? renderStatusBadge('atentie')
                      : renderStatusBadge('pericol');
                return `<article class="card stack-sm">
                  <div class="station-card-top">
                    <h3><code>${escapeHtml(run.source_code)}</code></h3>
                    ${badge}
                  </div>
                  <p class="muted">Ultima rulare: <span class="tabular">${escapeHtml(formatDateTimeRo(run.started_at))}</span></p>
                  <p class="tabular">Preluat: <strong>${escapeHtml(run.records_fetched)}</strong> · Salvat/actualizat: <strong>${escapeHtml(run.records_upserted)}</strong></p>
                  ${run.error_message ? `<p class="alert-error">${escapeHtml(run.error_message)}</p>` : '<p class="muted">Fără erori la ultima execuție.</p>'}
                </article>`;
              })
              .join('\n')}
          </div>`;

    const html = renderLayout({
      title: 'Calitatea datelor — P36 · Râul Cibin · Sibiu',
      user: req.user,
      activeNav: 'quality',
      body: `<div class="page-header">
        <div class="page-header-copy">
          <p class="eyebrow">Transparență surse și prospețime (DS-06)</p>
          <h1>Calitatea datelor și rulări de ingestie</h1>
          <p class="lead">Fiecare sursă rulează izolat (Open-Meteo Copernicus GloFAS v4, INHGA hidro.ro, arhivă ABA Olt), astfel încât eroarea sau blocajul WAF al unei surse nu oprește colectarea celorlalte.</p>
        </div>
      </div>

      ${sourceCards}

      <section class="card stack-md" aria-labelledby="station-freshness-heading">
        <h2 id="station-freshness-heading">Acoperire istorică și prospețime per stație</h2>
        <div class="station-table-wrap station-table-wrap--always">
          <table class="hydro-table">
            <thead>
              <tr>
                <th>Stație</th>
                <th>Râu</th>
                <th>Zile istorice distincte</th>
                <th>Total citiri</th>
                <th>Ultima citire</th>
                <th>Prospețime</th>
              </tr>
            </thead>
            <tbody>
              ${dq.stations
                .map(
                  (st) => `<tr>
                    <td><a href="/statii/${escapeHtml(st.slug)}">${escapeHtml(st.name)}</a></td>
                    <td>${escapeHtml(st.river_name)}</td>
                    <td class="tabular"><strong>${escapeHtml(st.historical_days)}</strong> zile</td>
                    <td class="tabular">${escapeHtml(st.total_readings)}</td>
                    <td class="tabular">${escapeHtml(formatDateTimeRo(st.latest_measured_at))}</td>
                    <td>${renderStatusBadge(st.is_stale ? 'stale' : 'normal')}</td>
                  </tr>`
                )
                .join('\n')}
            </tbody>
          </table>
        </div>
      </section>

      <section class="card stack-md" aria-labelledby="recent-runs-heading">
        <h2 id="recent-runs-heading">Ultimele rulări de ingestie (${dq.recent_runs.length})</h2>
        <div class="station-table-wrap station-table-wrap--always">
          <table class="hydro-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Sursă</th>
                <th>Pornit</th>
                <th>Stare</th>
                <th>Preluat / Salvat</th>
                <th>Diagnostic</th>
              </tr>
            </thead>
            <tbody>
              ${dq.recent_runs
                .map(
                  (r) => `<tr>
                    <td class="tabular">#${escapeHtml(r.id)}</td>
                    <td><code>${escapeHtml(r.source_code)}</code></td>
                    <td class="tabular">${escapeHtml(formatDateTimeRo(r.started_at))}</td>
                    <td><code>${escapeHtml(r.status)}</code></td>
                    <td class="tabular">${escapeHtml(r.records_fetched)} / ${escapeHtml(r.records_upserted)}</td>
                    <td class="wrap-text muted">${escapeHtml(r.error_message || 'OK')}</td>
                  </tr>`
                )
                .join('\n')}
            </tbody>
          </table>
        </div>
      </section>`,
    });

    return res.status(200).type('html').send(html);
  });

  // DS-05: Subscriber Alerts & Subscriptions (authenticated abonat / admin)
  router.get('/alerte', async (req, res) => {
    if (!req.user) {
      return res.redirect(302, '/login?next=%2Falerte');
    }

    const [{ rows: userRows }, stations, localities] = await Promise.all([
      pool.query('SELECT id FROM users WHERE username = $1 LIMIT 1', [req.user.username]),
      listStationsWithLatest(pool),
      listLocalities(pool),
    ]);
    const userId = userRows[0]?.id ?? null;

    const [{ rows: subs }, { rows: alerts }] = userId
      ? await Promise.all([
          pool.query(
            `SELECT
               sub.id, sub.channel, sub.destination, sub.min_severity, sub.created_at,
               s.name AS station_name, l.name AS locality_name
             FROM subscriptions sub
             LEFT JOIN stations s ON s.id = sub.station_id
             LEFT JOIN localities l ON l.id = sub.locality_id
             WHERE sub.user_id = $1
             ORDER BY sub.created_at DESC, sub.id DESC`,
            [userId]
          ),
          pool.query(
            `SELECT
               a.id, a.alert_type, a.severity, a.explanation, a.estimated_arrival_at,
               a.delivery_status, a.sent_at, a.created_at, sub.channel
             FROM alerts a
             JOIN subscriptions sub ON sub.id = a.subscription_id
             WHERE sub.user_id = $1
             ORDER BY a.created_at DESC, a.id DESC
             LIMIT 30`,
            [userId]
          ),
        ])
      : [{ rows: [] }, { rows: [] }];

    const tgReady = Boolean(notifier?.isChannelConfigured('telegram'));
    const emailReady = Boolean(notifier?.isChannelConfigured('email'));

    const html = renderLayout({
      title: 'Alerte și abonamente — P36 · Râul Cibin · Sibiu',
      user: req.user,
      activeNav: 'alerts',
      body: `<div class="page-header">
        <div class="page-header-copy">
          <p class="eyebrow">Abonat: ${escapeHtml(req.user.username)} (DS-05)</p>
          <h1>Abonamente alerte Email &amp; Telegram</h1>
          <p class="lead">Configurează notificări deduplicate per stație și/sau localitate din aval. Destinațiile tale private nu sunt expuse niciodată pe paginile publice.</p>
        </div>
      </div>

      <section class="kpi-grid" aria-label="Stare canale notificare">
        <article class="kpi-card">
          <span class="kpi-label">Canal Telegram</span>
          <span class="kpi-value">${tgReady ? 'Activ' : 'Neconfigurat'}</span>
          <span class="kpi-sub">${tgReady ? 'Bot Telegram configurat pe server' : 'Necesită TELEGRAM_BOT_TOKEN pe server'}</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">Canal Email</span>
          <span class="kpi-value">${emailReady ? 'Activ' : 'Neconfigurat'}</span>
          <span class="kpi-sub">${emailReady ? 'Server SMTP / API Email activ' : 'Necesită SMTP_URL sau RESEND_API_KEY + ALERT_FROM_EMAIL'}</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">Abonamentele tale</span>
          <span class="kpi-value tabular">${subs.length}</span>
          <span class="kpi-sub">Deduplicate automat prin cheie unică</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">Alerte în istoric</span>
          <span class="kpi-value tabular">${alerts.length}</span>
          <span class="kpi-sub">Cu explicație și timp de propagare</span>
        </article>
      </section>

      <section class="card stack-md" aria-labelledby="new-sub-heading">
        <h2 id="new-sub-heading">Adaugă un abonament nou</h2>
        <form id="subscription-form" class="form-grid" novalidate>
          <div class="field">
            <label for="sub-station">Stație hidrometrică (opțional dacă alegi localitate)</label>
            <select id="sub-station" name="station_slug">
              <option value="">— Selectează stația —</option>
              ${stations.map((s) => `<option value="${escapeHtml(s.slug)}">${escapeHtml(s.name)}</option>`).join('\n')}
            </select>
          </div>
          <div class="field">
            <label for="sub-locality">Localitate din aval (opțional)</label>
            <select id="sub-locality" name="locality_slug">
              <option value="">— Selectează localitatea —</option>
              ${localities.map((l) => `<option value="${escapeHtml(l.slug)}">${escapeHtml(l.name)} (+${escapeHtml(l.propagation_delay_minutes)} min)</option>`).join('\n')}
            </select>
          </div>
          <div class="field">
            <label for="sub-channel">Canal notificare</label>
            <select id="sub-channel" name="channel" required>
              <option value="telegram">Telegram (notificare rapidă pe telefon)</option>
              <option value="email">Email</option>
            </select>
          </div>
          <div class="field">
            <label for="sub-destination">Destinație (Telegram chat_id numeric sau adresă email)</label>
            <input id="sub-destination" name="destination" type="text" required placeholder="ex: 123456789 sau nume@exemplu.ro">
          </div>
          <div class="field">
            <label for="sub-severity">Prag minim alertă</label>
            <select id="sub-severity" name="min_severity">
              <option value="atentie">CA — Cota de Atenție (recomandat)</option>
              <option value="inundatie">CI — Cota de Inundație</option>
              <option value="pericol">CP — Cota de Pericol</option>
              <option value="rapid_rise">Doar creștere rapidă (Twist)</option>
            </select>
          </div>
          <div class="actions">
            <button type="submit" class="btn btn-primary">Salvează abonamentul</button>
          </div>
        </form>
        <div id="sub-feedback" class="status-note" role="status" hidden></div>
      </section>

      <section class="card stack-md" aria-labelledby="my-subs-heading">
        <h2 id="my-subs-heading">Abonamentele tale active (${subs.length})</h2>
        ${
          subs.length === 0
            ? '<p class="muted">Nu ai niciun abonament încă. Completează formularul de mai sus pentru a primi alerte pe Telegram sau Email.</p>'
            : `<div class="station-table-wrap station-table-wrap--always">
                <table class="hydro-table">
                  <thead>
                    <tr>
                      <th>Țintă</th>
                      <th>Canal</th>
                      <th>Destinație (mascată)</th>
                      <th>Prag minim</th>
                      <th>Acțiuni</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${subs
                      .map(
                        (s) => `<tr>
                          <td>${escapeHtml([s.station_name, s.locality_name].filter(Boolean).join(' · '))}</td>
                          <td><code>${escapeHtml(s.channel)}</code></td>
                          <td class="tabular">${escapeHtml(maskDestination(s.channel, s.destination))}</td>
                          <td><code>${escapeHtml(s.min_severity)}</code></td>
                          <td>
                            <div class="state-actions">
                              <button type="button" class="btn btn-secondary btn-sm" data-sub-test="${escapeHtml(s.id)}">Trimite test</button>
                              <button type="button" class="btn btn-secondary btn-sm" data-sub-delete="${escapeHtml(s.id)}">Șterge</button>
                            </div>
                          </td>
                        </tr>`
                      )
                      .join('\n')}
                  </tbody>
                </table>
              </div>`
        }
      </section>

      <section class="card stack-md" aria-labelledby="alert-history-heading">
        <h2 id="alert-history-heading">Istoric alerte livrate și deduplicate (${alerts.length})</h2>
        ${
          alerts.length === 0
            ? '<p class="muted">Nu au fost declanșate alerte pentru abonamentele tale până acum.</p>'
            : `<div class="stack-sm">
                ${alerts
                  .map(
                    (a) => `<article class="station-card station-card--${escapeHtml(a.severity)}">
                      <div class="station-card-top">
                        ${renderStatusBadge(a.severity)}
                        <span class="muted tabular">${escapeHtml(formatDateTimeRo(a.created_at))} · <code>${escapeHtml(a.channel)}</code> · <code>${escapeHtml(a.delivery_status)}</code></span>
                      </div>
                      <p>${escapeHtml(a.explanation)}</p>
                      ${a.estimated_arrival_at ? `<p class="muted">Sosire estimată în aval: <strong class="tabular">${escapeHtml(formatDateTimeRo(a.estimated_arrival_at))}</strong></p>` : ''}
                    </article>`
                  )
                  .join('\n')}
              </div>`
        }
      </section>`,
    });

    return res.status(200).type('html').send(html);
  });

  // DS-07: Admin Panel (strict server-side 401/403/200)
  router.get('/admin', async (req, res) => {
    if (!req.user) {
      return res.status(401).type('html').send(
        renderLayout({
          title: 'Autentificare necesară — Panou Admin',
          user: null,
          activeNav: 'admin',
          mainClass: 'container container--narrow',
          body: `<section class="state-panel state-panel--error">
            <h1>Autentificare necesară (401)</h1>
            <p>Panoul de administrare necesită un cont cu rol <code>admin</code>.</p>
            <div class="state-actions"><a class="btn btn-primary" href="/login?next=%2Fadmin">Autentificare</a></div>
          </section>`,
        })
      );
    }

    if (req.user.role !== 'admin') {
      return res.status(403).type('html').send(
        renderLayout({
          title: 'Acces interzis — Panou Admin',
          user: req.user,
          activeNav: 'admin',
          mainClass: 'container container--narrow',
          body: `<section class="state-panel state-panel--error">
            <h1>Acces interzis (403)</h1>
            <p>Contul tău (<code>${escapeHtml(req.user.role)}</code>) nu are drepturi de administrator.</p>
            <div class="state-actions"><a class="btn btn-primary" href="/">Înapoi la pagina principală</a></div>
          </section>`,
        })
      );
    }

    const [stations, localities] = await Promise.all([
      listStationsWithLatest(pool),
      listLocalities(pool),
    ]);

    const html = renderLayout({
      title: 'Panou administrare — P36 · Râul Cibin · Sibiu',
      user: req.user,
      activeNav: 'admin',
      body: `<div class="page-header">
        <div class="page-header-copy">
          <p class="eyebrow">Acces protejat server-side · rol admin (DS-07)</p>
          <h1>Panou administrare hidrologică</h1>
          <p class="lead">Configurează pragurile oficiale CA / CI / CP, parametrii de histereză (X cm / Y ore), timpii de propagare în aval și declanșează manual ingestia sau evaluarea alertelor.</p>
        </div>
        <div class="header-actions">
          <button type="button" id="admin-run-ingest" class="btn btn-primary btn-sm">Rulează ingestie acum</button>
          <button type="button" id="admin-run-eval" class="btn btn-secondary btn-sm">Evaluează alerte Twist</button>
        </div>
      </div>

      <div id="admin-feedback" class="status-note" role="status" hidden></div>

      <section class="card stack-md" aria-labelledby="admin-stations-heading">
        <h2 id="admin-stations-heading">Stații hidrometrice — Praguri &amp; Histereză</h2>
        <div class="stack-md">
          ${stations
            .map(
              (st) => `<form class="admin-row-form" data-admin-station-form="${escapeHtml(st.slug)}">
                <div class="admin-row-header">
                  <strong>${escapeHtml(st.name)}</strong>
                  <span class="muted"><code>${escapeHtml(st.slug)}</code></span>
                </div>
                <div class="admin-fields-grid">
                  <div class="field">
                    <label for="ca-${escapeHtml(st.slug)}">CA (cm)</label>
                    <input id="ca-${escapeHtml(st.slug)}" name="ca_cm" type="number" value="${st.ca_cm !== null ? escapeHtml(st.ca_cm) : ''}">
                  </div>
                  <div class="field">
                    <label for="ci-${escapeHtml(st.slug)}">CI (cm)</label>
                    <input id="ci-${escapeHtml(st.slug)}" name="ci_cm" type="number" value="${st.ci_cm !== null ? escapeHtml(st.ci_cm) : ''}">
                  </div>
                  <div class="field">
                    <label for="cp-${escapeHtml(st.slug)}">CP (cm)</label>
                    <input id="cp-${escapeHtml(st.slug)}" name="cp_cm" type="number" value="${st.cp_cm !== null ? escapeHtml(st.cp_cm) : ''}">
                  </div>
                  <div class="field">
                    <label for="hdrop-${escapeHtml(st.slug)}">Histereză X (cm)</label>
                    <input id="hdrop-${escapeHtml(st.slug)}" name="hysteresis_drop_cm" type="number" min="0" value="${escapeHtml(st.hysteresis_drop_cm)}" required>
                  </div>
                  <div class="field">
                    <label for="hhold-${escapeHtml(st.slug)}">Histereză Y (ore)</label>
                    <input id="hhold-${escapeHtml(st.slug)}" name="hysteresis_hold_hours" type="number" min="0" value="${escapeHtml(st.hysteresis_hold_hours)}" required>
                  </div>
                  <div class="field">
                    <label for="rrate-${escapeHtml(st.slug)}">Creștere rapidă (cm/h)</label>
                    <input id="rrate-${escapeHtml(st.slug)}" name="rapid_rise_cm_per_hour" type="number" step="0.5" min="1" value="${escapeHtml(st.rapid_rise_cm_per_hour)}" required>
                  </div>
                </div>
                <div class="actions">
                  <button type="submit" class="btn btn-secondary btn-sm">Salvează stația</button>
                </div>
              </form>`
            )
            .join('\n')}
        </div>
      </section>

      <section class="card stack-md" aria-labelledby="admin-localities-heading">
        <h2 id="admin-localities-heading">Localități din aval — Timpi estimați de propagare</h2>
        <div class="stack-md">
          ${localities
            .map(
              (loc) => `<form class="admin-row-form" data-admin-locality-form="${escapeHtml(loc.slug)}">
                <div class="admin-row-header">
                  <strong>${escapeHtml(loc.name)}</strong>
                  <span class="muted"><code>${escapeHtml(loc.slug)}</code> · Referință: ${escapeHtml(loc.reference_station?.name || '—')}</span>
                </div>
                <div class="admin-fields-grid">
                  <div class="field">
                    <label for="delay-${escapeHtml(loc.slug)}">Întârziere propagare (minute)</label>
                    <input id="delay-${escapeHtml(loc.slug)}" name="propagation_delay_minutes" type="number" min="0" max="1440" value="${escapeHtml(loc.propagation_delay_minutes)}" required>
                  </div>
                  <div class="field field--wide">
                    <label for="sum-${escapeHtml(loc.slug)}">Descriere în limbaj simplu</label>
                    <input id="sum-${escapeHtml(loc.slug)}" name="plain_language_summary" type="text" value="${escapeHtml(loc.plain_language_summary || '')}">
                  </div>
                </div>
                <div class="actions">
                  <button type="submit" class="btn btn-secondary btn-sm">Salvează localitatea</button>
                </div>
              </form>`
            )
            .join('\n')}
        </div>
      </section>`,
    });

    return res.status(200).type('html').send(html);
  });

  // DS-01: Login Screen
  router.get('/login', (req, res) => {
    const rawNext = typeof req.query.next === 'string' ? req.query.next.trim() : '';
    const safeNext = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';
    const notice = req.user
      ? `<p class="status-note">Ești deja autentificat ca <strong>${escapeHtml(req.user.username)}</strong> (${escapeHtml(req.user.role)}). <a href="/">Înapoi la pagina principală</a></p>`
      : '';

    const html = renderLayout({
      title: 'Autentificare — P36 · Râul Cibin · Sibiu',
      user: req.user,
      activeNav: 'login',
      mainClass: 'container container--narrow',
      body: `<section class="card">
        <p class="eyebrow">P36 · Râul Cibin · Sibiu</p>
        <h1>Autentificare</h1>
        ${notice}
        <form id="login-form" method="post" action="/api/auth/login" data-next-url="${escapeHtml(safeNext)}" novalidate>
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
