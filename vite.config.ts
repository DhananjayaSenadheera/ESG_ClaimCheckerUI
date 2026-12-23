/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The API runs on http://localhost:5276 in development (see ESG_ClaimChecker); CC_API_URL overrides it.
const api = process.env.CC_API_URL ?? 'http://localhost:5276'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': api,
      '/health': api,
    },
  },
  // Lists which file needs which, for scripts/check-size.mjs.
  build: { manifest: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
})
