import path from 'node:path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // El framework cambia poco entre despliegues: en su propio chunk queda en caché y el
        // chunk de la app baja de 500 kB.
        manualChunks: {
          react: ['react', 'react-dom', 'react-router', 'react-router-dom'],
        },
      },
    },
  },
  server: {
    proxy: {
      '/api/v1': process.env.SAFE_API_PROXY_TARGET ?? 'http://localhost:8000',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // El CSS no aporta nada a las aserciones y multiplica el tiempo de arranque.
    css: false,
    restoreMocks: true,
    // Los tests de fechas asumen la zona del usuario (Ecuador). Sin fijarla,
    // pasan en las máquinas del equipo y fallan en el CI, que corre en UTC.
    env: { TZ: 'America/Guayaquil' },
  },
})
