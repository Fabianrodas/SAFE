import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { build } from 'vite'
import { chunkSizeLimit, rollupOutput } from '../vite.chunks.mjs'

const root = process.cwd()
await build({
  root,
  configFile: false,
  plugins: [react(), tailwindcss(), chunkSizeLimit()],
  resolve: { alias: { '@': path.resolve(root, 'src') } },
  build: { rollupOptions: { output: rollupOutput } },
})
