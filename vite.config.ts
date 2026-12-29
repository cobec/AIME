import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// The app is served from the site root by default. To host it under a subdirectory,
// build with `npm run build -- --base=/aime/`; the router and media URLs follow BASE_URL.
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2023',
  },
})
