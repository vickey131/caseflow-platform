import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // Playwright e2e specs live in tests/ and are run via `npm run test:e2e`
    exclude: [...configDefaults.exclude, 'tests/**'],
  },
})
