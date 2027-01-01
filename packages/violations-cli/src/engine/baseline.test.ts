import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const CLI_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'cli.js')

// Local rule flagging every line that contains "BAD".
const RULE = `import { readFile } from 'node:fs/promises'
export const rule = {
  id: 'local/no-bad', tags: 'shared', defaultScope: ['src/**'], defaultSeverity: 'error',
  async check(files) {
    const out = []
    for (const file of files) {
      (await readFile(file, 'utf8')).split('\\n').forEach((text, i) => { if (text.includes('BAD')) out.push({ file, line: i + 1, message: 'bad line' }) })
    }
    return out
  },
}
`

// A repository whose committed state has one finding in src/a.txt.
function withRepo(fn: (dir: string, check: (...args: string[]) => { code: number | null; output: string }) => void): void {
	const dir = mkdtempSync(join(tmpdir(), 'violations-baseline-'))
	try {
		const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, stdio: 'pipe', windowsHide: true })
		mkdirSync(join(dir, '.violations', 'rules'), { recursive: true })
		mkdirSync(join(dir, 'src'))
		// Only the local rule: every library rule is irrelevant here.
		writeFileSync(join(dir, '.violations', 'config.js'), 'export default { projectTags: [], rules: {} }\n')
		writeFileSync(join(dir, '.violations', 'rules', 'no-bad.js'), RULE)
		writeFileSync(join(dir, 'package.json'), '{ "type": "module" }\n')
		writeFileSync(join(dir, '.gitignore'), '.violations/.cache/\n.violations/.reports/\nsrc/ignored.txt\n')
		writeFileSync(join(dir, 'src', 'a.txt'), 'one\nBAD old\n')
		git('init', '-q')
		git('add', '-A')
		git('commit', '-q', '-m', 'base')
		const check = (...args: string[]) => {
			const result = spawnSync(process.execPath, [CLI_PATH, 'check', ...args], { cwd: dir, encoding: 'utf8', windowsHide: true, env: { ...process.env, VIOLATIONS_CONFIG_DIR: join(dir, '.violations', '.cache', 'cfg') } })
			return { code: result.status, output: result.stdout + result.stderr }
		}
		fn(dir, check)
	} finally {
		rmSync(dir, { recursive: true, force: true })
	}
}

describe('violations check --base', () => {
	it('tolerates the base finding, even when its line shifted or the file was renamed', () => {
		withRepo((dir, check) => {
			writeFileSync(join(dir, 'src', 'a.txt'), 'zero\none\nBAD old\n')
			assert.equal(check('--base', 'HEAD').code, 0, check('--base', 'HEAD').output)
			renameSync(join(dir, 'src', 'a.txt'), join(dir, 'src', 'b.txt'))
			execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'pipe', windowsHide: true })
			const renamed = check('--base', 'HEAD')
			assert.equal(renamed.code, 0, renamed.output)
		})
	})

	it('reports only the new findings, including an untracked file and a copy of the old line', () => {
		withRepo((dir, check) => {
			writeFileSync(join(dir, 'src', 'a.txt'), 'one\nBAD old\nBAD old\n')
			writeFileSync(join(dir, 'src', 'new.txt'), 'BAD new\n')
			writeFileSync(join(dir, 'src', 'ignored.txt'), 'BAD ignored\n')
			const result = check('--base', 'HEAD', '--json')
			assert.equal(result.code, 2, result.output)
			assert.match(result.output, /new\.txt/)
			assert.match(result.output, /a\.txt","line":3/)
			assert.doesNotMatch(result.output, /ignored\.txt/)
		})
	})

	it('lets the base resolve installed packages and leaves node_modules intact', () => {
		withRepo((dir, check) => {
			mkdirSync(join(dir, 'node_modules', 'dep'), { recursive: true })
			writeFileSync(join(dir, 'node_modules', 'dep', 'marker'), 'x')
			writeFileSync(join(dir, '.gitignore'), 'node_modules/\n.violations/.cache/\n.violations/.reports/\n')
			// An empty test file satisfies violations-meta/no-rule-without-test.
			writeFileSync(join(dir, '.violations', 'rules', 'needs-dep.test.js'), '')
			// Finds only where the installed package resolves: a base without it would make the head finding "new".
			writeFileSync(join(dir, '.violations', 'rules', 'needs-dep.js'), `import { existsSync } from 'node:fs'
export const rule = {
  id: 'local/needs-dep', tags: 'shared', defaultScope: ['src/**'], defaultSeverity: 'error',
  async check(files) { return existsSync('node_modules/dep/marker') ? files.map((file) => ({ file, line: 1, message: 'found' })) : [] },
}
`)
			const result = check('--base', 'HEAD')
			assert.equal(result.code, 0, result.output)
			assert.ok(existsSync(join(dir, 'node_modules', 'dep', 'marker')))
		})
	})

	it('check --staged scans the staged files only, and nothing when nothing is staged', () => {
		withRepo((dir, check) => {
			const nothing = check('--staged')
			assert.equal(nothing.code, 0, nothing.output)
			assert.match(nothing.output, /0 files checked/)
			writeFileSync(join(dir, 'src', 'staged.txt'), 'BAD staged\n')
			writeFileSync(join(dir, 'src', 'unstaged.txt'), 'BAD unstaged\n')
			execFileSync('git', ['add', 'src/staged.txt'], { cwd: dir, stdio: 'pipe', windowsHide: true })
			const result = check('--staged')
			assert.equal(result.code, 1, result.output)
			assert.match(result.output, /staged\.txt/)
			assert.doesNotMatch(result.output, /unstaged\.txt|src\/a\.txt/)
		})
	})

	it('fails the check when a rule crashes, naming the rule and the way out', () => {
		withRepo((dir, check) => {
			writeFileSync(join(dir, '.violations', 'rules', 'boom.js'), `export const rule = {
  id: 'local/boom', tags: 'shared', defaultScope: ['src/**'], defaultSeverity: 'info',
  async check() { throw new Error('kaboom') },
}
`)
			const result = check('--json')
			assert.equal(result.code, 1, result.output)
			assert.match(result.output, /local\/boom: Error: kaboom/)
			assert.match(result.output, /\$severity: false/)
		})
	})

	it('fails with an actionable message on an unknown ref, and rejects --files', () => {
		withRepo((_dir, check) => {
			const unknown = check('--base', 'origin/nope')
			assert.equal(unknown.code, 1)
			assert.match(unknown.output, /"origin\/nope" does not exist.*git fetch origin/)
			const combined = check('--base', 'HEAD', '--files', 'src/a.txt')
			assert.equal(combined.code, 1)
			assert.match(combined.output, /cannot be combined/)
		})
	})
})
