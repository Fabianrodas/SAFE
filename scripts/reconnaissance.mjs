import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

const rootArgumentIndex = process.argv.indexOf('--root')
if (rootArgumentIndex >= 0 && !process.argv[rootArgumentIndex + 1]) {
  throw new Error('--root requires a directory')
}
const repositoryRoot = resolve(
  rootArgumentIndex >= 0 ? process.argv[rootArgumentIndex + 1] : process.cwd(),
)
const routeManifestArgumentIndex = process.argv.indexOf('--route-manifest')
if (routeManifestArgumentIndex >= 0 && !process.argv[routeManifestArgumentIndex + 1]) {
  throw new Error('--route-manifest requires a JSON file')
}
const routeManifestPath = resolve(
  repositoryRoot,
  routeManifestArgumentIndex >= 0
    ? process.argv[routeManifestArgumentIndex + 1]
    : 'SAFE-backend-production-roadmap/references/FRONTEND_ROUTES.json',
)

const criticalSurfaces = [
  'frontend/src/auth/AuthContext.tsx',
  'frontend/src/auth/RequireAuth.tsx',
  'frontend/src/portal/PortalDataContext.tsx',
  'frontend/src/portal/admin/data/AdminDataContext.tsx',
  'frontend/src/portal/configuracion/useTemaPreferencia.ts',
  'frontend/src/portal/types.ts',
  'frontend/src/portal/admin/types.ts',
  'frontend/src/portal/data/semilla-portal.ts',
  'frontend/src/portal/colaborador/semilla.ts',
  'frontend/src/portal/admin/data/semilla.json',
  'frontend/src/portal/financiero/calculo.ts',
  'frontend/src/portal/obligaciones/calculo.ts',
  'frontend/src/portal/simulador/calculo.ts',
  'frontend/src/portal/marketplace/calculo.ts',
  'frontend/src/portal/plan/calculo.ts',
  'frontend/src/portal/colaborador/calculo.ts',
]

const sourceArtifacts = [
  'SAFE-main.zip',
  'SAFE_dump(3).sql',
  'SAFE_ERD(2).pdf',
  'SAFE_ERD_explicacion(2).pdf',
]

function runGit(args) {
  const result = spawnSync('git', args, {
    cwd: repositoryRoot,
    encoding: 'utf8',
  })

  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || `git ${args.join(' ')} failed`)
  }

  return result.stdout
}

function nonEmptyLines(value) {
  return value.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean)
}

function collectRoutes(appSource) {
  const routes = []
  const routePattern = /<Route\s+[^>]*path=['"]([^'"]+)['"]/gu
  for (const match of appSource.matchAll(routePattern)) {
    if (!routes.includes(match[1])) routes.push(match[1])
  }
  return routes
}

function collectHotspots(paths, limit = 12) {
  const counts = new Map()
  for (const path of paths) counts.set(path, (counts.get(path) ?? 0) + 1)
  return [...counts.entries()]
    .sort(([pathA, countA], [pathB, countB]) => countB - countA || pathA.localeCompare(pathB))
    .slice(0, limit)
    .map(([path, commits]) => ({ path, commits }))
}

function normalizeFrontendHistoryPath(path) {
  if (path.startsWith('frontend/')) return path
  if (path.startsWith('src/') || path.startsWith('public/')) return `frontend/${path}`
  if (
    ['favicon.ico', 'index.html', 'package-lock.json', 'package.json', 'tsconfig.json', 'vite.config.ts']
      .includes(path)
  ) {
    return `frontend/${path}`
  }
  return null
}

function collectBrowserPersistence(paths) {
  const entries = []
  for (const path of paths.filter((candidate) => /\.(?:ts|tsx)$/u.test(candidate))) {
    const source = readFileSync(resolve(repositoryRoot, path), 'utf8')
    if (!source.includes('localStorage')) continue

    const declaredKey = source.match(/const\s+STORAGE_KEY\s*=\s*['"]([^'"]+)['"]/u)?.[1]
    const literalKeys = [...source.matchAll(
      /localStorage\.(?:getItem|setItem|removeItem)\(\s*['"]([^'"]+)['"]/gu,
    )].map((match) => match[1])
    const keys = declaredKey ? [declaredKey] : [...new Set(literalKeys)]
    for (const key of keys) entries.push({ path, key })
  }
  return entries
}

const packageJson = JSON.parse(
  readFileSync(resolve(repositoryRoot, 'frontend/package.json'), 'utf8'),
)
const appSource = readFileSync(resolve(repositoryRoot, 'frontend/src/App.tsx'), 'utf8')
const expectedRoutes = JSON.parse(readFileSync(routeManifestPath, 'utf8'))
const inventorySource = readFileSync(
  resolve(repositoryRoot, 'SAFE-backend-production-roadmap/references/FRONTEND_INVENTORY.md'),
  'utf8',
)
const trackedFrontendFiles = nonEmptyLines(runGit(['ls-files', 'frontend']))
const trackedBackendFiles = nonEmptyLines(runGit(['ls-files', 'backend']))
const trackedFrontendRelativePaths = trackedFrontendFiles.map((path) => path.slice('frontend/'.length))
const documentedFrontendPaths = [...inventorySource.matchAll(/^- `([^`]+)`$/gmu)]
  .map((match) => match[1])
const frontendHistory = nonEmptyLines(runGit(['log', '--format=', '--name-only']))
  .map(normalizeFrontendHistoryPath)
  .filter(Boolean)
const observedRoutes = collectRoutes(appSource)
const routeManifest = {
  missingRoutes: expectedRoutes.filter((route) => !observedRoutes.includes(route)),
  undocumentedRoutes: observedRoutes.filter((route) => !expectedRoutes.includes(route)),
}

const report = {
  git: {
    head: runGit(['rev-parse', '--short', 'HEAD']).trim(),
    hotspots: collectHotspots(frontendHistory, 20).map((hotspot) => ({
      ...hotspot,
      present: existsSync(resolve(repositoryRoot, hotspot.path)),
    })),
  },
  frontend: {
    trackedFiles: trackedFrontendFiles.length,
    trackedSourceAndPublicFiles: trackedFrontendFiles.filter(
      (path) => path.startsWith('frontend/src/') || path.startsWith('frontend/public/'),
    ).length,
    routes: observedRoutes,
    routeManifest,
    packageScripts: Object.keys(packageJson.scripts ?? {}).sort(),
    browserPersistence: collectBrowserPersistence(trackedFrontendFiles),
    criticalSurfaces,
    missingCriticalSurfaces: criticalSurfaces.filter(
      (path) => !existsSync(resolve(repositoryRoot, path)),
    ),
    inventoryDocumentation: {
      missingEntries: trackedFrontendRelativePaths.filter(
        (path) => !documentedFrontendPaths.includes(path),
      ),
      staleEntries: documentedFrontendPaths.filter(
        (path) => !trackedFrontendRelativePaths.includes(path),
      ),
    },
  },
  backend: {
    trackedFiles: trackedBackendFiles.length,
  },
  sourceArtifacts: Object.fromEntries(
    sourceArtifacts.map((path) => [path, existsSync(resolve(repositoryRoot, path))]),
  ),
}

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)

if (
  routeManifest.missingRoutes.length > 0
  || routeManifest.undocumentedRoutes.length > 0
  || report.frontend.missingCriticalSurfaces.length > 0
  || report.frontend.inventoryDocumentation.missingEntries.length > 0
  || report.frontend.inventoryDocumentation.staleEntries.length > 0
) {
  process.exitCode = 1
}
