import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 3105;
const BASE_URL = `http://127.0.0.1:${PORT}`;

let serverProc;
let browser;

async function waitForHealth(url, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // Wait and retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server did not become healthy in time.');
}

before(async () => {
  assert.ok(fs.existsSync(CHROME_PATH), `Chrome not found at ${CHROME_PATH}`);
  serverProc = spawn('node', ['dist-server/server.mjs'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(PORT),
      APP_URL: BASE_URL,
    },
    stdio: 'pipe',
  });
  await waitForHealth(BASE_URL);
  browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });
});

after(async () => {
  if (browser) await browser.close();
  if (serverProc) {
    serverProc.kill('SIGTERM');
    await new Promise((r) => serverProc.on('exit', r));
  }
});

test('Landing page, keyboard navigation, mobile responsiveness, and Axe accessibility audit', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('h1');
  const heading = await page.textContent('h1');
  assert.match(heading || '', /Your city\. Your route\. Your freedom\./);

  // Keyboard navigation check: Tab reaches interactive links/buttons
  await page.keyboard.press('Tab');
  const activeTag = await page.evaluate(() => document.activeElement?.tagName);
  assert.ok(['A', 'BUTTON'].includes(activeTag || ''), `Expected focusable element on Tab, got ${activeTag}`);

  // Run Axe WCAG 2.0/2.1 A+AA scan on Landing Page
  const axeLanding = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const criticalOrSerious = axeLanding.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  assert.equal(
    criticalOrSerious.length,
    0,
    `Critical/serious Axe violations on /: ${JSON.stringify(criticalOrSerious.map((v) => ({ id: v.id, nodes: v.nodes.length })), null, 2)}`
  );

  // Mobile viewport responsiveness check (no horizontal overflow)
  await page.setViewportSize({ width: 375, height: 812 });
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2
  );
  assert.equal(hasOverflow, false, 'Landing page should not horizontally overflow on 375px mobile');
  assert.equal(consoleErrors.length, 0, `Unexpected page errors: ${consoleErrors.join('; ')}`);

  await context.close();
});

test('Auth validation, protected admin route isolation, and Demo routes UI + Axe check', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  // 1. Auth page form validation & screen-reader alert
  await page.goto(`${BASE_URL}/auth`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#auth-email');
  await page.fill('#auth-email', 'test@example.com');
  await page.fill('#auth-password', '123');
  await page.evaluate(() => {
    const form = document.querySelector('form');
    if (form) form.noValidate = true;
  });
  await page.click('button[type="submit"]');
  await page.waitForSelector('[role="alert"]');
  const alertText = await page.textContent('[role="alert"]');
  assert.match(alertText || '', /at least 6 characters/i);

  // 2. Enter Demo Mode as Citizen User and verify /admin is restricted
  await page.click('text=Citizen User (Demo)');
  await page.waitForURL('**/dashboard');
  await page.goto(`${BASE_URL}/admin`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('h1');
  const bodyText = await page.textContent('body');
  assert.match(bodyText || '', /Administrator or Moderator Access Required/i);

  // 3. Protected API authorization check from browser context
  const uploadStatus = await page.evaluate(async () => {
    const res = await fetch('/api/uploads/image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: 'data:image/jpeg;base64,AAAA' }),
    });
    return res.status;
  });
  assert.equal(uploadStatus, 401);

  const imgReadStatus = await page.evaluate(async () => {
    const res = await fetch('/api/uploads/rastiq_123_abc.jpg');
    return res.status;
  });
  assert.equal(imgReadStatus, 401);

  // 4. Route comparison UI, Leaflet OSM map render, & Axe scan
  await page.goto(`${BASE_URL}/routes`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('h1');
  await page.waitForSelector('text=Recommended');
  await page.waitForSelector('[data-testid="rastiq-leaflet-map"]');
  const routeText = await page.textContent('body');
  assert.match(routeText || '', /Recommended/i);

  // 5. Community Issue Reporter displays community reporting UI without Gemini AI prompts
  await page.goto(`${BASE_URL}/scanner`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Community reporting ready');
  await page.waitForSelector('[data-testid="rastiq-leaflet-map"]');
  const scannerText = await page.textContent('body');
  assert.equal(/Analyse with Gemini AI/i.test(scannerText || ''), false);

  // 6. Simulate static Firebase Hosting SPA rewrite (/api/health -> text/html) and verify frontend-only preview notice
  await page.route('**/api/health', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><html><body>SPA rewrite</body></html>',
    })
  );
  await page.goto(`${BASE_URL}/scanner`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Frontend-only preview mode');

  // 7. Accessibility Map page & mobile responsive check
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${BASE_URL}/map`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="rastiq-leaflet-map"]');
  const mapOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2
  );
  assert.equal(mapOverflow, false, 'Accessibility Map should not horizontally overflow on 375px mobile');

  const axeRoutes = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  const routeViolations = axeRoutes.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  assert.equal(
    routeViolations.length,
    0,
    `Critical/serious Axe violations on /routes: ${JSON.stringify(routeViolations.map((v) => ({ id: v.id, nodes: v.nodes.length })), null, 2)}`
  );

  await context.close();
});
