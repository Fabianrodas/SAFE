import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile, mkdir, rename } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url))
const FRONTEND_ROOT = path.resolve(SCRIPT_DIRECTORY, '..')
const BACKEND_EXPORTER = path.resolve(FRONTEND_ROOT, '../backend/scripts/export_openapi.py')

export function parseArguments(args) {
  let mode = 'generate'
  let sawCheck = false

  for (const argument of args) {
    if (argument !== '--check') {
      throw new Error(`Unknown argument: ${argument}`)
    }
    if (sawCheck) {
      throw new Error('Duplicate argument: --check')
    }
    sawCheck = true
    mode = 'check'
  }

  return { mode }
}

export function resolveArtifactPaths(frontendRoot = FRONTEND_ROOT) {
  const generatedDirectory = path.join(frontendRoot, 'src', 'api', 'generated')
  return {
    schema: path.join(generatedDirectory, 'openapi.json'),
    types: path.join(generatedDirectory, 'schema.d.ts'),
  }
}

export async function checkArtifactDrift(expectedPaths, generatedPaths) {
  const [expectedSchema, expectedTypes, generatedSchema, generatedTypes] = await Promise.all([
    readArtifact(expectedPaths.schema),
    readArtifact(expectedPaths.types),
    readArtifact(generatedPaths.schema),
    readArtifact(generatedPaths.types),
  ])
  const drift = []
  if (!expectedSchema || !generatedSchema || !expectedSchema.equals(generatedSchema)) {
    drift.push('schema')
  }
  if (!expectedTypes || !generatedTypes || !expectedTypes.equals(generatedTypes)) {
    drift.push('types')
  }
  return drift
}

async function readArtifact(filePath) {
  try {
    return await readFile(filePath)
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined
    throw error
  }
}

async function replaceGeneratedDirectory(stagingDirectory, generatedDirectory, renameImpl = rename) {
  const parentDirectory = path.dirname(generatedDirectory)
  const backupDirectory = path.join(parentDirectory, `.generated-backup-${process.pid}-${Date.now()}`)
  let movedPreviousDirectory = false

  try {
    await renameImpl(generatedDirectory, backupDirectory)
    movedPreviousDirectory = true
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }

  try {
    await renameImpl(stagingDirectory, generatedDirectory)
  } catch (replacementError) {
    if (movedPreviousDirectory) {
      try {
        await renameImpl(backupDirectory, generatedDirectory)
      } catch (rollbackError) {
        throw new AggregateError(
          [replacementError, rollbackError],
          'OpenAPI artifact replacement failed and the previous generated directory could not be restored.',
        )
      }
    }
    throw replacementError
  }

  if (movedPreviousDirectory) {
    await rm(backupDirectory, { recursive: true, force: true })
  }
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options })
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`${command} failed${signal ? ` with signal ${signal}` : ` with exit code ${code}`}`))
    })
  })
}

async function exportSchema(schemaPath, frontendRoot) {
  const configuredPython = process.env.SAFE_BACKEND_PYTHON?.trim()
  const localPython = path.resolve(
    frontendRoot,
    process.platform === 'win32'
      ? '../backend/.venv/Scripts/python.exe'
      : '../backend/.venv/bin/python',
  )
  const pythonCandidates = configuredPython
    ? [configuredPython]
    : [localPython, 'python3', 'python']

  let lastSpawnError
  for (const python of pythonCandidates) {
    try {
      await run(python, [BACKEND_EXPORTER, '--output', schemaPath], { cwd: frontendRoot })
      return
    } catch (error) {
      if (error?.code === 'ENOENT' && !configuredPython) {
        lastSpawnError = error
        continue
      }
      throw error
    }
  }
  throw new Error(`Unable to find Python to export OpenAPI: ${lastSpawnError?.message ?? 'no interpreter available'}`)
}

async function generateTypes(schemaPath, typesPath, frontendRoot) {
  const generatorCli = path.join(frontendRoot, 'node_modules', 'openapi-typescript', 'bin', 'cli.js')
  await run(process.execPath, [generatorCli, schemaPath, '--output', typesPath], { cwd: frontendRoot })
}

export async function generateOpenApi({
  mode = 'generate',
  frontendRoot = FRONTEND_ROOT,
  expectedPaths,
  exportSchemaImpl = exportSchema,
  generateTypesImpl = generateTypes,
  renameImpl = rename,
} = {}) {
  const artifacts = expectedPaths ?? resolveArtifactPaths(frontendRoot)
  const generatedDirectory = path.dirname(artifacts.schema)
  const temporaryDirectory = mode === 'check'
    ? await createSiblingStagingDirectory(generatedDirectory, '.generated-check-')
    : await createSiblingStagingDirectory(generatedDirectory)
  const generatedPaths = {
    schema: path.join(temporaryDirectory, 'openapi.json'),
    types: path.join(temporaryDirectory, 'schema.d.ts'),
  }

  try {
    await exportSchemaImpl(generatedPaths.schema, frontendRoot)
    await generateTypesImpl(generatedPaths.schema, generatedPaths.types, frontendRoot)

    if (mode === 'check') {
      const drift = await checkArtifactDrift(artifacts, generatedPaths)
      if (drift.length > 0) {
        throw new Error(`OpenAPI artifacts are out of date: ${drift.join(' and ')}. Run npm run api:generate.`)
      }
      console.log('OpenAPI artifacts are up to date.')
      return
    }

    await replaceGeneratedDirectory(temporaryDirectory, generatedDirectory, renameImpl)
    console.log('Generated OpenAPI schema and TypeScript types.')
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}

async function createSiblingStagingDirectory(generatedDirectory, prefix = '.generated-stage-') {
  await mkdir(path.dirname(generatedDirectory), { recursive: true })
  return mkdtemp(path.join(path.dirname(generatedDirectory), prefix))
}

async function main(args = process.argv.slice(2)) {
  try {
    const { mode } = parseArguments(args)
    await generateOpenApi({ mode })
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main()
}
