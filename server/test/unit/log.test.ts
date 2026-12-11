import { describe, it, expect } from 'vitest';
import { createLogger } from '../../src/log';

const MARKER = 'SYNTHETIC-JOURNAL-MARKER-7f3a';

function capture() {
  const lines: string[] = [];
  const logger = createLogger({ write: (s: string) => lines.push(s) });
  return { logger, out: () => lines.join('\n') };
}

describe('logger', () => {
  it('never writes bodies, headers or error messages', () => {
    const { logger, out } = capture();
    logger.info({ body: { text: MARKER }, headers: { authorization: MARKER }, transcript: MARKER }, 'request');
    logger.error({ err: new Error(`provider said ${MARKER}`) }, 'failed');
    logger.warn({ req: { method: 'PUT', url: '/api/items/1', headers: { cookie: MARKER }, body: MARKER } }, 'x');
    expect(out()).not.toContain(MARKER);
  });

  it('keeps allow-listed operational fields', () => {
    const { logger, out } = capture();
    logger.info({ operationId: 'op-1', stage: 'SAVED', durationMs: 12, err: Object.assign(new Error('boom'), { code: 'E1' }) }, 'stage');
    const line = JSON.parse(out().split('\n')[0]!);
    expect(line).toMatchObject({ operationId: 'op-1', stage: 'SAVED', durationMs: 12, msg: 'stage' });
    expect(line.err).toEqual({ type: 'Error', code: 'E1' });
  });
});
