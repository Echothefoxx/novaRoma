import { defineConfig } from 'vite';

export default defineConfig({
  // The repo also holds a skills/ folder with unrelated HTML templates; keep
  // Vite from crawling them as extra pages or dependency-scan entries.
  optimizeDeps: { entries: ['index.html'] },
  build: { rollupOptions: { input: 'index.html' } },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
});
