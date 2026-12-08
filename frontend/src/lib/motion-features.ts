// Animaciones de `m.*` (incluye `layout`/`layoutId`). Se cargan aparte para no inflar el bundle
// inicial: `LazyMotion` en main.tsx las importa bajo demanda.
import { domMax } from 'motion/react'

export default domMax
