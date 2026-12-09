import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Testler (Vitest + React Testing Library). Çalıştırma: npm test
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    // Testler her zaman gerçek API modunda çalışır; yerel .env'deki VITE_USE_MOCK etkilemesin.
    env: { VITE_USE_MOCK: 'false', VITE_API_URL: 'http://api.test' },
    restoreMocks: true,
  },
})
