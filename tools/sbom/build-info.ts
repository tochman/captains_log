/** The identity of one build, taken once and shared by the file inside the app and the file beside the APK (R6). */
export interface BuildInfo {
  versionName: string;
  versionCode: number;
  /** UTC, to the second, ending in Z. */
  builtAt: string;
  /** A 40-character commit, or "unknown". */
  revision: string;
  /** Null when there is no source history to ask. */
  treeClean: boolean | null;
  signed: boolean;
  warnings: string[];
}

export function parseGradleVersion(gradleText: string): { versionName: string; versionCode: number } {
  const name = /versionName\s+["']([^"']+)["']/.exec(gradleText)?.[1];
  if (!name) throw new Error('build.gradle has no versionName');
  const code = /versionCode\s+(\d+)/.exec(gradleText)?.[1];
  if (!code) throw new Error('build.gradle has no versionCode');
  return { versionName: name, versionCode: Number(code) };
}

export function readBuildInfo(i: {
  gradleText: string;
  /** Whether the build is signed with the release key, told by the build; the key itself is never read here. */
  signed: boolean;
  now: () => Date;
  git: (args: string[]) => string | null;
}): BuildInfo {
  const warnings: string[] = [];
  const head = i.git(['rev-parse', 'HEAD']);
  const revision = head && /^[0-9a-f]{40}$/.test(head) ? head : 'unknown';
  if (revision === 'unknown') warnings.push('the source revision is unknown (no readable source history)');
  const status = revision === 'unknown' ? null : i.git(['status', '--porcelain']);
  return {
    ...parseGradleVersion(i.gradleText),
    builtAt: i.now().toISOString().replace(/\.\d+Z$/, 'Z'),
    revision,
    treeClean: status === null ? null : status === '',
    signed: i.signed,
    warnings,
  };
}
