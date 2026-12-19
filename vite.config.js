import fs from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The page tells users when their installed extension is older than this one.
const extManifest = JSON.parse(fs.readFileSync(new URL('./extension/manifest.json', import.meta.url), 'utf8'));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __EXT_VERSION__: JSON.stringify(extManifest.version) },
  resolve: {
    // import x from '@/lib/store.js'  ->  src/lib/store.js
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://localhost:8787', changeOrigin: true, timeout: 300000, proxyTimeout: 300000 },
    },
  },
});
