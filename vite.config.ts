import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// The app is served from the site root by default. To host it under a subdirectory,
// build with `npm run build -- --base=/aime/`; the router and media URLs follow BASE_URL.
export default defineConfig({
  plugins: [react()],
  server: {
    // The AIME server (server/) handles /api, including the route assistant. Keep this port in sync with its PORT.
    proxy: {
      '/api': `http://localhost:${process.env.AIME_SERVER_PORT ?? 60001}`,
    },
  },
  build: {
    target: 'es2023',
    // Keep CSS light-dark() as-is (Calcite's calcite-mode-dark relies on it); lowering it breaks dark mode.
    cssTarget: ['chrome123', 'edge123', 'firefox120', 'safari17.5'],
  },
})
