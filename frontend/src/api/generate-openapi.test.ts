import { afterEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
const generatorModulePath: string = ['..', '..', 'scripts', 'generate-openapi.mjs'].join('/')
const { generateOpenApi, parseArguments, resolveArtifactPaths } = await import(generatorModulePath)

const temporaryDirectories: string[] = []

async function createTempDirectory(parent = os.tmpdir()) {
  const directory = await mkdtemp(path.join(parent, 'safe-openapi-test-'))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

describe('OpenAPI generator helpers', () => {
  it('accepts generate and check modes and rejects unknown arguments', () => {
    expect(parseArguments([])).toEqual({ mode: 'generate' })
    expect(parseArguments(['--check'])).toEqual({ mode: 'check' })
    expect(() => parseArguments(['--wat'])).toThrow(/unknown argument/i)
    expect(() => parseArguments(['--check', '--check'])).toThrow(/duplicate/i)
  })

  it('resolves outputs to the checked-in generated contract directory', () => {
    const paths = resolveArtifactPaths('/repo/frontend')

    expect(paths.schema).toBe(path.join('/repo/frontend', 'src', 'api', 'generated', 'openapi.json'))
    expect(paths.types).toBe(path.join('/repo/frontend', 'src', 'api', 'generated', 'schema.d.ts'))
  })

  it('detects byte drift without modifying the expected fixture files', async () => {
    const directory = await createTempDirectory()
    const expectedSchemaPath = path.join(directory, 'openapi.json')
    const expectedTypesPath = path.join(directory, 'schema.d.ts')
    const expectedSchema = Buffer.from('{"openapi":"3.1.0"}\n')
    const expectedTypes = Buffer.from('export interface paths {}\n')
    await Promise.all([
      writeFile(expectedSchemaPath, expectedSchema),
      writeFile(expectedTypesPath, expectedTypes),
    ])

    const expectedPaths = { schema: expectedSchemaPath, types: expectedTypesPath }
    await expect(generateOpenApi({
      mode: 'check',
      frontendRoot: directory,
      expectedPaths,
      exportSchemaImpl: (schemaPath: string) => writeFile(schemaPath, expectedSchema),
      generateTypesImpl: (_schemaPath: string, typesPath: string) => writeFile(
        typesPath,
        Buffer.from('export interface paths { "/changed": unknown }\n'),
      ),
    })).rejects.toThrow(/out of date: types/i)

    expect(await readFile(expectedSchemaPath)).toEqual(expectedSchema)
    expect(await readFile(expectedTypesPath)).toEqual(expectedTypes)
  })

  it('stages check artifacts beside the generated directory for Windows-safe output paths', async () => {
    const directory = await createTempDirectory(process.cwd())
    const generatedDirectory = path.join(directory, 'src', 'api', 'generated')
    await mkdir(generatedDirectory, { recursive: true })
    const expectedPaths = {
      schema: path.join(generatedDirectory, 'openapi.json'),
      types: path.join(generatedDirectory, 'schema.d.ts'),
    }
    const expectedSchema = Buffer.from('{"openapi":"3.1.0"}\\n')
    const expectedTypes = Buffer.from('export interface paths {}\\n')
    await Promise.all([
      writeFile(expectedPaths.schema, expectedSchema),
      writeFile(expectedPaths.types, expectedTypes),
    ])

    let generatedTypesPath = ''
    await generateOpenApi({
      mode: 'check',
      frontendRoot: directory,
      expectedPaths,
      exportSchemaImpl: (schemaPath: string) => writeFile(schemaPath, expectedSchema),
      generateTypesImpl: async (_schemaPath: string, typesPath: string) => {
        generatedTypesPath = typesPath
        await writeFile(typesPath, expectedTypes)
      },
    })

    expect(path.dirname(path.dirname(generatedTypesPath))).toBe(
      path.dirname(path.dirname(expectedPaths.schema)),
    )
  })

  it('restores the previous schema and types if staged directory replacement fails', async () => {
    const directory = await createTempDirectory()
    const generatedDirectory = path.join(directory, 'generated')
    const expectedPaths = {
      schema: path.join(generatedDirectory, 'openapi.json'),
      types: path.join(generatedDirectory, 'schema.d.ts'),
    }
    const originalSchema = Buffer.from('{"openapi":"3.0.0"}\n')
    const originalTypes = Buffer.from('export interface paths { "/old": unknown }\n')
    await mkdir(generatedDirectory)
    await Promise.all([
      writeFile(expectedPaths.schema, originalSchema),
      writeFile(expectedPaths.types, originalTypes),
    ])

    const replacementError = new Error('injected stage replacement failure')
    const stagedDirectory = path.dirname(expectedPaths.schema)
    const injectedRename = async (source: string, destination: string) => {
      if (source.includes('.generated-stage-') && destination === stagedDirectory) {
        throw replacementError
      }
      await rename(source, destination)
    }

    await expect(generateOpenApi({
      mode: 'generate',
      frontendRoot: directory,
      expectedPaths,
      exportSchemaImpl: (schemaPath: string) => writeFile(schemaPath, Buffer.from('{"openapi":"3.1.0"}\n')),
      generateTypesImpl: (_schemaPath: string, typesPath: string) => writeFile(
        typesPath,
        Buffer.from('export interface paths { "/new": unknown }\n'),
      ),
      renameImpl: injectedRename,
    })).rejects.toThrow(replacementError)

    expect(await readFile(expectedPaths.schema)).toEqual(originalSchema)
    expect(await readFile(expectedPaths.types)).toEqual(originalTypes)
  })
})
