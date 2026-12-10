import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Menjalankan API Express (port 3001) otomatis saat Vite dev server start,
// supaya `npm run dev` cukup satu perintah.
function backendPlugin() {
  return {
    name: 'lasercut-backend',
    apply: 'serve',
    configureServer() {
      if (globalThis.__lasercutBackend) return
      globalThis.__lasercutBackend = true
      process.env.PORT = process.env.BACKEND_PORT || '3001'
      import('./server/index.js').catch((err) => {
        console.error('[lasercut] Gagal menjalankan backend:', err.message)
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), backendPlugin()],
  server: {
    host: true,
    allowedHosts: true,
    port: 3000,
    proxy: {
      '/api': 'http://127.0.0.1:3001',
      '/uploads': 'http://127.0.0.1:3001',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
