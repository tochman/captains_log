import { afterEach, expect } from 'vitest';

/**
 * Suite-wide log-leak check (SC-005). Test servers write their log here; after every test the
 * captured output must not contain fixture content or secrets. Markers are lower-case and matched
 * case-insensitively; every content fixture in this suite uses "fictional" or "hello" text.
 */
const MARKERS = [
  'fictional',
  'hello',
  'rt-seeded',
  'bearer ',
  'cl_session=',
  'refresh_token',
  'at-fictional',
];

export const capturedLog: string[] = [];
export const logSink = { write: (line: string) => void capturedLog.push(line) };

export function findLeaks(lines: string[]) {
  const all = lines.join('\n').toLowerCase();
  return MARKERS.filter((m) => all.includes(m));
}

afterEach(() => {
  const leaks = findLeaks(capturedLog);
  capturedLog.length = 0;
  expect(leaks, 'sensitive marker found in server log output').toEqual([]);
});
