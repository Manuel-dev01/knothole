import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The packaged app loads renderer/dist/index.html over file://, so asset URLs
// must be relative (base './'). In dev, Electron loads the Vite server instead:
//   npm run dev:ui   then   PEAR_DEV_SERVER_URL=http://localhost:5173 npm start

// The production CSP (in ui/index.html) allows no inline script and no remote
// connections. The dev server needs both: React Refresh injects an inline
// preamble and HMR talks over a websocket. Relax it for `vite serve` only.
function devCsp() {
  return {
    name: 'knothole-dev-csp',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace(
        /<meta http-equiv="Content-Security-Policy"[^>]*>/,
        `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://localhost:5173" />`
      )
    }
  }
}

export default defineConfig({
  root: 'ui',
  base: './',
  plugins: [react(), tailwindcss(), devCsp()],
  server: { port: 5173, strictPort: true },
  build: {
    outDir: '../renderer/dist',
    emptyOutDir: true,
    // Bundled fonts stay files (font-src 'self'), not data: URIs the CSP would block.
    assetsInlineLimit: 0
  }
})
