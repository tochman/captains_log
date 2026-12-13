import { describe, it, expect } from 'vitest';
import { packagesFromModules, sbomWebPlugin } from '../sbom/vite-plugin';

const pkgs: Record<string, { name: string; version: string; license?: string }> = {
  '/r/node_modules/react': { name: 'react', version: '19.3.1', license: 'MIT' },
  '/r/node_modules/@capacitor/app': { name: '@capacitor/app', version: '8.1.2', license: 'MIT' },
  '/r/node_modules/react-dom': { name: 'react-dom', version: '19.3.1', license: 'MIT' },
  '/r/node_modules/a/node_modules/nested': { name: 'nested', version: '2.0.0' },
};
const readJson = (dir: string) => pkgs[dir] ?? null;

describe('which packages are in the web bundle (R2)', () => {
  it('names each package once, whatever number of its files are in the bundle', () => {
    const out = packagesFromModules(
      ['/r/node_modules/react/index.js', '/r/node_modules/react/cjs/react.production.js', '/r/node_modules/@capacitor/app/dist/esm/index.js', '/r/node_modules/react-dom/client.js'],
      readJson,
    );
    expect(out).toEqual([
      { name: '@capacitor/app', version: '8.1.2', licenses: ['MIT'] },
      { name: 'react', version: '19.3.1', licenses: ['MIT'] },
      { name: 'react-dom', version: '19.3.1', licenses: ['MIT'] },
    ]);
  });
  it('takes the innermost package for a file in a nested node_modules', () => {
    expect(packagesFromModules(['/r/node_modules/a/node_modules/nested/lib.js'], readJson)).toEqual([{ name: 'nested', version: '2.0.0', licenses: [] }]);
  });
  it('ignores the app\'s own files, virtual modules and plugin helpers', () => {
    expect(packagesFromModules(['/r/app/src/main.tsx', '\0vite/preload-helper', '/r/shared/src/api.ts'], readJson)).toEqual([]);
  });
  it('fails, naming the package, when a bundled package has no readable package.json', () => {
    expect(() => packagesFromModules(['/r/node_modules/ghost/index.js'], readJson)).toThrow(/ghost/);
  });
  it('reads a licence given as an object or an array, as some older packages do', () => {
    const read = (dir: string) => (dir === '/r/node_modules/old' ? { name: 'old', version: '1.0.0', license: { type: 'ISC' } as never } : dir === '/r/node_modules/older' ? { name: 'older', version: '2.0.0', licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] } : null);
    expect(packagesFromModules(['/r/node_modules/old/i.js'], read)).toEqual([{ name: 'old', version: '1.0.0', licenses: ['ISC'] }]);
    expect(packagesFromModules(['/r/node_modules/older/i.js'], read)).toEqual([{ name: 'older', version: '2.0.0', licenses: ['MIT', 'Apache-2.0'] }]);
  });
});

describe('the Vite plugin', () => {
  it('writes the list of bundled packages when the bundle is generated, from every chunk', () => {
    const written: Record<string, string> = {};
    const plugin = sbomWebPlugin({ out: '/b/sbom-web.json', readJson, write: (p, t) => void (written[p] = t) });
    const bundle = {
      'a.js': { type: 'chunk', modules: { '/r/node_modules/react/index.js': {} } },
      'b.js': { type: 'chunk', modules: { '/r/node_modules/@capacitor/app/x.js': {}, '/r/app/src/x.ts': {} } },
      'c.css': { type: 'asset' },
    };
    (plugin.generateBundle as (o: unknown, b: unknown) => void)({}, bundle);
    const out = JSON.parse(written['/b/sbom-web.json']!);
    expect(out.packages.map((p: { name: string }) => p.name)).toEqual(['@capacitor/app', 'react']);
    expect(out.bundle).toEqual(['a.js', 'b.js']); // the chunks, not the assets
  });
});
