import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'org.captainslog.app',
  appName: "Captain's Log",
  webDir: 'dist',
  plugins: {
    // Native HTTP + native cookie store: session cookie stays HttpOnly, out of JS (research.md §R2)
    CapacitorHttp: { enabled: true },
    CapacitorCookies: { enabled: true },
  },
};

export default config;
