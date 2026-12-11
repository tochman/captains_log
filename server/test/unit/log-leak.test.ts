import { describe, it, expect } from 'vitest';
import { findLeaks } from '../setup/log-leak';

describe('log-leak check (SC-005)', () => {
  it('finds fixture content and secrets in captured log lines', () => {
    expect(findLeaks(['{"msg":"Fictional entry"}', '{"authorization":"Bearer x"}', '{"t":"rt-seeded"}', '{"c":"cl_session=abc"}', '{"a":"HELLO there"}'])).toEqual([
      'fictional',
      'hello',
      'rt-seeded',
      'bearer ',
      'cl_session=',
    ]);
  });

  it('passes ordinary content-free lines', () => {
    expect(findLeaks(['{"level":30,"req":{"method":"POST","route":"/api/items/:id/approve"},"res":{"statusCode":202}}'])).toEqual([]);
  });
});

it('the check is not vacuous: test servers really write their log to the sink', async () => {
  const { buildTestServer } = await import('../helpers/test-server');
  const { capturedLog } = await import('../setup/log-leak');
  const s = await buildTestServer();
  await s.app.inject({ method: 'PUT', url: '/api/items/71717171-7171-4717-8717-717171717171/audio', headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('a fictional recording') });
  await s.pipeline.drain();
  expect(capturedLog.some((l) => l.includes('"/api/items/:id/audio"'))).toBe(true);
});
