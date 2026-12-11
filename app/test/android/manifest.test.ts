import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Found on a real device (2026-12-11): without these, Android refuses the microphone without
// ever prompting, so recording (US1) cannot work. jsdom tests cannot catch this.
const dir = join(__dirname, '../../android/app/src');
const main = readFileSync(join(dir, 'main/AndroidManifest.xml'), 'utf8');

describe('Android manifest', () => {
  it.each(['RECORD_AUDIO', 'MODIFY_AUDIO_SETTINGS'])('declares %s for recording in the WebView', (p) => {
    expect(main).toContain(`<uses-permission android:name="android.permission.${p}" />`);
  });

  it('allows no cleartext HTTP in the main (release) manifest', () => {
    expect(main).not.toMatch(/usesCleartextTraffic="true"|networkSecurityConfig/);
    expect(main).not.toMatch(/android:scheme="http"/);
  });

  it('keeps the localhost dev settings in the debug source set only', () => {
    const debug = readFileSync(join(dir, 'debug/AndroidManifest.xml'), 'utf8');
    expect(debug).toContain('android:host="localhost"');
    const nsc = readFileSync(join(dir, 'debug/res/xml/network_security_config.xml'), 'utf8');
    expect(nsc).toMatch(/<base-config cleartextTrafficPermitted="false"/);
    expect(nsc.match(/<domain[ >]/g)).toHaveLength(1);
    expect(existsSync(join(dir, 'main/res/xml/network_security_config.xml'))).toBe(false);
  });
});
