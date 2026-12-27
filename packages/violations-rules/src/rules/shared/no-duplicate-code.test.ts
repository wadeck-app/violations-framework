import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { rule } from './no-duplicate-code.js'

function body(n: number, tag = 'a'): string {
  return Array.from({ length: n }, (_, i) => `export const ${tag}${i} = compute${tag}(${i}, 'value-${i}')`).join('\n') + '\n'
}

async function withDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'violations-no-duplicate-code-'))
  try {
    await fn(dir)
  } finally {
    await rm(dir, { recursive: true })
  }
}

async function write(dir: string, rel: string, content: string): Promise<string> {
  const path = join(dir, rel)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, content)
  return path
}

describe('shared/no-duplicate-code', () => {
  it('flags an identical copy in another package, naming the original', async () => {
    await withDir(async (dir) => {
      const a = await write(dir, 'pkg-a/src/util.ts', body(30))
      const b = await write(dir, 'pkg-b/src/util.ts', '// copy\n' + body(30))
      const violations = await rule.check([a, b], {})
      assert.equal(violations.length, 1)
      assert.equal(violations[0]!.file, b)
      assert.match(violations[0]!.message, /Identical to .*pkg-a/)
      assert.match(violations[0]!.message, /Fix:/)
    })
  })

  it('flags a near-duplicate above the similarity threshold', async () => {
    await withDir(async (dir) => {
      const a = await write(dir, 'pkg-a/x.ts', body(40))
      const b = await write(dir, 'pkg-b/x.ts', body(40) + body(3, 'extra'))
      const violations = await rule.check([a, b], {})
      assert.equal(violations.length, 1)
      assert.match(violations[0]!.message, /Near-duplicate of/)
    })
  })

  it('does not flag unrelated files', async () => {
    await withDir(async (dir) => {
      const a = await write(dir, 'a.ts', body(40, 'alpha'))
      const b = await write(dir, 'b.ts', body(40, 'beta'))
      assert.equal((await rule.check([a, b], {})).length, 0)
    })
  })

  it('ignores files shorter than minLines', async () => {
    await withDir(async (dir) => {
      const a = await write(dir, 'a.ts', body(5))
      const b = await write(dir, 'b.ts', body(5))
      assert.equal((await rule.check([a, b], {})).length, 0)
    })
  })

  it('ignores tests, declaration files and generated code', async () => {
    await withDir(async (dir) => {
      const files = [
        await write(dir, 'a.test.ts', body(30)),
        await write(dir, 'b.test.ts', body(30)),
        await write(dir, 'a.d.ts', body(30)),
        await write(dir, 'b.d.ts', body(30)),
        await write(dir, 'generated/a.ts', body(30)),
        await write(dir, 'generated/b.ts', body(30)),
      ]
      assert.equal((await rule.check(files, {})).length, 0)
    })
  })
})
