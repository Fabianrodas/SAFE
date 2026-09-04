import '@testing-library/jest-dom/vitest'

import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// Cada test arranca con el DOM y el almacenamiento del navegador limpios: una
// sesión filtrada de un test a otro produce fallos que no se pueden reproducir.
afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
})
