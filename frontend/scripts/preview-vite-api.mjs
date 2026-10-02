import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { preview } from 'vite'

const root = process.cwd()
const apiTarget = process.env.SAFE_API_PROXY_TARGET ?? 'http://localhost:8000'
const server = await preview({
  root,
  configFile: false,
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(root, 'src') } },
  server: { proxy: { '/api/v1': apiTarget } },
  preview: {
    host: process.env.SAFE_PREVIEW_HOST ?? 'localhost',
    port: Number(process.env.SAFE_PREVIEW_PORT ?? '15173'),
    strictPort: true,
  },
})
server.printUrls()

const shutdown = async () => {
  await server.close()
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
