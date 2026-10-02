import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { startVitest } from 'vitest/node'

const root = process.cwd()
const filters = process.argv.slice(2)

const vitest = await startVitest(
  'test',
  filters,
  {
    root,
    run: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    restoreMocks: true,
    maxWorkers: 2,
    minWorkers: 1,
    testTimeout: 15000,
  },
  {
    root,
    configFile: false,
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api/v1': process.env.SAFE_API_PROXY_TARGET ?? 'http://localhost:8000',
      },
    },
    resolve: { alias: { '@': path.resolve(root, 'src') } },
  },
)

if (!vitest) {
  process.exitCode = 1
}
