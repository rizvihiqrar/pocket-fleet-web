import { defineConfig } from '@playwright/test';

// Proves the built app works from /pocket-fleet-web/, the GitHub Pages address.
const PORT = 4378;
export default defineConfig({
  testDir: 'tests/subpath',
  retries: 0,
  failOnFlakyTests: true,
  workers: 1,
  timeout: 90000,
  reporter: [['list']],
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }, { name: 'firefox', use: { browserName: 'firefox' } }],
  use: { baseURL: `http://127.0.0.1:${PORT}/pocket-fleet-web/`, trace: 'retain-on-failure', serviceWorkers: 'allow' },
  webServer: { command: `npm run build && node scripts/serve-subpath.mjs ${PORT}`, url: `http://127.0.0.1:${PORT}/pocket-fleet-web/`, reuseExistingServer: false, timeout: 180000 },
});
