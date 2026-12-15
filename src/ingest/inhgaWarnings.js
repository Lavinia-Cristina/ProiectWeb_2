import crypto from 'node:crypto';
import { bucharestLocalToIsoUtc } from './time.js';

export const INHGA_WARNINGS_LIST_URL = 'https://www.hidro.ro/avertizari-2/';
export const INHGA_BULLETINS_LIST_URL = 'https://www.hidro.ro/bulletin_type/buletin-hidrologic-zilnic/';

const OLT_CIBIN_PATTERN = /\b(olt|cibin|h[aâ]rtibaciu|sibiu|t[aă]lmaciu)\b/i;

export function buildInhgaRequestHeaders() {
  return {
    'user-agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'accept-language': 'ro-RO,ro;q=0.9,en;q=0.5',
    referer: 'https://www.hidro.ro/',
    'cache-control': 'no-cache',
  };
}

function formatInhgaHttpError(status, context) {
  if (status === 403) {
    return `HTTP 403 ${context} (blocat de WAF / IP de cloud pe hidro.ro; Open-Meteo rămâne activ)`;
  }
  return `HTTP ${status} ${context}`;
}

function decodeHtmlEntities(input) {
  if (!input) {
    return '';
  }
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function extractMainText(html) {
  const fragment =
    html.match(/<article[\s\S]*?<\/article>/i)?.[0] ||
    html.match(/<main[\s\S]*?<\/main>/i)?.[0] ||
    html;

  const cleaned = fragment
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  return decodeHtmlEntities(cleaned)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function extractHeadingTitle(html) {
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
  if (h1) {
    return decodeHtmlEntities(h1.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  }
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
  return decodeHtmlEntities(titleTag)
    .replace(/\s*[–—-]\s*I\.\s*N\.\s*H\.\s*G\.\s*A\.?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractUniqueHidroLinks(html, section, limit) {
  const regex = new RegExp(
    `(?:https?:\\/\\/(?:www\\.)?hidro\\.ro)?\\/${section}\\/([a-z0-9-]+)\\/?`,
    'gi'
  );
  const seen = new Set();
  const urls = [];

  let match;
  while ((match = regex.exec(html)) !== null) {
    const slug = match[1].toLowerCase();
    const normalized = `https://www.hidro.ro/${section}/${slug}/`;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      urls.push(normalized);
      if (Number.isInteger(limit) && limit > 0 && urls.length >= limit) {
        break;
      }
    }
  }
  return urls;
}

export function parseInhgaWarningListHtml(html, { limit = 5 } = {}) {
  return extractUniqueHidroLinks(String(html || ''), 'warning', limit);
}

export function parseInhgaBulletinListHtml(html, { limit = 4 } = {}) {
  return extractUniqueHidroLinks(String(html || ''), 'bulletin', limit);
}

function stripLegendFooter(text) {
  const cutMarkers = [
    /Direc[tțţ]ie\s+emitent[aă]/i,
    /COD\s+GALBEN\s*:\s*Risc\s+de\s+viituri/i,
    /Semnifica[tțţ]ia\s+codurilor/i,
  ];
  let endIndex = text.length;
  for (const marker of cutMarkers) {
    const match = marker.exec(text);
    if (match && match.index < endIndex) {
      endIndex = match.index;
    }
  }
  return text.slice(0, endIndex).trim();
}

function extractAffectedBasins(body) {
  const sectionMatch = body.match(
    /BAZINELE\s+HIDROGRAFICE\s+VIZATE\s*:?\s*([\s\S]*?)(?:\n(?:MOMENTUL|FENOMENELE|Data:)|$)/i
  );
  if (!sectionMatch) {
    return [];
  }
  return sectionMatch[1]
    .replace(/\n/g, ' ')
    .split(/[,;]|\b[sșş]i\b/i)
    .map((item) => item.replace(/[.:\s]+$/g, '').replace(/^[.\s]+/g, '').trim())
    .filter((item) => item.length > 1);
}

function extractValidityWindow(body, fallbackDateIso) {
  const fullRange = body.match(
    /(\d{2})\.(\d{2})\.(\d{4})\s+ora\s+(\d{1,2})[:.](\d{2})\s*[–—-]\s*(\d{2})\.(\d{2})\.(\d{4})\s+ora\s+(\d{1,2})[:.](\d{2})/i
  );
  if (fullRange) {
    const startsAt = bucharestLocalToIsoUtc(
      Number(fullRange[3]),
      Number(fullRange[2]),
      Number(fullRange[1]),
      Number(fullRange[4]),
      Number(fullRange[5])
    );
    const endsAt = bucharestLocalToIsoUtc(
      Number(fullRange[8]),
      Number(fullRange[7]),
      Number(fullRange[6]),
      Number(fullRange[9]),
      Number(fullRange[10])
    );
    return { startsAt, endsAt };
  }

  const sameDayRange = body.match(
    /(\d{2})\.(\d{2})\.(\d{4})\s+ora\s+(\d{1,2})[:.](\d{2})\s*[–—-]\s*ora\s+(\d{1,2})[:.](\d{2})/i
  );
  if (sameDayRange) {
    const year = Number(sameDayRange[3]);
    const month = Number(sameDayRange[2]);
    const day = Number(sameDayRange[1]);
    const startsAt = bucharestLocalToIsoUtc(
      year,
      month,
      day,
      Number(sameDayRange[4]),
      Number(sameDayRange[5])
    );
    const endsAt = bucharestLocalToIsoUtc(
      year,
      month,
      day,
      Number(sameDayRange[6]),
      Number(sameDayRange[7])
    );
    return { startsAt, endsAt };
  }

  const fallback = fallbackDateIso || new Date().toISOString();
  return { startsAt: fallback, endsAt: fallback };
}

export function parseInhgaWarningDetailHtml(html, { sourceUrl }) {
  const rawHtml = String(html || '');
  const parsedUrl = new URL(sourceUrl);
  const pathParts = parsedUrl.pathname.split('/').filter(Boolean);
  const externalId = pathParts[pathParts.length - 1] || 'inhga-warning';

  const title = extractHeadingTitle(rawHtml) || externalId;
  const fullText = extractMainText(rawHtml);
  const body = stripLegendFooter(fullText);

  const numberMatch =
    body.match(/Num[aă]rul\s+mesajului\s*:\s*(\d+)/i) ||
    title.match(/\bNR\.?\s*(\d+)\b/i) ||
    externalId.match(/-nr-(\d+)-/i);
  const warningNumber = numberMatch ? numberMatch[1] : null;

  let severity = 'galben';
  if (/\bCOD\s+RO[SȘŞ]U\b/i.test(body)) {
    severity = 'rosu';
  } else if (/\bCOD\s+PORTOCALIU\b/i.test(body)) {
    severity = 'portocaliu';
  } else if (/\bCOD\s+GALBEN\b/i.test(body)) {
    severity = 'galben';
  }

  const affectedBasins = extractAffectedBasins(body);

  // Check basins list + operative description (before boilerplate disclaimer) for Olt/Cibin relevance
  const operativeStart = body.search(/BAZINELE\s+HIDROGRAFICE\s+VIZATE/i);
  const operativeEnd = body.search(/Harta\s+cu\s+codurile/i);
  const operativeSlice =
    operativeStart >= 0
      ? body.slice(operativeStart, operativeEnd > operativeStart ? operativeEnd : body.length)
      : body;
  const affectsOltCibin =
    affectedBasins.some((basin) => OLT_CIBIN_PATTERN.test(basin)) ||
    OLT_CIBIN_PATTERN.test(operativeSlice);

  const publishedIso = fullText.match(/\b(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:[+-]\d{2}:\d{2}|Z))\b/)?.[1];
  const { startsAt, endsAt } = extractValidityWindow(body, publishedIso);

  const fenomeneMatch = body.match(
    /FENOMENELE\s+VIZATE\s*:?\s*([\s\S]*?)(?:\nBAZINELE\s+HIDROGRAFICE|$)/i
  );
  const summarySource = fenomeneMatch ? fenomeneMatch[1] : body;
  const summary = summarySource.replace(/\s+/g, ' ').trim().slice(0, 600) || title;

  return {
    externalId,
    warningNumber,
    severity,
    title,
    summary,
    affectedBasins,
    affectsOltCibin,
    startsAt,
    endsAt,
    sourceUrl,
  };
}

export function parseInhgaBulletinDetailHtml(html, { sourceUrl }) {
  const rawHtml = String(html || '');
  const title = extractHeadingTitle(rawHtml);
  const fullText = extractMainText(rawHtml);

  const lines = fullText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => line !== title)
    .filter((line) => !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(line));

  // Drop single-line author byline (e.g. "Stoenica Diana") when followed by prose
  const contentLines =
    lines.length > 1 && lines[0].length < 40 && !/[.:,]/.test(lines[0]) ? lines.slice(1) : lines;

  const summary = contentLines.join(' ').replace(/\s+/g, ' ').trim();
  const mentionsOltCibin = OLT_CIBIN_PATTERN.test(summary);

  return {
    title,
    summary,
    mentionsOltCibin,
    sourceUrl,
  };
}

export function warningAffectsOltCibin(warning) {
  const basins = Array.isArray(warning?.affected_basins)
    ? warning.affected_basins
    : Array.isArray(warning?.affectedBasins)
      ? warning.affectedBasins
      : [];
  if (basins.some((basin) => OLT_CIBIN_PATTERN.test(String(basin)))) {
    return true;
  }
  const text = `${warning?.title || ''} ${warning?.summary || ''}`;
  return OLT_CIBIN_PATTERN.test(text);
}

export async function ingestInhgaWarnings(
  pool,
  { fetchImpl = fetch, maxWarnings = 5, maxBulletins = 1, timeoutMs = 15000 } = {}
) {
  const { rows: runRows } = await pool.query(
    `INSERT INTO ingestion_runs (source_code, status)
     VALUES ('inhga_hidro', 'running')
     RETURNING id`
  );
  const runId = runRows[0].id;

  let recordsFetched = 0;
  let recordsUpserted = 0;
  let bulletinsChecked = 0;
  const errors = [];
  let fixtureSha256 = null;

  try {
    const requestHeaders = buildInhgaRequestHeaders();
    const listRes = await fetchImpl(INHGA_WARNINGS_LIST_URL, {
      headers: requestHeaders,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!listRes.ok) {
      throw new Error(formatInhgaHttpError(listRes.status, 'fetching INHGA warnings list'));
    }
    const listHtml = await listRes.text();
    fixtureSha256 = crypto.createHash('sha256').update(listHtml).digest('hex');

    const warningUrls = parseInhgaWarningListHtml(listHtml, { limit: maxWarnings });

    for (const warningUrl of warningUrls) {
      try {
        const detailRes = await fetchImpl(warningUrl, {
          headers: requestHeaders,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!detailRes.ok) {
          throw new Error(formatInhgaHttpError(detailRes.status, `for ${warningUrl}`));
        }
        const detailHtml = await detailRes.text();
        const parsed = parseInhgaWarningDetailHtml(detailHtml, { sourceUrl: warningUrl });
        recordsFetched += 1;

        await pool.query(
          `INSERT INTO official_warnings (
             external_id, source_code, warning_number, severity, title, summary,
             affected_basins, starts_at, ends_at, source_url, ingestion_run_id
           )
           VALUES ($1, 'inhga_hidro', $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (external_id)
           DO UPDATE SET
             warning_number = EXCLUDED.warning_number,
             severity = EXCLUDED.severity,
             title = EXCLUDED.title,
             summary = EXCLUDED.summary,
             affected_basins = EXCLUDED.affected_basins,
             starts_at = EXCLUDED.starts_at,
             ends_at = EXCLUDED.ends_at,
             source_url = EXCLUDED.source_url,
             ingestion_run_id = EXCLUDED.ingestion_run_id`,
          [
            parsed.externalId,
            parsed.warningNumber,
            parsed.severity,
            parsed.title,
            parsed.summary,
            parsed.affectedBasins,
            parsed.startsAt,
            parsed.endsAt,
            parsed.sourceUrl,
            runId,
          ]
        );
        recordsUpserted += 1;
      } catch (err) {
        errors.push(err.message);
      }
    }

    if (maxBulletins > 0) {
      try {
        const bulletinListRes = await fetchImpl(INHGA_BULLETINS_LIST_URL, {
          headers: requestHeaders,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (bulletinListRes.ok) {
          const bulletinListHtml = await bulletinListRes.text();
          const bulletinUrls = parseInhgaBulletinListHtml(bulletinListHtml, {
            limit: maxBulletins,
          });
          for (const bulletinUrl of bulletinUrls) {
            const bRes = await fetchImpl(bulletinUrl, {
              headers: requestHeaders,
              signal: AbortSignal.timeout(timeoutMs),
            });
            if (bRes.ok) {
              const bHtml = await bRes.text();
              parseInhgaBulletinDetailHtml(bHtml, { sourceUrl: bulletinUrl });
              bulletinsChecked += 1;
            }
          }
        }
      } catch {
        // Daily narrative bulletin check is supplementary; warning ingestion stays primary
      }
    }

    const status =
      errors.length === 0 ? 'ok' : recordsUpserted > 0 ? 'partial' : 'error';
    const errorMessage = errors.length > 0 ? errors.join('; ') : null;

    await pool.query(
      `UPDATE ingestion_runs
       SET finished_at = NOW(),
           status = $1,
           records_fetched = $2,
           records_upserted = $3,
           error_message = $4,
           fixture_sha256 = $5
       WHERE id = $6`,
      [status, recordsFetched, recordsUpserted, errorMessage, fixtureSha256, runId]
    );

    return {
      sourceCode: 'inhga_hidro',
      runId,
      status,
      recordsFetched,
      recordsUpserted,
      bulletinsChecked,
      errorMessage,
    };
  } catch (err) {
    await pool.query(
      `UPDATE ingestion_runs
       SET finished_at = NOW(),
           status = 'error',
           records_fetched = $1,
           records_upserted = $2,
           error_message = $3,
           fixture_sha256 = $4
       WHERE id = $5`,
      [recordsFetched, recordsUpserted, err.message, fixtureSha256, runId]
    );

    return {
      sourceCode: 'inhga_hidro',
      runId,
      status: 'error',
      recordsFetched,
      recordsUpserted,
      bulletinsChecked,
      errorMessage: err.message,
    };
  }
}
