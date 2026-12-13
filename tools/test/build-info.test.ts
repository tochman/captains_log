import { describe, it, expect } from 'vitest';
import { parseGradleVersion, readBuildInfo } from '../sbom/build-info';

const GRADLE = `android {
    defaultConfig {
        applicationId "org.captainslog.app"
        versionCode 8
        versionName "0.0.3-dev"
    }
}`;
const REV = 'a'.repeat(40);

const git = (answers: Record<string, string | null>) => (args: string[]) => answers[args.join(' ')] ?? null;
const base = {
  gradleText: GRADLE,
  signed: true,
  now: () => new Date('2026-12-12T20:30:15.123Z'),
};

describe('the build\'s identity (spec 008 FR-S03; R6)', () => {
  it('reads the version name and code from build.gradle, so they are never typed twice', () => {
    expect(parseGradleVersion(GRADLE)).toEqual({ versionName: '0.0.3-dev', versionCode: 8 });
  });
  it('refuses a build.gradle without them', () => {
    expect(() => parseGradleVersion('android { }')).toThrow(/versionName/);
    expect(() => parseGradleVersion('versionName "1"')).toThrow(/versionCode/);
  });

  it('records the UTC build time, the commit, and that the source tree is clean', () => {
    const info = readBuildInfo({ ...base, git: git({ 'rev-parse HEAD': REV, 'status --porcelain': '' }) });
    expect(info).toEqual({ versionName: '0.0.3-dev', versionCode: 8, builtAt: '2026-12-12T20:30:15Z', revision: REV, treeClean: true, signed: true, warnings: [] });
    expect(info.builtAt).toMatch(/Z$/);
  });

  it('says so when there are uncommitted changes, so the build is not mistaken for the commit it is nearest to', () => {
    const info = readBuildInfo({ ...base, git: git({ 'rev-parse HEAD': REV, 'status --porcelain': ' M app/src/main.tsx' }) });
    expect(info.treeClean).toBe(false);
    expect(info.revision).toBe(REV);
  });

  it('records "unknown" and a warning, and does not fail, when there is no source history', () => {
    const info = readBuildInfo({ ...base, signed: false, git: git({}) });
    expect(info.revision).toBe('unknown');
    expect(info.treeClean).toBeNull();
    expect(info.signed).toBe(false);
    expect(info.warnings.join(' ')).toMatch(/revision/i);
  });

  it('does not take a malformed answer from git for a revision', () => {
    expect(readBuildInfo({ ...base, git: git({ 'rev-parse HEAD': 'not a commit', 'status --porcelain': '' }) }).revision).toBe('unknown');
  });

  it('counts a change inside the vendored engine as a dirty tree: git lists the submodule in its status', () => {
    const info = readBuildInfo({ ...base, git: git({ 'rev-parse HEAD': REV, 'status --porcelain': ' M third_party/whisper.cpp' }) });
    expect(info.treeClean).toBe(false);
  });
});

