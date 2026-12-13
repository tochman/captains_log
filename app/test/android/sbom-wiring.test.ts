import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The Gradle side of the software bill of materials (spec 008) cannot run in this suite; what can be checked is that
// the tasks are wired so no build skips them and no failure is swallowed (plan, constitution I). A real build is the proof.
const gradle = readFileSync(join(__dirname, '../../android/app/build.gradle'), 'utf8');

describe('the build runs the software bill of materials on every build, and fails when it fails', () => {
  it('generates the in-app copy before the assets are merged, for release and debug alike', () => {
    expect(gradle).toMatch(/tasks\.matching\s*\{\s*it\.name\s*==~\s*\/merge\(Release\|Debug\)Assets\/\s*\}\.configureEach\s*\{\s*dependsOn sbomEmbedded\s*\}/);
    expect(gradle).toContain("android.sourceSets.main.assets.srcDir(sbomAssets)");
  });
  it('writes the file beside the APK after it is signed, finalising each assemble task, as Exec tasks that fail on a non-zero exit', () => {
    expect(gradle).toMatch(/tasks\.named\("assemble\$\{cap\}"\)\.configure \{ finalizedBy finalTask \}/);
    expect(gradle).toContain("mustRunAfter \"package${cap}\"");
    expect(gradle).toMatch(/register\("sbomFinal\$\{cap\}", Exec\)/);
    expect(gradle).not.toMatch(/ignoreExitValue/);
  });
  it('makes the Android dependency list from the release classpath and fails on anything unresolved', () => {
    expect(gradle).toContain("includeConfigs = ['releaseRuntimeClasspath']");
    expect(gradle).toContain('failOnUnresolvedDependencies = true');
  });
  it('removes a file from an earlier build before this one starts, so a failure leaves none', () => {
    expect(gradle).toMatch(/doFirst \{ delete fileTree\(layout\.buildDirectory\.dir\('outputs\/apk'\)\) \{ include '\*\*\/\*\.cdx\.json' \} \}/);
  });
  it('calls only the generator, with the NDK version the build uses, and says "signed" only for a release build with the release key', () => {
    expect(gradle).toContain("'--ndk', android.ndkVersion");
    expect(gradle).toContain("'--signed', (signing.storeFile && releaseRequested) ? 'true' : 'false'");
    expect(gradle).toContain("new File(repoRoot, 'tools/sbom/main.ts')");
  });
});
