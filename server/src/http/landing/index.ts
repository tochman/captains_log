import { readFile } from 'node:fs/promises';
import type { FastifyInstance, FastifyReply } from 'fastify';

/**
 * The public landing page (spec 010). One static document, its styles inline, and two small
 * allow-lists of assets. It touches no database, session, vault, journal or entry, and every
 * file is fixed here rather than derived from the request: an unknown name is a plain 404.
 */
const PAGE = await readFile(new URL('./page.html', import.meta.url), 'utf8');

type Asset = { path: URL; type: string };

const SCREENSHOT_DIR = new URL('../../../../docs/screenshots/', import.meta.url);
const FONT_DIR = new URL('./fonts/', import.meta.url);

const SCREENSHOTS: Record<string, Asset> = {
  'record-ready.png': { path: new URL('record-ready.png', SCREENSHOT_DIR), type: 'image/png' },
  'record-recording.png': { path: new URL('record-recording.png', SCREENSHOT_DIR), type: 'image/png' },
  'review.png': { path: new URL('review.png', SCREENSHOT_DIR), type: 'image/png' },
};

const FONTS: Record<string, Asset> = {
  'antonio-400.woff2': { path: new URL('antonio-400.woff2', FONT_DIR), type: 'font/woff2' },
  'antonio-700.woff2': { path: new URL('antonio-700.woff2', FONT_DIR), type: 'font/woff2' },
};

const SECURITY_HEADERS = {
  'content-security-policy':
    "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-cache',
};

const ASSET_HEADERS = {
  'x-content-type-options': 'nosniff',
  'cache-control': 'public, max-age=86400',
};

const notFound = (reply: FastifyReply) => reply.code(404).type('text/plain; charset=utf-8').send('Not found');

async function sendAsset(reply: FastifyReply, asset: Asset) {
  try {
    const body = await readFile(asset.path);
    return reply.headers(ASSET_HEADERS).type(asset.type).send(body);
  } catch {
    // A missing file in a deployment must not take the page or the server down (spec edge case).
    return notFound(reply);
  }
}

export function registerLandingRoutes(app: FastifyInstance, opts: { publicUrl: string }) {
  const publicUrl = opts.publicUrl.replace(/\/+$/, '');
  const html = PAGE.replaceAll('__PUBLIC_URL__', publicUrl);

  app.get('/', { logLevel: 'warn' }, async (_req, reply) => reply.headers(SECURITY_HEADERS).type('text/html; charset=utf-8').send(html));

  app.get<{ Params: { file: string } }>('/screenshots/:file', { logLevel: 'warn' }, async (req, reply) => {
    const asset = SCREENSHOTS[req.params.file];
    return asset ? sendAsset(reply, asset) : notFound(reply);
  });

  app.get<{ Params: { file: string } }>('/fonts/:file', { logLevel: 'warn' }, async (req, reply) => {
    const asset = FONTS[req.params.file];
    return asset ? sendAsset(reply, asset) : notFound(reply);
  });
}
