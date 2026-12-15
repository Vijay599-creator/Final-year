import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

const unified = process.env.VITE_UNIFIED_PORTAL === 'true';
const gateway = process.env.PMJAY_GATEWAY_URL || `http://127.0.0.1:${process.env.PMJAY_GATEWAY_PORT || '3001'}`;

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), tailwind()],
  resolve: { dedupe: ['react', 'react-dom'] },
  server: {
    host: unified ? 'localhost' : '127.0.0.1',
    port: unified ? 5173 : 5174,
    strictPort: true,
    fs: {
      allow: [
        fileURLToPath(new URL('./', import.meta.url)),
        fileURLToPath(new URL('../../frontend/', import.meta.url)),
      ],
    },
    proxy: unified
      ? { '/api': gateway, '/bis/api': gateway, '/health': gateway, '/ready': gateway }
      : { '/api': 'http://127.0.0.1:8090' },
  },
});
