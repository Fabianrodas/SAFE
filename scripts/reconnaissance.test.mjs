import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

test('reports the real repository routes and critical mock surfaces', () => {
  const result = spawnSync(process.execPath, ['scripts/reconnaissance.mjs'], {
    cwd: process.cwd(),
    encoding: 'utf8',
  })

  assert.equal(result.status, 0, result.stderr)

  const report = JSON.parse(result.stdout)
  assert.ok(report.frontend.trackedSourceAndPublicFiles > 0)
  assert.ok(report.frontend.routes.includes('/login'))
  assert.ok(report.frontend.routes.includes('dashboard'))
  assert.ok(report.frontend.routes.includes('admin/usuarios'))
  assert.equal(report.frontend.routes.length, 56)
  assert.deepEqual(report.frontend.routeManifest.missingRoutes, [])
  assert.deepEqual(report.frontend.routeManifest.undocumentedRoutes, [])
  assert.deepEqual(report.frontend.missingCriticalSurfaces, [])
  assert.deepEqual(report.frontend.inventoryDocumentation.missingEntries, [])
  assert.deepEqual(report.frontend.inventoryDocumentation.staleEntries, [])
  assert.deepEqual(report.frontend.browserPersistence, [
    { path: 'frontend/src/auth/AuthContext.tsx', key: 'safe.auth.user' },
    {
      path: 'frontend/src/portal/configuracion/useTemaPreferencia.ts',
      key: 'safe.portal.tema',
    },
  ])
  assert.ok(Array.isArray(report.git.hotspots))
  const appHotspot = report.git.hotspots.find(
    ({ path }) => path === 'frontend/src/App.tsx',
  )
  assert.ok(appHotspot?.commits > 1)
  assert.ok(report.git.hotspots.every(({ present }) => typeof present === 'boolean'))
  const removedMockHotspot = report.git.hotspots.find(
    ({ path }) => path === 'frontend/src/portal/data/mock-portal-data.ts',
  )
  assert.equal(removedMockHotspot?.present, false)
})

test('returns a failure when the observed routes drift from the selected manifest', () => {
  const fixtureRoot = mkdtempSync(join(tmpdir(), 'safe-route-manifest-'))
  const manifestPath = join(fixtureRoot, 'routes.json')
  writeFileSync(manifestPath, `${JSON.stringify(['/'])}\n`)

  try {
    const result = spawnSync(
      process.execPath,
      ['scripts/reconnaissance.mjs', '--route-manifest', manifestPath],
      { cwd: process.cwd(), encoding: 'utf8' },
    )

    assert.equal(result.status, 1)
    const report = JSON.parse(result.stdout)
    assert.ok(report.frontend.routeManifest.undocumentedRoutes.includes('/login'))
  } finally {
    rmSync(fixtureRoot, { recursive: true, force: true })
  }
})

test('rejects an incomplete repository root instead of emitting a misleading report', () => {
  const incompleteRoot = mkdtempSync(join(tmpdir(), 'safe-reconnaissance-'))

  try {
    const result = spawnSync(
      process.execPath,
      ['scripts/reconnaissance.mjs', '--root', incompleteRoot],
      { cwd: process.cwd(), encoding: 'utf8' },
    )

    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /frontend[\\/]package\.json/u)
  } finally {
    rmSync(incompleteRoot, { recursive: true, force: true })
  }
})
