import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOpenMeteoUrl,
  parseOpenMeteoFloodPayload,
} from '../src/ingest/openMeteoFlood.js';
import {
  buildInhgaRequestHeaders,
  parseInhgaBulletinDetailHtml,
  parseInhgaBulletinListHtml,
  parseInhgaWarningDetailHtml,
  parseInhgaWarningListHtml,
} from '../src/ingest/inhgaWarnings.js';
import {
  parseAbaOltPdfBuffer,
  parseAbaOltTextTable,
} from '../src/ingest/abaOltArchive.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const FIXTURES_DIR = path.join(ROOT, 'docs', 'data', 'fixtures');
const FIELD_DIR = path.join(ROOT, 'docs', 'field');

describe('Open-Meteo Flood parser (C-001 real fixtures)', () => {
  const STATIONS = [
    { slug: 'gura-raului-cibin', dec12: 0.25, dec13: 0.25 },
    { slug: 'cristian-cibin', dec12: 1.74, dec13: 1.73 },
    { slug: 'sibiu-cibin', dec12: 2.84, dec13: 2.78 },
    { slug: 'casolt-hartibaciu', dec12: 0.08, dec13: 0.08 },
    { slug: 'talmaciu-cibin', dec12: 4.94, dec13: 4.81 },
    { slug: 'cornet-olt', dec12: 14.63, dec13: 13.83 },
  ];

  it('builds valid C-001 Open-Meteo Flood URLs with backfill and forecast params', () => {
    const url = new URL(
      buildOpenMeteoUrl({ latitude: 45.798, longitude: 24.151, pastDays: 30, forecastDays: 7 })
    );
    assert.equal(url.origin, 'https://flood-api.open-meteo.com');
    assert.equal(url.pathname, '/v1/flood');
    assert.equal(url.searchParams.get('latitude'), '45.798');
    assert.equal(url.searchParams.get('longitude'), '24.151');
    assert.equal(url.searchParams.get('past_days'), '30');
    assert.equal(url.searchParams.get('forecast_days'), '7');
    assert.match(url.searchParams.get('daily'), /river_discharge/);
  });

  it('parses all 6 real Sibiu/Cibin/Hartibaciu/Olt fixtures without synthetic cm conversion', () => {
    for (const st of STATIONS) {
      const file = path.join(FIXTURES_DIR, `open-meteo-flood-${st.slug}-2026-12-13.json`);
      const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
      const rows = parseOpenMeteoFloodPayload(payload, { referenceDate: '2026-12-13' });

      assert.equal(rows.length, 37, `${st.slug} should have 37 daily values`);
      assert.equal(
        rows.filter((r) => !r.isForecast).length,
        31,
        `${st.slug} should have 31 historical/current days`
      );
      assert.equal(
        rows.filter((r) => r.isForecast).length,
        6,
        `${st.slug} should have 6 forecast days`
      );

      for (const row of rows) {
        assert.equal(row.levelCm, null, 'must keep levelCm null (unit separation D-006)');
        assert.ok(Number.isFinite(row.dischargeM3s) && row.dischargeM3s >= 0);
      }

      const row12 = rows.find((r) => r.measuredAt === '2026-12-12T00:00:00Z');
      const row13 = rows.find((r) => r.measuredAt === '2026-12-13T00:00:00Z');
      assert.equal(row12.dischargeM3s, st.dec12);
      assert.equal(row13.dischargeM3s, st.dec13);
      assert.equal(row13.isForecast, false);
    }
  });
});

