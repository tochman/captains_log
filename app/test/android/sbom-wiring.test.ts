import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The Gradle side of the software bill of materials (spec 008) cannot run in this suite; what can be checked is that
// the tasks are wired so no build skips them and no failure is swallowed (plan, constitution I). A real build is the proof.
const gradle = readFileSync(join(__dirname, '../../android/app/build.gradle'), 'utf8');

describe('the build runs the software bill of materials on every build, and fails when it fails', () => {
  it('generates the in-app copy before the assets are merged, for release and debug alike, each variant with its own copy', () => {
    expect(gradle).toMatch(/tasks\.matching \{ it\.name == "merge\$\{cap\}Assets" \}\.configureEach \{ dependsOn embedded \}/);
    expect(gradle).toContain('android.sourceSets.getByName(variant).assets.srcDir(assets)');
    expect(gradle).toContain('def assets = new File(sbomBuild, "assets-${variant}")');
    expect(gradle).not.toContain('android.sourceSets.main.assets.srcDir'); // one shared copy was how a debug build came to say "signed"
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
    expect(gradle).toMatch(/doFirst \{ delete fileTree\(layout\.buildDirectory\.dir\("outputs\/apk\/\$\{variant\}"\)\) \{ include '\*\*\/\*\.cdx\.json' \} \}/);
  });
  it('calls only the generator, with the NDK version the build uses, and says "signed" only for a release build with the release key', () => {
    expect(gradle).toContain("'--ndk', android.ndkVersion");
    expect(gradle).toContain("'--signed', (variant == 'release' && signing.storeFile) ? 'true' : 'false'");
    expect(gradle).not.toContain('releaseRequested'); // it came from the task names, so a debug build asked for beside a release one was called signed
    expect(gradle).toContain("new File(repoRoot, 'tools/sbom/main.ts')");
  });
});
