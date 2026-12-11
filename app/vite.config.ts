import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Local development: the server runs with PUBLIC_URL=http://localhost:5173, so the API, the fake
// Google consent page and the OAuth return all share this origin (session cookie is same-site).
const proxy = { target: 'http://127.0.0.1:8787' };
export default defineConfig({ plugins: [react()], server: { proxy: { '/api': proxy, '/dev': proxy } } });
