import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
  preview: { port: 5201, strictPort: true },
  server: { port: 5101 },
});
