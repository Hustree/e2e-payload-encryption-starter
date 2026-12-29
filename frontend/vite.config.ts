/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    // The backend allows one CORS origin, so fail instead of moving to another port.
    port: Number(process.env.PORT) || 3000,
    strictPort: true,
  },
  build: {
    outDir: 'build',
    sourcemap: true,
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: './src/setupTests.ts',
    // Tests run on Node, where `jose` would load its Node build. Load the build the
    // browser gets instead, so the tests go through Web Crypto like the app does.
    alias: {
      jose: fileURLToPath(new URL('./node_modules/jose/dist/browser/index.js', import.meta.url)),
    },
    server: { deps: { inline: ['jose'] } },
  },
});