describe('INHGA hidro.ro HTML parser (C-002 real fixtures)', () => {
  it('extracts unique warning detail URLs in order from avertizari-2 fixture', () => {
    const html = fs.readFileSync(
      path.join(FIXTURES_DIR, 'hidro-avertizari-2026-12-13.html'),
      'utf8'
    );
    const urls = parseInhgaWarningListHtml(html, { limit: 5 });

    assert.equal(urls.length, 5);
    assert.equal(
      urls[0],
      'https://www.hidro.ro/warning/atentionare-hidrologica-nr-111-din-26-11-2026/'
    );
    assert.equal(new Set(urls).size, urls.length);
  });

  it('parses warning detail nr. 111 as galben (ignoring legend COD ROSU footer)', () => {
    const html = fs.readFileSync(
      path.join(FIXTURES_DIR, 'hidro-warning-latest-2026-12-13.html'),
      'utf8'
    );
    const warning = parseInhgaWarningDetailHtml(html, {
      sourceUrl: 'https://www.hidro.ro/warning/atentionare-hidrologica-nr-111-din-26-11-2026/',
    });

    assert.equal(warning.externalId, 'atentionare-hidrologica-nr-111-din-26-11-2026');
    assert.equal(warning.warningNumber, '111');
    assert.equal(warning.severity, 'galben');
    assert.match(warning.title, /111/);
    assert.ok(warning.affectedBasins.some((b) => /Timi[sșş]/i.test(b)));
    assert.equal(warning.affectsOltCibin, false);
    assert.equal(warning.startsAt, '2026-11-26T12:00:00.000Z');
    assert.equal(warning.endsAt, '2026-11-27T08:00:00.000Z');
    assert.ok(Date.parse(warning.endsAt) >= Date.parse(warning.startsAt));
  });

  it('parses daily bulletin list and narrative characterization fixture', () => {
    const listHtml = fs.readFileSync(
      path.join(FIXTURES_DIR, 'hidro-buletin-zilnic-list-2026-12-13.html'),
      'utf8'
    );
    const links = parseInhgaBulletinListHtml(listHtml, { limit: 4 });
    assert.equal(links.length, 4);
    assert.ok(links.some((u) => u.includes('caracterizarea-starii-raurilor')));

    const detailHtml = fs.readFileSync(
      path.join(FIXTURES_DIR, 'hidro-caracterizarea-raurilor-2026-12-11-12.html'),
      'utf8'
    );
    const bulletin = parseInhgaBulletinDetailHtml(detailHtml, {
      sourceUrl:
        'https://www.hidro.ro/bulletin/caracterizarea-starii-raurilor-in-intervalul-11-12-2026-ora-07-00-12-12-2026-ora-07-00/',
    });

    assert.match(bulletin.title, /Caracterizarea stării râurilor/i);
    assert.equal(bulletin.mentionsOltCibin, false);
    assert.ok(bulletin.summary.length > 40);
  });

  it('builds browser-compatible HTTP headers for hidro.ro requests', () => {
    const headers = buildInhgaRequestHeaders();
    assert.ok(headers['user-agent'] && headers['user-agent'].includes('Mozilla/5.0'));
    assert.match(headers.accept, /text\/html/);
    assert.match(headers['accept-language'], /ro-RO/i);
    assert.equal(headers.referer, 'https://www.hidro.ro/');
  });
});

describe('ABA Olt archival PDF parser (C-003 real fixture)', () => {
  it('parses all 9 stations from Raport Masuratori Hidro Web08042022.pdf including negative H', () => {
    const pdfBuf = fs.readFileSync(
      path.join(FIELD_DIR, 'Raport Masuratori Hidro Web08042022.pdf')
    );
    const parsed = parseAbaOltPdfBuffer(pdfBuf);

    assert.equal(parsed.reportDate, '2022-04-08');
    assert.equal(parsed.rows.length, 9);

    const talmaciu = parsed.rows.find((r) => r.externalCode === '42383');
    assert.ok(talmaciu, 'expected 42383 TALMACIU');
    assert.equal(talmaciu.name, 'TALMACIU');
    assert.equal(talmaciu.riverName, 'CIBIN');
    assert.equal(talmaciu.caCm, 150);
    assert.equal(talmaciu.ciCm, 250);
    assert.equal(talmaciu.cpCm, 300);
    assert.equal(talmaciu.levelCm, 23);
    assert.equal(talmaciu.trendSymbol, '=');
    assert.equal(talmaciu.precipitationMm, 0.8);
    assert.equal(talmaciu.measuredAt, '2022-04-08T03:00:00.000Z');

    const cornet = parsed.rows.find((r) => r.externalCode === '42318');
    assert.ok(cornet, 'expected 42318 CORNET');
    assert.equal(cornet.name, 'CORNET');
    assert.equal(cornet.riverName, 'OLT');
    assert.equal(cornet.caCm, 200);
    assert.equal(cornet.ciCm, 350);
    assert.equal(cornet.cpCm, 530);
    assert.equal(cornet.levelCm, -66);
    assert.equal(cornet.trendSymbol, '-');
    assert.equal(cornet.precipitationMm, 1.7);
  });

  it('parses ABA Olt tabular text rows cleanly', () => {
    const text = [
      'Data 2022-04-08',
      '42383 | TALMACIU | CIBIN | 04-08 06:00 | 150 | 250 | 300 | 23 | = | 0.8',
      '42318 | CORNET | OLT | 04-08 06:00 | 200 | 350 | 530 | -66 | - | 1.7',
    ].join('\n');

    const parsed = parseAbaOltTextTable(text);
    assert.equal(parsed.reportDate, '2022-04-08');
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[1].levelCm, -66);
  });
});
