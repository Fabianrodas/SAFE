import { expect, it } from 'vitest'

it('can load the OpenAPI generator as a module inside the test runtime', async () => {
  // The generator is a Node.js script; it intentionally has no TypeScript declaration.
  // @ts-expect-error Imported at runtime to catch an invalid shebang before the CLI runs.
  const generator = await import('../../scripts/generate-openapi.mjs')
  expect(generator.generateOpenApi).toEqual(expect.any(Function))
})
