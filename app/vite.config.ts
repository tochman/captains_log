import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { sbomWebPlugin } from '../tools/sbom/vite-plugin';

// Local development: the server runs with PUBLIC_URL=http://localhost:5173, so the API, the fake
// Google consent page and the OAuth return all share this origin (session cookie is same-site).
const proxy = { target: 'http://127.0.0.1:8787' };
// The web libraries that end up in the app are listed for the software bill of materials (spec 008): app/build/sbom-web.json.
const sbomWeb = sbomWebPlugin({
  out: new URL('./build/sbom-web.json', import.meta.url).pathname,
  readJson: (dir) => {
    try {
      return JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
    } catch {
      return null;
    }
  },
  write: (path, text) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  },
});
export default defineConfig({ plugins: [react(), sbomWeb], server: { proxy: { '/api': proxy, '/dev': proxy } } });
