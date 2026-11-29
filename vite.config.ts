import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: { port: 4101, strictPort: true, host: '127.0.0.1' },
  preview: { port: 4201, strictPort: true, host: '127.0.0.1' },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    exclude: [...configDefaults.exclude, '.claude/**', 'eval/**'],
  },
})
