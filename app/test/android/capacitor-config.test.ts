import { describe, it, expect } from 'vitest';
import config from '../../capacitor.config';

describe('Capacitor config', () => {
  it('paints the WebView in the canvas colour, so no black frame shows before the page (found on a device)', () => {
    expect(config.backgroundColor).toBe('#0b0f14');
  });
});
