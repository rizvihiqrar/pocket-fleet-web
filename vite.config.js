import { defineConfig } from 'vite';

// base './' lets the built files work from any folder (local network, GitHub Pages, a USB stick).
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1500 },
});
