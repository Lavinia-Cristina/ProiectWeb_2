import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { bucharestLocalToIsoUtc } from './time.js';

function parseOptionalInt(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || trimmed === '-') {
    return null;
  }
  const value = Number.parseInt(trimmed, 10);
  return Number.isInteger(value) ? value : null;
}

function parseOptionalFloat(raw) {
  const trimmed = String(raw ?? '').trim().replace(',', '.');
  if (!trimmed || trimmed === '-') {
    return null;
  }
  const value = Number.parseFloat(trimmed);
  return Number.isFinite(value) ? value : null;
}

function parseTrendSymbol(raw) {
  const trimmed = String(raw ?? '').trim();
  if (trimmed === '+' || trimmed === '=' || trimmed === '-') {
    return trimmed;
  }
  return null;
}

function parseAbaMeasurementTimestamp(rawDate, reportDate) {
  const year = reportDate ? Number(reportDate.slice(0, 4)) : new Date().getUTCFullYear();
  const match = String(rawDate ?? '')
    .trim()
    .match(/^(?:(\d{4})-)?(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})$/);
  if (!match) {
    return null;
  }
  const effectiveYear = match[1] ? Number(match[1]) : year;
  return bucharestLocalToIsoUtc(
    effectiveYear,
    Number(match[2]),
    Number(match[3]),
    Number(match[4]),
    Number(match[5])
  );
}

function parseStationCells(cells, reportDate) {
  if (cells.length < 8) {
    return null;
  }
  const externalCode = String(cells[0] ?? '').trim();
  if (!/^\d{5}$/.test(externalCode)) {
    return null;
  }

  return {
    externalCode,
    name: String(cells[1] ?? '').trim(),
    riverName: String(cells[2] ?? '').trim(),
    measuredAt: parseAbaMeasurementTimestamp(cells[3], reportDate),
    caCm: parseOptionalInt(cells[4]),
    ciCm: parseOptionalInt(cells[5]),
    cpCm: parseOptionalInt(cells[6]),
    levelCm: parseOptionalInt(cells[7]),
    trendSymbol: parseTrendSymbol(cells[8]),
    precipitationMm: parseOptionalFloat(cells[9]),
  };
}

function unescapePdfString(raw) {
  return raw.replace(/\\([()\\])/g, '$1');
}

export function parseAbaOltTextTable(text) {
  const input = String(text || '');
  const dateMatch = input.match(/\bData\s+(\d{4}-\d{2}-\d{2})\b/i);
  const reportDate = dateMatch ? dateMatch[1] : null;

  const rows = [];
  for (const line of input.split(/\r?\n/)) {
    if (!line.includes('|')) {
      continue;
    }
    const cells = line.split('|').map((c) => c.trim());
    const parsed = parseStationCells(cells, reportDate);
    if (parsed) {
      rows.push(parsed);
    }
  }

  return { reportDate, rows };
}

export function parseAbaOltPdfBuffer(pdfBuffer) {
  const buf = Buffer.isBuffer(pdfBuffer) ? pdfBuffer : Buffer.from(pdfBuffer);
  const latin = buf.toString('latin1');
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;

  const tokens = [];
  let streamMatch;
  while ((streamMatch = streamRegex.exec(latin)) !== null) {
    let content = streamMatch[1];
    try {
      content = zlib.inflateSync(Buffer.from(streamMatch[1], 'latin1')).toString('latin1');
    } catch {
      // Stream may already be uncompressed or non-Flate (e.g. embedded image/font)
    }

    if (!content.includes('Td') || !content.includes('Tj')) {
      continue;
    }

    const tokenRegex = /([\d.-]+)\s+([\d.-]+)\s+Td\s*\(((?:\\.|[^\\)])*)\)\s*Tj/g;
    let tok;
    while ((tok = tokenRegex.exec(content)) !== null) {
      tokens.push({
        x: Number(tok[1]),
        y: Number(tok[2]),
        text: unescapePdfString(tok[3]).trim(),
      });
    }
  }

  let reportDate = null;
  for (const tok of tokens) {
    const match = tok.text.match(/\bData\s+(\d{4}-\d{2}-\d{2})\b/i);
    if (match) {
      reportDate = match[1];
      break;
    }
  }

  // Group text cells into horizontal table rows by Y coordinate (tolerance 2pt)
  const groupedRows = [];
  for (const tok of tokens) {
    let group = groupedRows.find((g) => Math.abs(g.y - tok.y) <= 2.0);
    if (!group) {
      group = { y: tok.y, items: [] };
      groupedRows.push(group);
    }
    group.items.push(tok);
  }

  // Order rows top-to-bottom (descending PDF Y coordinate)
  groupedRows.sort((a, b) => b.y - a.y);

  const rows = [];
  for (const group of groupedRows) {
    group.items.sort((a, b) => a.x - b.x);
    const cells = group.items.map((item) => item.text);
    const parsed = parseStationCells(cells, reportDate);
    if (parsed) {
      rows.push(parsed);
    }
  }

  return { reportDate, rows };
}

