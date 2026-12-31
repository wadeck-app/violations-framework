import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { rule } from './test-workers-capped.js'

// Checks <root>/pkg/package.json in a throwaway repository holding the given files.
async function run(script: string, files: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'violations-test-workers-'))
  try {
    await mkdir(join(dir, '.git'))
    await mkdir(join(dir, 'pkg'))
    for (const [name, content] of Object.entries(files)) {
      await writeFile(join(dir, name), content)
    }
    const manifest = join(dir, 'pkg', 'package.json')
    await writeFile(manifest, JSON.stringify({ scripts: { test: script } }, null, 2))
    return await rule.check([manifest], {})
  } finally {
    await rm(dir, { recursive: true })
  }
}

const CAPPED = 'export default { test: { maxWorkers: process.env.CI ? undefined : 2 } }\n'

describe('shared/test-workers-capped', () => {
  it('flags vitest without any config and gives the fix', async () => {
    const violations = await run('vitest run')
    assert.equal(violations.length, 1)
    assert.equal(violations[0]!.line, 3)
    assert.match(violations[0]!.message, /maxWorkers: process\.env\.CI \? undefined : 2/)
  })

  it('flags a config that does not cap (comment or undefined only)', async () => {
    assert.equal((await run('vitest run', { 'pkg/vitest.config.ts': '// maxWorkers: 2\nexport default {}\n' })).length, 1)
    assert.equal((await run('vitest', { 'pkg/vitest.config.ts': 'export default { test: { maxWorkers: undefined } }\n' })).length, 1)
  })

  it('accepts a cap in the package config, a parent config, an imported preset or the command', async () => {
    assert.equal((await run('vitest run', { 'pkg/vitest.config.ts': CAPPED })).length, 0)
    assert.equal((await run('vitest run', { 'vitest.config.ts': CAPPED })).length, 0)
    assert.equal((await run('vitest run', { 'preset.ts': CAPPED, 'pkg/vitest.config.ts': "import base from '../preset.js'\nexport default base\n" })).length, 0)
    assert.equal((await run('vitest run --config other.ts', { 'pkg/other.ts': CAPPED })).length, 0)
    assert.equal((await run('vitest run --maxWorkers=2')).length, 0)
  })

  it('checks node --test, jest and playwright', async () => {
    assert.equal((await run('tsc && node --test dist/**/*.test.js')).length, 1)
    assert.equal((await run('node --test --test-concurrency=4 dist/**/*.test.js')).length, 0)
    assert.equal((await run('jest')).length, 1)
    assert.equal((await run('jest --runInBand')).length, 0)
    assert.equal((await run('playwright test')).length, 1)
    assert.equal((await run('playwright test --workers=2')).length, 0)
  })

  it('ignores scripts that run no test runner', async () => {
    assert.equal((await run('tsc && eslint . && npm test --workspaces')).length, 0)
    assert.equal((await run('playwright install')).length, 0)
  })
})
