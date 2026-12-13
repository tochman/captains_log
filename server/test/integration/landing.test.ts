import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildTestApp } from '../helpers/test-app';
import { registerLandingRoutes } from '../../src/http/landing';

const PUBLIC_URL = 'https://log.example.test';
const CHANGELOG = readFileSync(new URL('../../../CHANGELOG.md', import.meta.url), 'utf8');
const CSP =
  "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const SCREENSHOTS = ['record-ready.png', 'record-recording.png', 'review.png'];
const FONTS = ['antonio-400.woff2', 'antonio-700.woff2'];

const landing = () => buildTestApp((app) => registerLandingRoutes(app, { publicUrl: PUBLIC_URL }));
const page = async () => {
  const built = await landing();
  const res = await built.app.inject({ url: '/' });
  return { ...built, res, html: res.body };
};

describe('the landing page (FR-W01, FR-W03, FR-W15)', () => {
  it('answers anyone at the root with HTML, no cookie and no session', async () => {
    const { app, db, res } = await page();
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.headers['content-security-policy']).toBe(CSP);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.body.length).toBeGreaterThan(1000);

    // The test app creates one owner session; opening the page adds none and reads no cookie.
    const count = () => (db.prepare('SELECT count(*) AS n FROM sessions').get() as { n: number }).n;
    const before = count();
    await app.inject({ url: '/' });
    expect(count()).toBe(before);
  });

  it('works without a session even when the owner cookie is absent or forged', async () => {
    const { app } = await landing();
    for (const cookie of [undefined, 'cl_session=forged']) {
      const res = await app.inject({ url: '/', headers: cookie ? { cookie } : {} });
      expect(res.statusCode).toBe(200);
    }
  });

  it('keeps the document self-contained and script-free (FR-W03, FR-W04, FR-W13)', async () => {
    const { html } = await page();
    expect(html).not.toMatch(/<script\b/i);
    expect(html).not.toMatch(/<form\b/i);
    expect(html).not.toMatch(/<input\b/i);
    expect(html).not.toMatch(/<iframe\b/i);
    expect(html).not.toMatch(/\bmailto:/i);
    expect(html).not.toMatch(/\btarget=/i);
    expect(html).not.toMatch(/@import/i);
    expect(html).not.toMatch(/<link\b[^>]*rel="stylesheet"/i);
    expect(html).not.toMatch(/https?:\/\/[^"'\s]+\.(?:js|css)\b/i);
    for (const src of [...html.matchAll(/\bsrc="([^"]+)"/g)].map((m) => m[1])) {
      expect(src, 'every subresource is same-origin').toMatch(/^\//);
    }
    for (const url of [...html.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1])) {
      expect(url, 'every font is same-origin').toMatch(/^\//);
    }
    expect(html).not.toMatch(/google-analytics|googletagmanager|plausible|matomo/i);
  });

  it('has one heading, one main landmark, a skip link first and ordered headings (FR-W13)', async () => {
    const { html } = await page();
    expect(html).toMatch(/<html lang="en">/);
    expect(html.match(/<h1[\s>]/g) ?? []).toHaveLength(1);
    expect(html.match(/<main[\s>]/g) ?? []).toHaveLength(1);
    expect(html).toMatch(/<main id="main">/);
    expect(html).toMatch(/<body>\s*<a class="skip" href="#main">/);
    const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
    expect(levels[0]).toBe(1);
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    for (let i = 1; i < levels.length; i += 1) expect(levels[i]! - levels[i - 1]!, 'heading order').toBeLessThanOrEqual(1);
  });

  it('declares a title, a description, a canonical address and honest preview tags (FR-W17, FR-W18)', async () => {
    const { html } = await page();
    expect(html).toMatch(/<title>Captain's Log — [^<]+<\/title>/);
    expect(html).toMatch(/<meta name="description" content="[^"]*open-source[^"]*Google Docs[^"]*"/i);
    expect(html).toMatch(new RegExp(`<link rel="canonical" href="${PUBLIC_URL}/">`));
    for (const property of ['og:title', 'og:description', 'og:url', 'og:image', 'og:image:alt']) {
      expect(html, property).toMatch(new RegExp(`<meta property="${property}" content="[^"]+"`));
    }
    expect(html).toMatch(new RegExp(`<meta property="og:url" content="${PUBLIC_URL}/">`));
    expect(html).toMatch(new RegExp(`<meta property="og:image" content="${PUBLIC_URL}/screenshots/`));
    expect(html).not.toMatch(/<meta name="robots"/i);
    expect(html).not.toMatch(/noindex/i);
  });

  it('names the newest release in the repository and cannot drift (FR-W07, SC-005)', async () => {
    const { html } = await page();
    const newest = CHANGELOG.match(/^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})$/m);
    expect(newest, 'CHANGELOG.md has a released version').not.toBeNull();
    const [, version, date] = newest!;
    expect(html, 'data-release').toContain(`data-release="${version}"`);
    expect(html, 'data-release-date').toContain(`data-release-date="${date}"`);
    expect(html).toContain(`v${version}`);
    const human = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    expect(html).toContain(human);
    expect(html).toMatch(/Done and merged, not yet in a tagged release/);
    expect(html).toMatch(/Planned, not built yet/);
  });

  it('invents no social proof and no unverified retention claim (FR-W08, FR-W10)', async () => {
    const { html } = await page();
    expect(html).not.toMatch(/testimonial|five stars|award-winning|\b\d[\d,.]* (?:users|downloads|stars)\b/i);
    expect(html).toMatch(/makes no promise/i);
    expect(html).toContain('https://github.com/tochman/captains_log/blob/main/server/src/http/routes/privacy.ts');
  });

  it('says where a journal goes and who may use this instance (FR-W09, FR-W10)', async () => {
    const { html } = await page();
    for (const phrase of [
      /your own Google Docs journal/i,
      /sign-in is required/i,
      /owner-only/i,
      /the owner's own instance/i,
      /credentials stay on the server/i,
      /only the text leaves it/i,
      /uploads the recording/i,
      /no sign-up/i,
    ]) {
      expect(html, String(phrase)).toMatch(phrase);
    }
  });

  it('links to the public project and the open work, in the same tab (FR-W11)', async () => {
    const { html } = await page();
    for (const href of [
      'https://github.com/tochman/captains_log"',
      'https://github.com/tochman/captains_log/blob/main/CONTRIBUTING.md',
      'https://github.com/tochman/captains_log/blob/main/CODE_OF_CONDUCT.md',
      'https://github.com/tochman/captains_log/blob/main/SECURITY.md',
      'https://github.com/tochman/captains_log/blob/main/LICENSE',
      'https://github.com/tochman/captains_log/tree/main/specs',
      'https://github.com/tochman/captains_log#contributing-and-the-work-that-is-still-open',
    ]) {
      expect(html, href).toContain(href);
    }
    expect(html).not.toMatch(/\.apk\b/i);
    expect(html).not.toMatch(/play\.google\.com|apps\.apple\.com/i);
    expect(html).not.toMatch(/create an account|try it now/i);
  });

  it('describes every screenshot, with declared dimensions and lazy loading (FR-W14)', async () => {
    const { html } = await page();
    const images = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(images).toHaveLength(3);
    for (const img of images) {
      expect(img, img).toMatch(/\balt="[^"]+"/);
      expect(img, img).toMatch(/\bwidth="540"/);
      expect(img, img).toMatch(/\bheight="1170"/);
      expect(img, img).toMatch(/\bloading="lazy"/);
      expect(img, img).toMatch(/\bsrc="\/screenshots\//);
    }
    expect(html).toMatch(/text in these screenshots is invented/i);
  });

  it('stays inside the size budget (FR-W16, SC-006)', async () => {
    const { app, res } = await page();
    const sizes: number[] = [res.rawPayload.length];
    for (const file of SCREENSHOTS) sizes.push((await app.inject({ url: `/screenshots/${file}` })).rawPayload.length);
    for (const file of FONTS) sizes.push((await app.inject({ url: `/fonts/${file}` })).rawPayload.length);
    const total = sizes.reduce((a, b) => a + b, 0);
    expect(res.rawPayload.length, 'HTML and styles').toBeLessThanOrEqual(60 * 1024);
    expect(total, 'page with images and fonts').toBeLessThanOrEqual(600 * 1024);
  });
});

describe('the landing page assets (FR-W03, FR-W15)', () => {
  it.each(SCREENSHOTS)('serves %s as a same-origin image', async (file) => {
    const { app } = await landing();
    const res = await app.inject({ url: `/screenshots/${file}` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.rawPayload.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  });

  it.each(FONTS)('serves %s as a same-origin font', async (file) => {
    const { app } = await landing();
    const res = await app.inject({ url: `/fonts/${file}` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('font/woff2');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.rawPayload.subarray(0, 4).toString('ascii')).toBe('wOF2');
  });

  it('answers 404 for anything outside the allow-list, including traversal spellings', async () => {
    const { app } = await landing();
    const names = [
      '/screenshots/secret.txt',
      '/screenshots/record-ready.PNG',
      '/screenshots/%2e%2e%2fpackage.json',
      '/screenshots/..%2F..%2Fpackage.json',
      '/fonts/antonio-800.woff2',
      '/fonts/%2e%2e%2fpackage.json',
      '/fonts/..%2F..%2Fpackage.json',
    ];
    for (const url of names) {
      const res = await app.inject({ url });
      expect(res.statusCode, url).toBe(404);
      expect(res.body, url).not.toMatch(/@captains-log\/server|<html|<svg|PRIVATE KEY/);
    }
  });

  it('keeps the API guard and the App Links route unchanged', async () => {
    const { app } = await landing();
    expect((await app.inject({ url: '/api/items' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/.well-known/assetlinks.json' })).statusCode).toBe(404);
  });
});
