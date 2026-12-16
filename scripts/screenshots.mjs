import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs', 'design', 'screens');

const DEFAULT_BASE_URL = 'https://coteleraurilor.onrender.com';
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };
const MOBILE_VIEWPORT = { width: 375, height: 812 };

const PUBLIC_SCREENS = [
  { id: 'DS-01', path: '/login', name: 'Autentificare' },
  { id: 'DS-02', path: '/', name: 'Situație Hidrologică & Hartă Stații' },
  { id: 'DS-03', path: '/statii/sibiu-cibin?days=30', name: 'Pagină Detaliu Stație' },
  { id: 'DS-04', path: '/localitati/mohu-selimbar', name: 'Pagină Localitate' },
  { id: 'DS-06', path: '/calitate-date', name: 'Calitatea Datelor' },
];

const AUTH_SCREENS = [
  { id: 'DS-05', path: '/alerte', name: 'Abonare Alerte', role: 'subscriber' },
  { id: 'DS-07', path: '/admin', name: 'Panou Admin', role: 'admin' },
];

function normalizeBaseUrl(raw) {
  const trimmed = String(raw || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid SCREENSHOT_BASE_URL protocol: ${parsed.protocol}`);
  }
  return trimmed;
}

async function wakeService(baseUrl) {
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      const res = await fetch(`${baseUrl}/health`, {
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        return;
      }
    } catch {
      // Retry while Render Free instance wakes up
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error(`Target service did not respond with 200 on ${baseUrl}/health`);
}

async function loginInContext(context, baseUrl, username, password) {
  const res = await context.request.post(`${baseUrl}/api/auth/login`, {
    data: { username, password },
  });
  if (!res.ok()) {
    throw new Error(`Login failed for ${username} (HTTP ${res.status()})`);
  }
}

async function setTheme(page, theme) {
  await page.emulateMedia({ colorScheme: theme });
  await page.evaluate((mode) => {
    window.localStorage.setItem('p36_theme', mode);
    document.documentElement.setAttribute('data-theme', mode);
    const btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.setAttribute('aria-pressed', mode === 'dark' ? 'true' : 'false');
      btn.textContent = mode === 'dark' ? 'Temă: Întunecat' : 'Temă: Luminos';
    }
  }, theme);
  await page.waitForTimeout(150);
}

async function verifyAndCaptureScreen(context, baseUrl, screen) {
  const page = await context.newPage();
  const issues = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      issues.push(`console.error: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    issues.push(`pageerror: ${err.message}`);
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().endsWith('/favicon.ico')) {
      issues.push(`HTTP ${res.status()} on ${res.url()}`);
    }
  });

  try {
    await page.setViewportSize(DESKTOP_VIEWPORT);
    const url = `${baseUrl}${screen.path}`;
    const response = await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    if (!response || response.status() !== 200) {
      throw new Error(`Expected HTTP 200 for ${url}, got ${response ? response.status() : 'null'}`);
    }

    // Track CSP violations inside page
    await page.evaluate(() => {
      window.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (ev) => {
        window.__cspViolations.push(`${ev.violatedDirective}: ${ev.blockedURI}`);
      });
    });

    for (const theme of ['light', 'dark']) {
      await setTheme(page, theme);
      const outPath = path.join(OUT_DIR, `${screen.id}.${theme}.png`);
      await page.screenshot({ path: outPath, fullPage: true });
    }

    // Mobile 375px horizontal overflow & CSP check (light + dark)
    await page.setViewportSize(MOBILE_VIEWPORT);
    for (const theme of ['light', 'dark']) {
      await setTheme(page, theme);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        cspViolations: window.__cspViolations || [],
      }));

      if (metrics.scrollWidth > metrics.innerWidth + 1) {
        issues.push(
          `mobile (${theme}) horizontal overflow: scrollWidth=${metrics.scrollWidth}px > innerWidth=${metrics.innerWidth}px`
        );
      }
      for (const v of metrics.cspViolations) {
        issues.push(`CSP violation (${theme}): ${v}`);
      }
    }

    if (issues.length > 0) {
      throw new Error(issues.join('; '));
    }

    console.log(
      `PASS ${screen.id} (${screen.path}) -> ${screen.id}.light.png, ${screen.id}.dark.png | mobile 375px OK`
    );
    return { id: screen.id, ok: true };
  } finally {
    await page.close();
  }
}

async function launchBrowser() {
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) {
    return chromium.launch({
      headless: true,
      executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    });
  }
  try {
    return await chromium.launch({ headless: true });
  } catch (primaryErr) {
    for (const channel of ['chrome', 'msedge']) {
      try {
        return await chromium.launch({ headless: true, channel });
      } catch {
        // Try next available Chromium channel
      }
    }
    const localBrowsers = [
      'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ];
    for (const executablePath of localBrowsers) {
      if (fs.existsSync(executablePath)) {
        try {
          return await chromium.launch({ headless: true, executablePath });
        } catch {
          // Try next local Chromium-based browser
        }
      }
    }
    throw primaryErr;
  }
}

async function main() {
  const baseUrl = normalizeBaseUrl(process.env.SCREENSHOT_BASE_URL);
  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log(`Target URL: ${baseUrl}`);
  await wakeService(baseUrl);

  const browser = await launchBrowser();
  const failures = [];
  const skipped = [];

  try {
    const publicContext = await browser.newContext({ viewport: DESKTOP_VIEWPORT });
    try {
      for (const screen of PUBLIC_SCREENS) {
        try {
          await verifyAndCaptureScreen(publicContext, baseUrl, screen);
        } catch (err) {
          console.error(`FAIL ${screen.id} (${screen.path}): ${err.message}`);
          failures.push(`${screen.id}: ${err.message}`);
        }
      }
    } finally {
      await publicContext.close();
    }

    const subUser = process.env.SCREENSHOT_SUBSCRIBER_USER || process.env.SCREENSHOT_ADMIN_USER;
    const subPass = process.env.SCREENSHOT_SUBSCRIBER_PASS || process.env.SCREENSHOT_ADMIN_PASS;
    const adminUser = process.env.SCREENSHOT_ADMIN_USER;
    const adminPass = process.env.SCREENSHOT_ADMIN_PASS;

    for (const screen of AUTH_SCREENS) {
      const creds =
        screen.role === 'admin'
          ? { user: adminUser, pass: adminPass }
          : { user: subUser, pass: subPass };

      if (!creds.user || !creds.pass) {
        console.log(
          `SKIP ${screen.id} (${screen.path}) — set SCREENSHOT_${screen.role === 'admin' ? 'ADMIN' : 'SUBSCRIBER'}_USER and _PASS to capture`
        );
        skipped.push(screen.id);
        continue;
      }

      const authContext = await browser.newContext({ viewport: DESKTOP_VIEWPORT });
      try {
        await loginInContext(authContext, baseUrl, creds.user, creds.pass);
        await verifyAndCaptureScreen(authContext, baseUrl, screen);
      } catch (err) {
        console.error(`FAIL ${screen.id} (${screen.path}): ${err.message}`);
        failures.push(`${screen.id}: ${err.message}`);
      } finally {
        await authContext.close();
      }
    }
  } finally {
    await browser.close();
  }

  console.log(
    `Summary: captured=${PUBLIC_SCREENS.length + AUTH_SCREENS.length - skipped.length - failures.length}, skipped=${skipped.length}, failed=${failures.length}`
  );

  if (failures.length > 0) {
    process.exitCode = 1;
  }
}

await main();
