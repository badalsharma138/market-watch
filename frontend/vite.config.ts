import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backend = env.BACKEND_URL || 'http://localhost:3000';

  // The browser talks only to Vite, which forwards API calls and the
  // WebSocket to the NestJS server. Same origin means no CORS setup and no
  // hard-coded backend address in the app.
  const proxy = {
    '/api': { target: backend, changeOrigin: true },
    '/ws': { target: backend, ws: true, changeOrigin: true },
  };

  return {
    plugins: [react()],
    server: { proxy }, // `npm run dev`
    preview: { proxy }, // `npm run preview` (serves the production build)
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      css: false,
    },
  };
});
