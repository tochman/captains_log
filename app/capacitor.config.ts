import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'org.captainslog.app',
  appName: "Captain's Log",
  webDir: 'dist',
  // The canvas colour (tokens.css): no black frame between the launch screen and the first paint.
  backgroundColor: '#0b0f14',
  plugins: {
    // Native HTTP + native cookie store: session cookie stays HttpOnly, out of JS (research.md §R2)
    CapacitorHttp: { enabled: true },
    CapacitorCookies: { enabled: true },
  },
};

export default config;
