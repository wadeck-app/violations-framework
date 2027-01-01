import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import type { RuleResult, Violation } from '@wadeck-app/violations-rules'

export type BaseTree = {
	/** The project as it is at the base ref, exported to a temporary folder. */
	root: string
	/** Head relative path -> base relative path, for files renamed since the base. */
	renames: Map<string, string>
	cleanup: () => void
}

const slash = (path: string): string => path.split('\\').join('/')

function git(cwd: string, args: string[], env: NodeJS.ProcessEnv = process.env): string {
	return execFileSync('git', ['-c', 'core.quotepath=off', ...args], {
		cwd,
		env,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe'],
		windowsHide: true,
		maxBuffer: 64 * 1024 * 1024,
	})
}

function gitOrUndefined(cwd: string, args: string[]): string | undefined {
	try {
		return git(cwd, args)
	} catch {
		return undefined
	}
}

// The export holds tracked files only. Rules that resolve installed packages need node_modules, so each one of the
// project is linked (junction on Windows, no privilege needed) next to the same folder of the export.
function linkNodeModules(sourceDir: string, exportDir: string, links: string[]): void {
	for (const entry of readdirSync(exportDir, { withFileTypes: true })) {
		if (entry.isDirectory() && entry.name !== 'node_modules') {
			linkNodeModules(join(sourceDir, entry.name), join(exportDir, entry.name), links)
		}
	}
	const source = join(sourceDir, 'node_modules')
	const link = join(exportDir, 'node_modules')
	if (existsSync(source) && !existsSync(link)) {
		symlinkSync(source, link, 'junction')
		links.push(link)
	}
}

/**
 * Exports the base ref into a temporary folder through a private index: the repository, its index and its
 * worktree are not touched and no hook runs.
 */
export function exportBaseTree(projectRoot: string, ref: string): BaseTree {
	const toplevel = gitOrUndefined(projectRoot, ['rev-parse', '--show-toplevel'])?.trim()
	if (!toplevel) {
		throw new Error(`--base needs a git repository, and ${projectRoot} is not in one (or git is not installed).`)
	}
	const commit = gitOrUndefined(projectRoot, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])?.trim()
	if (!commit) {
		throw new Error(
			`--base: ref "${ref}" does not exist in this repository. Check the name, or fetch it first ` +
			'(git fetch origin <branch>, then --base origin/<branch>). In CI, check out with the full history (fetch-depth: 0).'
		)
	}
	// Path of the project inside the repository, '' at the top, 'sub/dir/' below it.
	const prefix = git(projectRoot, ['rev-parse', '--show-prefix']).trim()

	const temp = realpathSync(mkdtempSync(join(tmpdir(), 'violations-base-')))
	const links: string[] = []
	const cleanup = (): void => {
		// The links go first, so that the recursive delete can never reach the project's node_modules.
		for (const link of links.splice(0)) {
			unlinkSync(link)
		}
		rmSync(temp, { recursive: true, force: true })
	}
	try {
		// Same folder name as the repository: some rules match on it (app-module-<name>).
		const checkout = join(temp, basename(toplevel))
		mkdirSync(checkout)
		const env = { ...process.env, GIT_INDEX_FILE: join(temp, 'index') }
		git(toplevel, ['read-tree', commit], env)
		git(toplevel, ['checkout-index', '--all', `--prefix=${slash(checkout)}/`], env)
		const root = join(checkout, prefix)
		mkdirSync(root, { recursive: true })
		linkNodeModules(toplevel, checkout, links)

		const renames = new Map<string, string>()
		const fields = git(projectRoot, ['diff', '--name-status', '--find-renames', '--relative', '-z', commit]).split('\0')
		for (let i = 0; i < fields.length - 1; ) {
			if (fields[i]!.startsWith('R')) {
				renames.set(fields[i + 2]!, fields[i + 1]!)
				i += 3
			} else {
				i += 2
			}
		}
		return { root: slash(root), renames, cleanup }
	} catch (err) {
		cleanup()
		throw err
	}
}

function relativeTo(root: string, file: string): string {
	const path = slash(file)
	const prefix = slash(root).replace(/\/$/, '') + '/'
	const inside = process.platform === 'win32' ? path.toLowerCase().startsWith(prefix.toLowerCase()) : path.startsWith(prefix)
	return inside ? path.slice(prefix.length) : path
}

// Files git ignores cannot be added by a merge, and they are absent from the base export.
function ignoredFiles(projectRoot: string, paths: string[]): Set<string> {
	if (paths.length === 0) {
		return new Set()
	}
	try {
		const out = execFileSync('git', ['check-ignore', '--stdin', '-z'], {
			cwd: projectRoot,
			input: paths.join('\0'),
			encoding: 'utf8',
			stdio: ['pipe', 'pipe', 'pipe'],
			windowsHide: true,
		})
		return new Set(out.split('\0').filter(Boolean))
	} catch (err) {
		// Exit 1 means "none is ignored"; anything else is a real failure.
		if ((err as { status?: number }).status === 1) {
			return new Set()
		}
		throw err
	}
}

/**
 * Identity of a finding that survives unrelated edits: rule, file, message without roots and numbers, and the
 * text of the offending line (not its number). Line 1 is also where whole-file findings are anchored, so its text
 * is left out.
 */
function keyReader(root: string): (ruleId: string, violation: Violation, relativePath: string) => string {
	const cache = new Map<string, string[]>()
	const rootPath = slash(root).replace(/\/$/, '')
	return (ruleId, violation, relativePath) => {
		let text = ''
		if (violation.line !== undefined && violation.line > 1) {
			let lines = cache.get(violation.file)
			if (!lines) {
				try {
					lines = readFileSync(violation.file, 'utf8').split('\n')
				} catch {
					// A finding on a folder has no line text.
					lines = []
				}
				cache.set(violation.file, lines)
			}
			text = (lines[violation.line - 1] ?? '').trim()
		}
		const message = slash(violation.message).split(rootPath).join('<root>').replace(/\d+/g, '#')
		return JSON.stringify([ruleId, relativePath, message, text])
	}
}

/** The head results reduced to the findings the base does not have. */
export function onlyNewFindings(head: RuleResult[], base: RuleResult[], headRoot: string, tree: BaseTree): RuleResult[] {
	const headKey = keyReader(headRoot)
	const baseKey = keyReader(tree.root)

	// Key -> line numbers of the base findings not matched yet.
	const known = new Map<string, number[]>()
	for (const result of base) {
		for (const violation of result.violations) {
			const key = baseKey(result.ruleId, violation, relativeTo(tree.root, violation.file))
			known.set(key, [...(known.get(key) ?? []), violation.line ?? 0])
		}
	}

	const ignored = ignoredFiles(headRoot, [...new Set(head.flatMap((r) => r.violations.map((v) => relativeTo(headRoot, v.file))))].filter(Boolean))

	return head.map((result) => {
		const violations = result.violations.filter((violation) => {
			const path = relativeTo(headRoot, violation.file)
			if (ignored.has(path)) {
				return false
			}
			const lines = known.get(headKey(result.ruleId, violation, tree.renames.get(path) ?? path))
			if (!lines || lines.length === 0) {
				return true
			}
			// Consume the closest one, so that a duplicated line reports the copy, not the original.
			const line = violation.line ?? 0
			let closest = 0
			for (let i = 1; i < lines.length; i++) {
				if (Math.abs(lines[i]! - line) < Math.abs(lines[closest]! - line)) {
					closest = i
				}
			}
			lines.splice(closest, 1)
			return false
		})
		return { ...result, violations, counts: { ...result.counts, violations: violations.length } }
	})
}
