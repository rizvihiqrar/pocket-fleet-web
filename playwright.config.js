import { defineConfig } from '@playwright/test';

const PORT = 4377;
export default defineConfig({
  testDir: 'tests/e2e',
  retries: 0,
  failOnFlakyTests: true,
  workers: 2,
  timeout: 90000,
  reporter: [['list']],
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
  use: { baseURL: `http://127.0.0.1:${PORT}/`, trace: 'retain-on-failure', serviceWorkers: 'block' },
  // Tests run against the built app, the same files a static host serves.
  webServer: { command: `npm run build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`, url: `http://127.0.0.1:${PORT}/`, reuseExistingServer: false, timeout: 180000 },
});
