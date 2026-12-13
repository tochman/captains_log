import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

// Found on a real device (2026-12-11): without these, Android refuses the microphone without
// ever prompting, so recording (US1) cannot work. jsdom tests cannot catch this.
const dir = join(__dirname, '../../android/app/src');
const main = readFileSync(join(dir, 'main/AndroidManifest.xml'), 'utf8');

describe('Android manifest', () => {
  it.each(['RECORD_AUDIO', 'MODIFY_AUDIO_SETTINGS'])('declares %s for recording in the WebView', (p) => {
    expect(main).toContain(`<uses-permission android:name="android.permission.${p}" />`);
  });

  it('registers the verified App Link for the sign-in return: https, the server host, only /app/oauth-return (T067, R1)', () => {
    const filters = [...main.matchAll(/<intent-filter android:autoVerify="true">([\s\S]*?)<\/intent-filter>/g)].map((m) => m[1]!);
    expect(filters).toHaveLength(1);
    const filter = filters[0]!;
    expect(filter).toContain('android.intent.action.VIEW');
    expect(filter).toContain('android.intent.category.BROWSABLE');
    expect(filter).toContain('android.intent.category.DEFAULT');
    expect(filter).toMatch(/android:scheme="https"/);
    expect(filter).toContain('android:host="${appLinkHost}"'); // set at build time: -PappLinkHost=<server host>
    expect(filter).toContain('android:path="/app/oauth-return"');
    expect(filter).not.toMatch(/pathPrefix|pathPattern|android:scheme="http"/); // nothing wider than the one path
  });

  it('locks the app to portrait (owner, 2026-12-12)', () => {
    const activity = main.match(/<activity\b[^>]*android:name="\.MainActivity"[^>]*>/)?.[0] ?? '';
    expect(activity).toContain('android:screenOrientation="portrait"');
  });

  it('opts out of Android backup, so pending and kept recordings never leave the phone that way (FR-012, FR-044)', () => {
    expect(main).toContain('android:allowBackup="false"');
    expect(main).not.toContain('android:allowBackup="true"');
  });

  it('removes the exact-alarm permission the notifications plugin declares: reminders are day-level and inexact', () => {
    expect(main).toMatch(/<uses-permission android:name="android\.permission\.SCHEDULE_EXACT_ALARM" tools:node="remove" \/>/);
    expect(main).toContain('xmlns:tools="http://schemas.android.com/tools"');
  });

  it('registers the local AppSettings plugin, which opens only this app\'s own settings page (T120)', () => {
    const java = join(dir, 'main/java/org/captainslog/app');
    const activity = readFileSync(join(java, 'MainActivity.java'), 'utf8');
    expect(activity).toMatch(/registerPlugin\(AppSettingsPlugin\.class\);[\s\S]*super\.onCreate/);
    const plugin = readFileSync(join(java, 'AppSettingsPlugin.java'), 'utf8');
    expect(plugin).toContain('@CapacitorPlugin(name = "AppSettings")');
    expect(plugin).toContain('Settings.ACTION_APPLICATION_DETAILS_SETTINGS');
    expect(plugin).toContain('Uri.fromParts("package", getContext().getPackageName(), null)');
  });

  it('runs the speech engine in its own, private process and registers the Transcribe plugin (spec 007, FR-L06)', () => {
    const service = main.match(/<service\b[^>]*android:name="\.transcribe\.WhisperService"[^>]*\/>/)?.[0] ?? '';
    expect(service).toContain('android:process=":whisper"'); // a crash or kill in the native code ends only that process
    expect(service).toContain('android:exported="false"'); // no other app can bind to it
    const activity = readFileSync(join(dir, 'main/java/org/captainslog/app/MainActivity.java'), 'utf8');
    expect(activity).toContain('registerPlugin(TranscribePlugin.class);');
    const plugin = readFileSync(join(dir, 'main/java/org/captainslog/app/transcribe/TranscribePlugin.java'), 'utf8');
    expect(plugin).toContain('@CapacitorPlugin(name = "Transcribe")');
    expect(main).toContain('<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />'); // Wi-Fi or mobile data, for model downloads
  });

  it('gives the engine process room to decode a long recording, and ends one that has hung (spec 007 FR-L06, FR-L07; convergence)', () => {
    expect(main).toContain('android:largeHeap="true"');
    const client = readFileSync(join(dir, 'main/java/org/captainslog/app/transcribe/WhisperClient.java'), 'utf8');
    expect(client).toMatch(/STALL_SECONDS\s*=\s*\d+/);
    expect(client).toContain('events.poll(STALL_SECONDS, TimeUnit.SECONDS)'); // no wait without an end
    expect(client).toContain('killProcess'); // a stuck engine is ended, the next request starts it again
    expect(client).not.toContain('events.take()');
  });

  it('stops a model download when Wi-Fi goes, keeps a short stream\'s partial file, and removes a model the engine cannot load (convergence)', () => {
    const store = readFileSync(join(dir, 'main/java/org/captainslog/app/transcribe/ModelStore.java'), 'utf8');
    expect(store).toMatch(/lastNetworkCheck[\s\S]*networkAllowed\(mobileData\)/);
    expect(store).toContain('if (done < m.bytes) throw new DownloadException("network")');
    const plugin = readFileSync(join(dir, 'main/java/org/captainslog/app/transcribe/TranscribePlugin.java'), 'utf8');
    expect(plugin).toContain('forgetIfUnusable');
    expect(plugin).toContain('cancels.putIfAbsent');
    const jni = readFileSync(join(dir, 'main/cpp/jni.c'), 'utf8');
    expect(jni).toContain('whisper_log_set(quiet, NULL)'); // nothing from the libraries in logcat
  });

  it('records the checksum beside each verified model, checks older files once, and clears what is not in the catalogue (spec 007 T046)', () => {
    const store = readFileSync(join(dir, 'main/java/org/captainslog/app/transcribe/ModelStore.java'), 'utf8');
    expect(store).toContain('recorded(m).equalsIgnoreCase(m.sha256)'); // ready needs the record to match today's catalogue
    expect(store).toContain('progress.onVerifying()'); // the state the owner sees while the file is checked
    expect(store).toContain('void removeStrangers()');
    expect(store).not.toContain('readAllBytes'); // API 33 only; the app supports 24
    const plugin = readFileSync(join(dir, 'main/java/org/captainslog/app/transcribe/TranscribePlugin.java'), 'utf8');
    expect(plugin).toContain('s.put("state", "verifying")');
    expect(plugin).toContain('store.needsCheck(m)');
  });

  it('decodes a recording in a stream, so a long one is not held at its own rate (spec 007 T045)', () => {
    const decoder = readFileSync(join(dir, 'main/java/org/captainslog/app/transcribe/AudioDecoder.java'), 'utf8');
    expect(decoder).toContain('new MonoResampler(');
    expect(decoder).not.toContain('short[] samples');
    expect(existsSync(join(dir, 'test/java/org/captainslog/app/transcribe/MonoResamplerTest.java'))).toBe(true); // run with ./gradlew :app:testDebugUnitTest
  });

  it('keeps the screen on only through the activity window flag, and clears it when the app is paused (US-0607)', () => {
    const plugin = readFileSync(join(dir, 'main/java/org/captainslog/app/KeepAwakePlugin.java'), 'utf8');
    expect(plugin).toContain('@CapacitorPlugin(name = "KeepAwake")');
    expect(plugin).toContain('FLAG_KEEP_SCREEN_ON');
    expect(plugin).toContain('addFlags');
    expect(plugin).toContain('clearFlags');
    expect(plugin).toContain('protected void handleOnPause()'); // never left on in the background
    expect(plugin).not.toMatch(/WAKE_LOCK|PowerManager/); // no permission, no wake lock: only the window flag
    expect(main).not.toContain('WAKE_LOCK');
    expect(readFileSync(join(dir, 'main/java/org/captainslog/app/MainActivity.java'), 'utf8')).toContain('registerPlugin(KeepAwakePlugin.class)');
  });

  it('registers the BuildInfo plugin, which returns only the checksum of the installed package (spec 008 FR-S11)', () => {
    const java = join(dir, 'main/java/org/captainslog/app');
    expect(readFileSync(join(java, 'MainActivity.java'), 'utf8')).toContain('registerPlugin(BuildInfoPlugin.class);');
    const plugin = readFileSync(join(java, 'BuildInfoPlugin.java'), 'utf8');
    expect(plugin).toContain('@CapacitorPlugin(name = "BuildInfo")');
    expect(plugin).toContain('getContext().getApplicationInfo().sourceDir');
    expect(plugin).toContain('MessageDigest.getInstance("SHA-256")');
    expect(plugin).not.toMatch(/Log\.|call\.getString|call\.getData/); // no logging, and it takes no argument
  });

  it('builds the speech engine for 64-bit ARM only, from the pinned whisper.cpp', () => {
    const gradle = readFileSync(join(dir, '../build.gradle'), 'utf8');
    expect(gradle).toContain('abiFilters "arm64-v8a"');
    const modules = readFileSync(join(dir, '../../../../.gitmodules'), 'utf8');
    expect(modules).toContain('third_party/whisper.cpp');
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

describe('Android branding: Auctum mark icon and launch screen', () => {
  const res = join(dir, 'main/res');
  const read = (p: string) => readFileSync(join(res, p), 'utf8');
  const mark = read('drawable/ic_launcher_foreground.xml');

  it('draws the launcher foreground from the Auctum mark paths in amber', () => {
    expect(mark).toContain('<vector');
    expect(mark).toContain('M 492 502 L 444 580');
    expect(mark).toContain('M 627 275 L 574 364');
    expect(mark).toMatch(/fillColor="#FFFF9E40"/i);
  });

  it.each(['ic_launcher.xml', 'ic_launcher_round.xml'])('%s uses the mark on the dark canvas, with a themed-icon layer', (f) => {
    const icon = read(`mipmap-anydpi-v26/${f}`);
    expect(icon).toContain('android:drawable="@drawable/ic_launcher_foreground"');
    expect(icon).toContain('<monochrome');
    expect(read('values/ic_launcher_background.xml')).toMatch(/#0B0F14/i);
  });

  it('shows the mark on the dark canvas while the app starts (Android 12+ and older)', () => {
    const styles = read('values/styles.xml');
    const launch = styles.slice(styles.indexOf('AppTheme.NoActionBarLaunch'));
    expect(launch).toContain('<item name="windowSplashScreenBackground">@color/ic_launcher_background</item>');
    expect(launch).toContain('<item name="windowSplashScreenAnimatedIcon">@drawable/ic_launcher_foreground</item>');
    expect(launch).toContain('<item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>');
    expect(launch).toContain('@drawable/launch_screen');
    expect(read('drawable/launch_screen.xml')).toContain('@drawable/ic_launcher_foreground');
  });

  it('has no qualified copy of the icon drawables that would shadow the mark (found on a device)', () => {
    // The Capacitor template's drawable-v24/ic_launcher_foreground.xml (the Android robot) wins over
    // drawable/ on every supported version (minSdk 24): the launcher and the launch screen showed the robot.
    const shadows = readdirSync(res).filter(
      (d) => d.startsWith('drawable') && d !== 'drawable' && readdirSync(join(res, d)).some((f) => f.startsWith('ic_launcher')),
    );
    expect(shadows).toEqual([]);
  });

  it('no longer ships the default Capacitor splash images', () => {
    expect(existsSync(join(res, 'drawable/splash.png'))).toBe(false);
    expect(existsSync(join(res, 'drawable-port-xxhdpi/splash.png'))).toBe(false);
  });
});

describe('Android XML is parseable by the resource merger', () => {
  // XML forbids "--" inside comments and the Gradle merger fails on it. This happened twice on 2026-12-11.
  const files = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith('.xml') ? [join(d, e.name)] : [],
    );
  it.each(files(dir).map((f) => [relative(dir, f), f]))('%s has no "--" inside a comment', (_name, f) => {
    for (const [, body] of readFileSync(f, 'utf8').matchAll(/<!--([\s\S]*?)-->/g)) expect(body).not.toContain('--');
  });
});

describe('release signing (D2): secrets stay outside the repository', () => {
  const gradle = readFileSync(join(dir, '../build.gradle'), 'utf8');
  const ignore = readFileSync(join(dir, '../../.gitignore'), 'utf8');

  it('reads the keystore settings from a properties file outside the repository', () => {
    expect(gradle).toContain('CAPTAINS_LOG_SIGNING');
    expect(gradle).toContain('.config/captains-log/release-signing.properties');
    expect(gradle).toMatch(/signingConfigs\s*\{[\s\S]*release\s*\{/);
    expect(gradle).toMatch(/signingConfig\s*=?\s*signingConfigs\.release/);
  });

  it('holds no password or keystore path itself', () => {
    expect(gradle).not.toMatch(/storePassword\s*=?\s*["']/);
    expect(gradle).not.toMatch(/keyPassword\s*=?\s*["']/);
  });

  it.each(['*.jks', '*.keystore'])('ignores %s files', (p) => {
    expect(ignore.split('\n')).toContain(p);
  });
});

describe('no speech model is in the package (spec 007 SC-006, FR-L02, quickstart V9)', () => {
  const walk = (d: string): string[] => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])) : []);

  it('holds no model file among the app\'s assets, libraries or raw resources: they are downloaded after installation', () => {
    for (const where of ['main/assets', 'main/jniLibs', 'main/res/raw']) {
      const models = walk(join(dir, where)).filter((f) => /\.(bin|gguf|ggml)$/i.test(f));
      expect(models.map((f) => relative(dir, f))).toEqual([]);
    }
  });

  it('writes a downloaded model only under its own folder, one file per catalogue id', () => {
    const store = readFileSync(join(dir, 'main/java/org/captainslog/app/transcribe/ModelStore.java'), 'utf8');
    expect(store).toContain('new File(dir(), m.id + ".bin")');
    expect(store).toContain('new File(dir(), m.id + ".bin.part")');
  });
});

