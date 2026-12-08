// Opciones de empaquetado compartidas por `npm run build` (vite.config.ts) y por el build del E2E
// (scripts/build-vite-api.mjs, que no carga vite.config.ts). Así ambos producen los mismos chunks.
// El framework cambia poco entre despliegues: en su propio chunk queda en caché y el de la app
// baja de 500 kB.
export const rollupOutput = {
  manualChunks: {
    react: ['react', 'react-dom', 'react-router', 'react-router-dom'],
  },
}

/** Falla el build si un chunk supera el límite: un aviso de Vite pasaba inadvertido en el E2E. */
export function chunkSizeLimit(maxKb = 500) {
  return {
    name: 'safe-chunk-size-limit',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && chunk.code.length > maxKb * 1000) {
          this.error(`${chunk.fileName} pesa ${Math.round(chunk.code.length / 1000)} kB (máximo ${maxKb} kB).`)
        }
      }
    },
  }
}