export async function ingestAbaOltArchive(pool, { filePath }) {
  const buf = fs.readFileSync(filePath);
  const fixtureSha256 = crypto.createHash('sha256').update(buf).digest('hex');

  const { rows: runRows } = await pool.query(
    `INSERT INTO ingestion_runs (source_code, status, fixture_sha256)
     VALUES ('aba_olt_archive', 'running', $1)
     RETURNING id`,
    [fixtureSha256]
  );
  const runId = runRows[0].id;

  let recordsFetched = 0;
  let recordsUpserted = 0;

  try {
    const parsed = filePath.toLowerCase().endsWith('.pdf')
      ? parseAbaOltPdfBuffer(buf)
      : parseAbaOltTextTable(buf.toString('utf8'));
    recordsFetched = parsed.rows.length;

    const codes = parsed.rows.map((r) => r.externalCode);
    const { rows: stations } = await pool.query(
      'SELECT id, external_code FROM stations WHERE external_code = ANY($1::text[])',
      [codes]
    );
    const stationIdByCode = new Map(stations.map((s) => [s.external_code, s.id]));

    for (const row of parsed.rows) {
      const stationId = stationIdByCode.get(row.externalCode);
      if (!stationId || !row.measuredAt || row.levelCm === null) {
        continue;
      }

      await pool.query(
        `INSERT INTO measurements (
           station_id, measured_at, source_code, level_cm, discharge_m3s,
           trend_symbol, precipitation_mm, is_forecast, ingestion_run_id
         )
         VALUES ($1, $2, 'aba_olt_archive', $3, NULL, $4, $5, FALSE, $6)
         ON CONFLICT (station_id, measured_at, source_code)
         DO UPDATE SET
           level_cm = EXCLUDED.level_cm,
           trend_symbol = EXCLUDED.trend_symbol,
           precipitation_mm = EXCLUDED.precipitation_mm,
           ingestion_run_id = EXCLUDED.ingestion_run_id`,
        [stationId, row.measuredAt, row.levelCm, row.trendSymbol, row.precipitationMm, runId]
      );
      recordsUpserted += 1;
    }

    await pool.query(
      `UPDATE ingestion_runs
       SET finished_at = NOW(),
           status = 'ok',
           records_fetched = $1,
           records_upserted = $2
       WHERE id = $3`,
      [recordsFetched, recordsUpserted, runId]
    );

    return {
      sourceCode: 'aba_olt_archive',
      runId,
      status: 'ok',
      reportDate: parsed.reportDate,
      recordsFetched,
      recordsUpserted,
      fixtureSha256,
    };
  } catch (err) {
    await pool.query(
      `UPDATE ingestion_runs
       SET finished_at = NOW(),
           status = 'error',
           records_fetched = $1,
           records_upserted = $2,
           error_message = $3
       WHERE id = $4`,
      [recordsFetched, recordsUpserted, err.message, runId]
    );
    throw err;
  }
}
