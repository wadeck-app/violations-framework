#!/usr/bin/env node
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { existsSync, realpathSync } from 'node:fs'
import { execFileSync, spawn } from 'node:child_process'
import { join, dirname, resolve, extname, basename } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { UpdateManager } from '@wadeck-app/shared-cli'
import { ConfigDir } from '@wadeck-app/shared-cli/ConfigDir'
import { logCliInvocation } from '@wadeck-app/shared-cli/CliLogger'
import { cliLogsCommand, cliVersionCommand, cliUpdateCommand, warnUnknownArgs } from '@wadeck-app/shared-cli/CliMetaCommands'
import { readChannelFromConfig } from '@wadeck-app/shared-cli/ChannelConfig'
import { loadUserConfig } from './config.js'
import { VERSION } from './version.js'
import { isReleaseVersion, devBuildRefusalMessage } from '@wadeck-app/shared-cli/ReleaseVersion'
import { run } from './engine/runner.js'
import { exportBaseTree, onlyNewFindings } from './engine/baseline.js'
import { writeReports } from './reporting/report.js'
import { compileIfNeeded, typeCheck } from './engine/compiler.js'
import { selfCheck } from './selfCheck.js'
import type { RuleResult, Severity, ViolationsConfig } from '@wadeck-app/violations-rules'
import { buildReport, exitCodeFor, FAIL_ON_VALUES, isSeverity } from './reporting/check-report.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

// ---------------------------------------------------------------------------
// Help constants
// ---------------------------------------------------------------------------

const RULES_GROUP_HELP = `violations rules - manage violation rules

Usage:
  violations rules list [--tag <tag>]
  violations rules info <id>
  violations rules create <name> --lang ts|js
`

const CONFIG_GROUP_HELP = `violations config - manage project configuration

Usage:
  violations config validate
`

const CACHE_GROUP_HELP = `violations cache - manage compilation cache

Usage:
  violations cache clear
`

const CLI_GROUP_HELP = `violations cli - CLI tooling commands

Usage:
  violations cli self-check
  violations cli update
  violations cli logs [-f/--follow]
`

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function printUsage(): void {
	console.log(`violations v${VERSION} - code quality rule runner

Concepts:
  rule      A named check (TypeScript or JS) that scans source files for issues
            Rules come from @wadeck-app/violations-rules or local .violations/rules/
  config    .violations/config.ts in cwd - defines which rules are enabled and their options
            If absent, check runs with auto-detected defaults (warns on stderr)
  check     Runs enabled rules; exit code equals the number of error/warning findings
            (info findings never fail the run unless --fail-on info)

Usage:
  violations check [--staged] [--files <path> [<path> ...]] [--json] [--fail-on <severity>]
  violations check --base <ref> [--json] [--fail-on <severity>]
                              Scan files against all enabled rules
                              --base:   report only the findings that <ref> does not have
                                        (the gate for a merge: "--base origin/main"). The
                                        current config and rules are applied to both sides.
                                        A finding is the same one when rule, file (renames
                                        followed), message and the text of its line match,
                                        so shifted lines are not new; editing the offending
                                        line makes it new. Git-ignored files are left out.
                                        Exit code = number of new findings, with or without
                                        --json (--fail-on works as usual, default warning).
                                        Not combinable with --files or --staged.
                              --staged: only git-staged files (git diff --cached), read
                                        from the working tree; nothing staged checks nothing
                              --files:  file paths to check - comma-separated
                                        ("a,b"), space-separated ("a" "b"), or
                                        repeated (--files a --files b). Relative
                                        paths resolve against the project root.
                                        Any path that does not exist errors out
                                        instead of silently checking 0 files.
                              --json:   print one JSON object on stdout instead of text:
                                        { findings: [{ file, line, ruleId, severity,
                                        message }], errors, warnings, infos }.
                                        Exits 0 whenever the run completed, whatever
                                        the findings; gate with --fail-on.
                              --fail-on <error|warning|info>: exit with the number of
                                        findings at that severity or worse (max 254).
                                        Default: "warning" without --json (errors and
                                        warnings gate, infos do not), none with --json.

  violations test [--rule <id>] [--local]
                              Run rule unit tests
                              --rule:  run tests for a single rule by id
                              --local: only run tests in .violations/rules/ (skip package rules)

  violations rules list [--tag <tag>] [--json]
                              List available rules from the registry
  violations rules info <id>  Show rule id, tag, severity, and default scope
  violations rules create <name> --lang ts|js
                              Scaffold .violations/rules/<name>.{ts,js} + test file

  violations config validate  Type-check and validate .violations/config.ts
  violations cache clear      Delete .violations/.cache/ (forces recompile on next run)

  violations cli self-check   Validate installation and bundle integrity
  violations update           Run a foreground update to the latest published version
  violations cli update       Same as "violations update"
  violations cli logs [--follow]
                              Print (or tail) today's invocation log

Check output format (one line per violation):
  <file>:<line>  <message>  [<ruleId>]
  e.g.  src/foo.ts:12  Unsafe cast  [no-unsafe-type-cast]
  Summary: "N violations (X errors, Y warnings, Z info)" or "[ok] 0 violations"

Exit codes:
  0   ok (no gating findings; always 0 with --json unless --fail-on is given)
  1   error (config/runtime failure, or a rule that crashed) - also what exactly 1 gating finding returns,
      so with --json read the JSON on stdout (printed only when the run completed)
  N   number of gating findings found by check (min 1, max 254)

Environment variables:
  VIOLATIONS_CONFIG_DIR   Override config directory (default: ~/.config/violations)
  CLI_SELF_CHECK_QUIET    Set to 1 to suppress [ok] lines in cli self-check
`)
}

function getProjectRoot(): string {
	return process.cwd()
}

function getDotViolationsDir(projectRoot: string): string {
	return join(projectRoot, '.violations')
}

async function getPackageVersion(): Promise<string> {
	try {
		const pkgPath = join(__dirname, '..', 'package.json')
		const raw = await readFile(pkgPath, 'utf8')
		const pkg = JSON.parse(raw) as { version: string }
		return pkg.version
	} catch {
		return '0.0.0'
	}
}

// ---------------------------------------------------------------------------
// `violations check`
// ---------------------------------------------------------------------------

function formatViolations(results: RuleResult[]): { lines: string[]; errors: number; warnings: number } {
	const lines: string[] = []
	let errors = 0
	let warnings = 0

	for (const result of results) {
		for (const v of result.violations) {
			const loc = v.line ? `${v.file}:${v.line}` : v.file
			lines.push(`${loc}  ${v.message}  [${result.ruleId}]`)
			if (result.severity === 'error') {
			  errors++;
			}
			else if (result.severity === 'warning') {
			  warnings++;
			}
		}
	}

	return { lines, errors, warnings }
}



async function buildDefaultConfig(projectRoot: string): Promise<ViolationsConfig> {
	const { readdir } = await import('node:fs/promises')

	const hasFileWithExt = async (dir: string, ext: string): Promise<boolean> => {
		try {
			const entries = await readdir(dir, { withFileTypes: true })
			return entries.some(e => e.isFile() && e.name.endsWith(ext) && !e.name.endsWith('.d.ts'))
		} catch {
			return false
		}
	}

	const srcDir = join(projectRoot, 'src')
	const [hasTsInSrc, hasTsInRoot, hasTsxInSrc, hasTsxInRoot] = await Promise.all([
		hasFileWithExt(srcDir, '.ts'),
		hasFileWithExt(projectRoot, '.ts'),
		hasFileWithExt(srcDir, '.tsx'),
		hasFileWithExt(projectRoot, '.tsx'),
	])
	// 'dsl' is not detected here - run() in runner.ts detects it unconditionally
	// (config present or not) from @wadeck-app/dsl-* dependencies, so it is never
	// silently missed by a project that forgot to declare it.

	const projectTags: string[] = ['shared']
	if (hasTsInSrc || hasTsInRoot) {
	  projectTags.push('ts');
	}
	if (hasTsxInSrc || hasTsxInRoot) {
	  projectTags.push('react');
	}

	return {
		projectTags,
		globalExclude: ['node_modules/**', 'dist/**', 'dist-bundle/**', '.violations/**'],
		rules: {},
	}
}

// Files added, copied, modified or renamed in the index, relative to the project root.
function stagedFiles(projectRoot: string): string[] {
	try {
		const out = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '--relative', '-z'], {
			cwd: projectRoot,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe'],
			windowsHide: true,
		})
		// A staged file can since have been deleted from the working tree.
		return out.split('\0').filter((file) => file !== '' && existsSync(resolve(projectRoot, file)))
	} catch (err) {
		console.error(`Error: --staged needs git and a git repository at ${projectRoot}: ${(err as Error).message}`)
		process.exit(1)
	}
}

async function cmdCheck(args: string[]): Promise<void> {
	const projectRoot = getProjectRoot()
	const dotViolationsDir = getDotViolationsDir(projectRoot)

	const configTs = join(dotViolationsDir, 'config.ts')
	const configJs = join(dotViolationsDir, 'config.js')

	let staged = false
	let files: string[] | undefined
	let json = false
	let failOn: Severity | undefined
	let base: string | undefined

	for (let i = 0; i < args.length; i++) {
		if (args[i] === '--staged') {
			staged = true
		} else if (args[i] === '--json') {
			json = true
		} else if (args[i] === '--base' || args[i]?.startsWith('--base=')) {
			const value = args[i]!.startsWith('--base=') ? args[i]!.slice('--base='.length) : args[++i]
			if (!value || value.startsWith('-')) {
				console.error('Error: --base expects a git ref, for example --base origin/main')
				process.exit(1)
			}
			if (base !== undefined && base !== value) {
				console.error(`Error: --base given twice with different values ("${base}" and "${value}")`)
				process.exit(1)
			}
			base = value
		} else if (args[i] === '--fail-on' || args[i]?.startsWith('--fail-on=')) {
			const value = args[i].startsWith('--fail-on=') ? args[i].slice('--fail-on='.length) : args[++i]
			if (value === undefined || !isSeverity(value)) {
				console.error(`Error: --fail-on expects one of ${FAIL_ON_VALUES.join(', ')}, got ${value === undefined ? 'nothing' : `"${value}"`}`)
				process.exit(1)
			}
			if (failOn !== undefined && failOn !== value) {
				console.error(`Error: --fail-on given twice with different values ("${failOn}" and "${value}")`)
				process.exit(1)
			}
			failOn = value
		} else if (args[i] === '--files' || args[i]?.startsWith('--files=')) {
			const collected: string[] = []
			if (args[i]?.startsWith('--files=')) {
				collected.push(...args[i].slice('--files='.length).split(',').map(f => f.trim()).filter(Boolean))
			} else {
				// Space-separated form: consume every following token up to the
				// next --flag. Each token may itself be comma-separated.
				while (i + 1 < args.length && !args[i + 1].startsWith('--')) {
					collected.push(...args[i + 1].split(',').map(f => f.trim()).filter(Boolean))
					i++
				}
			}
			if (collected.length === 0) {
				console.error('Error: --files requires at least one file path')
				process.exit(1)
			}
			// Accumulate across repeated --files flags instead of overwriting -
			// `--files A --files B` used to silently drop A.
			files = [...(files ?? []), ...collected]
		} else {
			// Unknown flag, or a bare positional arg outside of a --files run
			// (the normal space-separated `--files A B` form is already fully
			// consumed above and never reaches here). Warn rather than hard-fail,
			// matching warnUnknownArgs' tone used elsewhere in this CLI - but
			// warn LOUDLY, since a silently-ignored arg here is exactly the bug
			// being fixed.
			console.error(`[warning] violations check: unrecognized argument "${args[i]}" - ignored`)
		}
	}

	if (base !== undefined && (staged || files)) {
		console.error('Error: --base compares the whole project and cannot be combined with --files or --staged')
		process.exit(1)
	}

	if (staged) {
		if (files) {
			console.error('Error: --staged and --files cannot be combined')
			process.exit(1)
		}
		files = stagedFiles(projectRoot)
	}

	if (files && files.length > 0) {
		const resolved: string[] = []
		const missing: string[] = []
		for (const f of files) {
			const abs = resolve(projectRoot, f).split('\\').join('/')
			if (existsSync(abs)) {
				// The walker works from process.cwd(), which is the canonical path (macOS: /var -> /private/var).
				// An absolute --files entry through a symlink must be canonicalized too, or it matches no walked file
				// and the run reports a false "[ok] 0 violations".
				resolved.push(realpathSync(abs).split('\\').join('/'))
			} else {
				missing.push(f)
			}
		}
		if (missing.length > 0) {
			console.error(
				`Error: --files entries do not resolve to existing files under ${projectRoot}:\n` +
				missing.map(f => `  ${f}`).join('\n') +
				'\nRelative paths are resolved against the project root, not the file being checked.'
			)
			process.exit(1)
		}
		files = resolved
	}

	let overrideConfig: ViolationsConfig | undefined
	if (!existsSync(configTs) && !existsSync(configJs)) {
		overrideConfig = await buildDefaultConfig(projectRoot)
		process.stderr.write(
			'[warn] No .violations/config.ts found - running with auto-detected defaults.\n' +
			'       Create .violations/config.ts to configure rules explicitly.\n'
		)
	}

	let results: Awaited<ReturnType<typeof run>>
	if (base === undefined) {
		results = await run({ projectRoot, files, overrideConfig })
	} else {
		// Exported first: a bad ref fails before the (long) scan.
		const tree = exportBaseTree(projectRoot, base)
		try {
			const head = await run({ projectRoot, overrideConfig })
			// Some rules resolve paths against the current directory.
			process.chdir(tree.root)
			const before = await run({ projectRoot, overrideConfig, scanRoot: tree.root })
			process.chdir(projectRoot)
			results = onlyNewFindings(head, before, projectRoot, tree)
		} finally {
			process.chdir(projectRoot)
			tree.cleanup()
		}
	}
	await writeReports(dotViolationsDir, results)

	const report = buildReport(results)
	// Text mode gates on errors and warnings by default so info-only findings never fail a run.
	// --json gates on nothing by default: the caller reads the JSON.
	const effectiveFailOn: Severity | undefined = failOn ?? (json && base === undefined ? undefined : 'warning')

	if (json) {
		// Exit from the write callback: process.exit() right after a large piped write can truncate the JSON.
		process.stdout.write(JSON.stringify(report) + '\n', (err) => {
			if (err) {
				console.error(`Error: could not write the JSON report to stdout: ${String(err)}`)
				process.exit(1)
			}
			process.exit(exitCodeFor(report, effectiveFailOn))
		})
		return
	}

	const { lines, errors, warnings } = formatViolations(results)
	const totalViolations = results.reduce((s, r) => s + r.counts.violations, 0)

	for (const line of lines) {
		console.log(line)
	}

	// Only --files narrows the checked set to something a user should sanity-check
	// at a glance; --staged and full-project runs walk everything, so this is
	// omitted there to avoid noise.
	const filesSuffix = files ? ` (${files.length} file${files.length === 1 ? '' : 's'} checked)` : ''

	const newLabel = base === undefined ? '' : 'new '
	const baseSuffix = base === undefined ? '' : ` compared with ${base}`

	if (totalViolations === 0) {
		console.log(`[ok] 0 ${newLabel}violations${baseSuffix}${filesSuffix}`)
	} else {
		const parts: string[] = []
		if (errors > 0) {
		  parts.push(`${errors} error${errors === 1 ? '' : 's'}`);
		}
		if (warnings > 0) {
		  parts.push(`${warnings} warning${warnings === 1 ? '' : 's'}`);
		}
		const rest = totalViolations - errors - warnings
		if (rest > 0) {
		  parts.push(`${rest} info`);
		}
		const breakdown = parts.length > 0 ? `  (${parts.join(', ')})` : ''
		console.log(`${totalViolations} ${newLabel}violation${totalViolations === 1 ? '' : 's'}${baseSuffix}${breakdown}${filesSuffix}`)
	}

	// Make the gate explicit: infos are printed but silently not failing would surprise a CI author.
	if (effectiveFailOn === 'warning' && report.infos > 0) {
		console.error(`[note] ${report.infos} info finding${report.infos === 1 ? '' : 's'} not counted in the exit code. Use --fail-on info to fail on them.`)
	}

	process.exit(exitCodeFor(report, effectiveFailOn))
}

// ---------------------------------------------------------------------------
// `violations test`
// ---------------------------------------------------------------------------

async function cmdTest(args: string[]): Promise<void> {
	const projectRoot = getProjectRoot()
	const dotViolationsDir = getDotViolationsDir(projectRoot)

	let localOnly = false
	let ruleId: string | undefined

	for (let i = 0; i < args.length; i++) {
		if (args[i] === '--local') {
			localOnly = true
		} else if (args[i] === '--rule' && args[i + 1]) {
			ruleId = args[i + 1]
			i++
		} else if (args[i]?.startsWith('--rule=')) {
			ruleId = args[i].slice('--rule='.length)
		}
	}

	// Collect test files
	const testFiles: string[] = []

	if (ruleId) {
		// Single rule: search local then compiled package
		const localPattern = join(dotViolationsDir, 'rules', `${ruleId}.test.*`)
		const localFiles = await glob(localPattern)
		testFiles.push(...localFiles)

		// Also look for compiled package test
		const pkgTest = join(__dirname, '..', 'dist', 'rules', `${ruleId}.test.js`)
		if (existsSync(pkgTest)) {
		  testFiles.push(pkgTest);
		}
	} else if (localOnly) {
		const localDir = join(dotViolationsDir, 'rules')
		if (existsSync(localDir)) {
			const found = await globDir(localDir, /\.test\.[jt]s$/)
			testFiles.push(...found)
		}
	} else {
		// All: compiled package tests + local
		const pkgTestDir = join(__dirname, '..', 'dist', 'rules')
		if (existsSync(pkgTestDir)) {
			const found = await globDir(pkgTestDir, /\.test\.js$/)
			testFiles.push(...found)
		}
		const localDir = join(dotViolationsDir, 'rules')
		if (existsSync(localDir)) {
			const found = await globDir(localDir, /\.test\.[jt]s$/)
			testFiles.push(...found)
		}
	}

	if (testFiles.length === 0) {
		console.log('No test files found.')
		process.exit(0)
	}

	// Tests run through 'node --test'; a vitest/jest import would only surface as a bare "test failed".
	const foreignRunnerPattern = /(?:from\s+|require\(\s*|import\(\s*)['"](vitest|@jest\/globals)['"]/
	const foreignRunnerFiles: string[] = []
	for (const f of testFiles) {
		const text = await readFile(f, 'utf8').catch(() => '')
		if (foreignRunnerPattern.test(text)) {
			foreignRunnerFiles.push(f)
		}
	}
	if (foreignRunnerFiles.length > 0) {
		console.error(`[violations] ${foreignRunnerFiles.length} test file(s) import vitest/jest, but 'violations test' runs them with 'node --test':`)
		for (const f of foreignRunnerFiles) {
			console.error(`  ${f}`)
		}
		console.error(`Fix: use "import { describe, it } from 'node:test'" and "import assert from 'node:assert/strict'" (see docs/writing-rule-tests.md), or run these files with their own runner outside 'violations test'.`)
		process.exit(1)
	}

	// Compile TS test files before running
	const cacheDir = join(dotViolationsDir, '.cache')
	const manifestPath = join(cacheDir, 'manifest.json')
	const frameworkVersion = await getPackageVersion()
	const runnable: string[] = []

	// Build redirect map: absolute file:// URL of .js in rules dir → file:// URL of compiled .js in cache
	// This lets compiled tests that import './foo.js' resolve to the cache-compiled rule, not the source .js.
	const importRedirects = new Map<string, string>()
	for (const f of testFiles) {
		if (!f.endsWith('.ts')) {
		  continue;
		}
		const ruleSourceTs = f.replace(/\.test\.ts$/, '.ts')
		if (ruleSourceTs === f || !existsSync(ruleSourceTs)) {
		  continue;
		}
		const compiledRule = join(cacheDir, 'rules', basename(ruleSourceTs, '.ts') + '.js')
		await compileIfNeeded(ruleSourceTs, compiledRule, manifestPath, frameworkVersion)
		// Map the .js file in the rules dir → compiled .js in cache
		const ruleJsInRulesDir = ruleSourceTs.replace(/\.ts$/, '.js')
		importRedirects.set(pathToFileURL(ruleJsInRulesDir).href, pathToFileURL(compiledRule).href)
	}

	for (const f of testFiles) {
		if (f.endsWith('.ts')) {
			const compiled = join(cacheDir, 'rules', basename(f, '.ts') + '.test.js')
			await compileIfNeeded(f, compiled, manifestPath, frameworkVersion, importRedirects)
			runnable.push(compiled)
		} else {
			runnable.push(f)
		}
	}

	// Run each test file via 'node --test' subprocess so stdio is inherited and
	// exit code is reliable. The programmatic run() API emits object chunks that
	// cannot be piped to stdout directly.
	let failed = false
	for (const file of runnable) {
		const code = await new Promise<number>((resolveP) => {
			const child = spawn(process.execPath, ['--test', file], { stdio: 'inherit' })
			child.on('close', (c) => resolveP(c ?? 1))
		})
		if (code !== 0) {
		  failed = true;
		}
	}

	process.exit(failed ? 1 : 0)
}

// Minimal glob helper for directory listing
async function globDir(dir: string, pattern: RegExp): Promise<string[]> {
	const { readdir } = await import('node:fs/promises')
	const entries = await readdir(dir, { withFileTypes: true, recursive: true })
	const results: string[] = []
	for (const entry of entries) {
		if (entry.isFile() && pattern.test(entry.name)) {
			// Node 22: Dirent has .parentPath; Node 18/20: .path
			const parent = (entry as import('node:fs').Dirent & { parentPath?: string }).parentPath ?? dir
			results.push(join(parent, entry.name))
		}
	}
	return results
}

// Minimal single-file glob using pattern with wildcards
async function glob(pattern: string): Promise<string[]> {
	// Simple: check if file exists literally first
	if (existsSync(pattern)) {
	  return [pattern];
	}
	// Otherwise check common extensions
	for (const ext of ['.ts', '.js']) {
		const candidate = pattern.replace(/\.\*$/, ext)
		if (existsSync(candidate)) {
		  return [candidate];
		}
	}
	return []
}

// ---------------------------------------------------------------------------
// `violations rules list`
// ---------------------------------------------------------------------------

async function cmdRulesList(args: string[]): Promise<void> {
	let tagFilter: string | undefined
	for (let i = 0; i < args.length; i++) {
		if (args[i] === '--tag' && args[i + 1]) {
			tagFilter = args[i + 1]
			i++
		} else if (args[i]?.startsWith('--tag=')) {
			tagFilter = args[i].slice('--tag='.length)
		}
	}

	// Phase 3: rules index is empty
	let rules: Array<{ id: string; tags: string; defaultSeverity: string; defaultScope: string[] }> = []

	try {
		const mod = await import('@wadeck-app/violations-rules') as { allRules?: typeof rules }
		if (mod.allRules) {
			rules = mod.allRules
		}
	} catch {
		// Phase 4 not done yet
	}

	if (tagFilter) {
		rules = rules.filter(r => r.tags === tagFilter)
	}

	if (rules.length === 0) {
		console.log('No rules loaded yet.')
		return
	}

	const jsonMode = args.includes('--json') || !process.stdout.isTTY
	if (jsonMode) {
		process.stdout.write(JSON.stringify(rules) + '\n')
	} else {
		// Table: id | tag | severity | description
		for (const r of rules) {
			const id = r.id.padEnd(40)
			const tag = r.tags.padEnd(12)
			const sev = r.defaultSeverity
			console.log(`${id} ${tag} ${sev}`)
		}
	}
}

// ---------------------------------------------------------------------------
// `violations rules info`
// ---------------------------------------------------------------------------

async function cmdRulesInfo(id: string): Promise<void> {
	if (!id) {
		process.stderr.write('Usage: violations rules info <id>\n')
		process.exit(1)
	}

	type RuleInfo = { id: string; tags: string; defaultSeverity: string; defaultScope: string[] }
	let rule: RuleInfo | undefined

	// Same source as `violations rules list`: rule files export a named `rule`, not a default.
	try {
		const mod = await import('@wadeck-app/violations-rules') as { allRules?: RuleInfo[] }
		rule = mod.allRules?.find(r => r.id === id)
	} catch (err) {
		console.log(`Cannot load @wadeck-app/violations-rules: ${String(err)}`)
		process.exit(1)
	}

	if (!rule) {
		console.log(`Rule not found: ${id}`)
		console.log('Run: violations rules list  to see the available rule ids.')
		process.exit(1)
	}

	console.log(`id:              ${rule.id}`)
	console.log(`tag:             ${rule.tags}`)
	console.log(`defaultSeverity: ${rule.defaultSeverity}`)
	console.log(`defaultScope:    ${rule.defaultScope.join(', ')}`)
}

// ---------------------------------------------------------------------------
// `violations rules create`
// ---------------------------------------------------------------------------

function buildRuleTemplate(name: string, lang: 'ts' | 'js'): string {
	if (lang === 'ts') {
		return `import type { Rule, Violation } from '@wadeck-app/violations-rules'

export const rule: Rule = {
  id: 'local/${name}',
  tags: 'shared',
  defaultScope: ['**/*'],
  defaultSeverity: 'error',
  async check(files: string[], _config: Record<never, never>): Promise<Violation[]> {
    const violations: Violation[] = []
    // TODO: implement
    return violations
  },
}

export default rule
`
	}
	return `/** @type {import('@wadeck-app/violations-rules').Rule} */
export const rule = {
  id: 'local/${name}',
  tags: 'shared',
  defaultScope: ['**/*'],
  defaultSeverity: 'error',
  async check(files, _config) {
    /** @type {import('@wadeck-app/violations-rules').Violation[]} */
    const violations = []
    // TODO: implement
    return violations
  },
}

export default rule
`
}

function buildTestTemplate(name: string, lang: 'ts' | 'js'): string {
	if (lang === 'ts') {
		return `import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { rule } from './${name}.js'

describe('local/${name}', () => {
  it('returns no violations for a clean file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'violations-test-'))
    try {
      const file = join(dir, 'clean.txt')
      await writeFile(file, 'clean content\\n')
      const result = await rule.check([file], {})
      assert.equal(result.length, 0)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('returns a violation for a bad file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'violations-test-'))
    try {
      const file = join(dir, 'bad.txt')
      await writeFile(file, 'TODO: implement test fixture\\n')
      const result = await rule.check([file], {})
      // TODO: assert result.length > 0
      assert.ok(Array.isArray(result))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
`
	}
	return `import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { rule } from './${name}.js'

describe('local/${name}', () => {
  it('returns no violations for a clean file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'violations-test-'))
    try {
      const file = join(dir, 'clean.txt')
      await writeFile(file, 'clean content\\n')
      const result = await rule.check([file], {})
      assert.equal(result.length, 0)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
`
}

async function cmdRulesCreate(name: string, args: string[]): Promise<void> {
	if (!name) {
		process.stderr.write('Usage: violations rules create <name> --lang ts|js\n')
		process.exit(1)
	}

	let lang: 'ts' | 'js' = 'ts'
	for (let i = 0; i < args.length; i++) {
		if (args[i] === '--lang' && args[i + 1]) {
			const val = args[i + 1]
			if (val === 'ts' || val === 'js') {
			  lang = val;
			}
			i++
		} else if (args[i]?.startsWith('--lang=')) {
			const val = args[i].slice('--lang='.length)
			if (val === 'ts' || val === 'js') {
			  lang = val;
			}
		}
	}

	const projectRoot = getProjectRoot()
	const rulesDir = join(projectRoot, '.violations', 'rules')
	await mkdir(rulesDir, { recursive: true })

	const ruleFile = join(rulesDir, `${name}.${lang}`)
	const testFile = join(rulesDir, `${name}.test.${lang}`)

	if (existsSync(ruleFile)) {
		process.stderr.write(`Rule already exists: ${ruleFile}\n`)
		process.exit(1)
	}

	await writeFile(ruleFile, buildRuleTemplate(name, lang), 'utf8')
	await writeFile(testFile, buildTestTemplate(name, lang), 'utf8')

	console.log(`Created: ${ruleFile}`)
	console.log(`Created: ${testFile}`)
}

// ---------------------------------------------------------------------------
// `violations config validate`
// ---------------------------------------------------------------------------

async function cmdConfigValidate(): Promise<void> {
	const projectRoot = getProjectRoot()
	const dotViolationsDir = getDotViolationsDir(projectRoot)
	const configTs = join(dotViolationsDir, 'config.ts')

	if (!existsSync(configTs)) {
		process.stderr.write('[fail] No .violations/config.ts found. Run: violations rules create\n')
		process.exit(1)
	}

	const errors: string[] = []

	// Type-check the config
	const { errors: typeErrors } = await typeCheck(configTs)
	errors.push(...typeErrors)

	if (errors.length > 0) {
		process.stderr.write('[fail] TypeScript errors in config.ts:\n')
		for (const e of errors) {
			process.stderr.write(`  ${e}\n`)
		}
	}

	// Compile + dynamic import to inspect rule IDs
	const cacheDir = join(dotViolationsDir, '.cache')
	const manifestPath = join(cacheDir, 'manifest.json')
	const configJs = join(cacheDir, 'config.js')
	const frameworkVersion = await getPackageVersion()

	try {
		await compileIfNeeded(configTs, configJs, manifestPath, frameworkVersion)
		const mod = await import(pathToFileURL(configJs).href + '?t=' + Date.now()) as { default: { rules?: Record<string, unknown> } }
		const config = mod.default
		const rulesConfig = config.rules ?? {}
		const ruleErrors: string[] = []

		for (const ruleKey of Object.keys(rulesConfig)) {
			const isLocal = ruleKey.startsWith('./') || ruleKey.startsWith('../')
			if (isLocal) {
				const resolvedBase = resolve(projectRoot, ruleKey)
				const resolvedTs = extname(resolvedBase) === '' ? resolvedBase + '.ts' : resolvedBase
				const resolvedJs = extname(resolvedBase) === '' ? resolvedBase + '.js' : resolvedBase.replace(/\.ts$/, '.js')
				if (!existsSync(resolvedBase) && !existsSync(resolvedTs) && !existsSync(resolvedJs)) {
					ruleErrors.push(`Rule not found: ${ruleKey} (resolved to ${resolvedBase})`)
				}
			} else {
				// Package rule - try to import it
				try {
					await import(`@wadeck-app/violations-rules/rules/${ruleKey}`)
				} catch {
					ruleErrors.push(`Package rule not found: ${ruleKey} (will be available in Phase 4)`)
				}
			}
		}

		if (ruleErrors.length > 0) {
			process.stderr.write('[fail] Rule resolution errors:\n')
			for (const e of ruleErrors) {
				process.stderr.write(`  ${e}\n`)
			}
			errors.push(...ruleErrors)
		}
	} catch (err) {
		errors.push(`Failed to load config: ${String(err)}`)
		process.stderr.write(`[fail] Failed to load config: ${String(err)}\n`)
	}

	if (errors.length === 0) {
		console.log('[ok] config is valid.')
		process.exit(0)
	} else {
		process.exit(1)
	}
}

// ---------------------------------------------------------------------------
// `violations cache clear`
// ---------------------------------------------------------------------------

async function cmdCacheClear(): Promise<void> {
	const projectRoot = getProjectRoot()
	const cacheDir = join(projectRoot, '.violations', '.cache')

	if (existsSync(cacheDir)) {
		await rm(cacheDir, { recursive: true, force: true })
	}

	process.stdout.write('[ok] cache cleared.\n')
}

// ---------------------------------------------------------------------------
// `violations cli self-check`
// ---------------------------------------------------------------------------

async function cmdCliSelfCheck(): Promise<void> {
	await selfCheck()
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
	ConfigDir.migrateIfNeeded('violations')

	const argv = process.argv.slice(2)

	// Log every CLI invocation to ~/.config/violations/logs/YYYY-MM-DD.ndjson
	try { logCliInvocation(ConfigDir.get('violations'), 'violations', argv) } catch { /* never block */ }

	// Show update notice from a previous background update run
	const updater = new UpdateManager('@wadeck-app/violations-cli')
	const updateState = updater.readAndClearState()
	if (updateState?.status === 'success') {
		process.stderr.write(`[violations] Updated to v${updateState.targetVersion ?? '?'}\n`)
	}
	if (updateState?.status === 'rolled-back') {
		process.stderr.write(
			`[violations] Update to v${updateState.targetVersion ?? '?'} failed (self-check failed). Rolled back to v${updateState.previousVersion ?? '?'}.\n`
		)
	}
	if (updateState?.status === 'failed') {
		process.stderr.write(`[violations] Update failed: ${updateState.error ?? 'unknown'}.\n`)
	}

	const configDir = process.env['VIOLATIONS_CONFIG_DIR'] ?? ConfigDir.get('violations')
	const userConfig = loadUserConfig(configDir)
	const bundlePath = process.env['LAUNCHER_BUNDLE_OVERRIDE'] ?? fileURLToPath(import.meta.url)

	// Shared by `violations update` and `violations cli update`.
	const runForegroundUpdate = async (rawArgs: string[]): Promise<void> => {
		if (!isReleaseVersion(VERSION)) {
			process.stderr.write(`[fail] ${devBuildRefusalMessage('violations', VERSION)}\n`)
			process.exit(1)
		}
		const updaterPath = join(dirname(bundlePath), 'violations-updater.cjs')
		if (!existsSync(updaterPath)) {
			process.stderr.write('[fail] updater not found (dev mode?)\n')
			process.exit(1)
		}
		await cliUpdateCommand(updaterPath, '@wadeck-app/violations-cli', { rawArgs })
	}

	if (argv[0] === '--version' || argv[0] === '-V') {
		console.log(VERSION)
		process.exit(0)
	}

	if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') {
		printUsage()
		process.exit(0)
	}

	const command = argv[0]
	const rest = argv.slice(1)

	try {
		if (command === 'check') {
			await cmdCheck(rest)
		} else if (command === 'test') {
			await cmdTest(rest)
		} else if (command === 'rules') {
			const sub = rest[0]
			const subRest = rest.slice(1)
			if (sub === '--help' || sub === '-h') {
				process.stdout.write(RULES_GROUP_HELP)
				process.exit(0)
			} else if (sub === 'list') {
				await cmdRulesList(subRest)
			} else if (sub === 'info') {
				await cmdRulesInfo(subRest[0])
			} else if (sub === 'create') {
				await cmdRulesCreate(subRest[0], subRest.slice(1))
			} else {
				process.stderr.write(`[fail] Unknown subcommand: rules ${sub ?? ''}\nRun: violations rules --help\n`)
				process.exit(1)
			}
		} else if (command === 'config') {
			const sub = rest[0]
			if (sub === '--help' || sub === '-h') {
				process.stdout.write(CONFIG_GROUP_HELP)
				process.exit(0)
			} else if (sub === 'validate') {
				await cmdConfigValidate()
			} else {
				process.stderr.write(`[fail] Unknown subcommand: config ${sub ?? ''}\nRun: violations config --help\n`)
				process.exit(1)
			}
		} else if (command === 'cache') {
			const sub = rest[0]
			if (sub === '--help' || sub === '-h') {
				process.stdout.write(CACHE_GROUP_HELP)
				process.exit(0)
			} else if (sub === 'clear') {
				await cmdCacheClear()
			} else {
				process.stderr.write(`[fail] Unknown subcommand: cache ${sub ?? ''}\nRun: violations cache --help\n`)
				process.exit(1)
			}
		} else if (command === 'update') {
			// Top-level alias for `violations cli update`
			await runForegroundUpdate(rest)
		} else if (command === 'logs') {
			// Top-level alias for `violations cli logs`
			warnUnknownArgs(rest, ['--follow', '-f'], 'violations logs')
			await cliLogsCommand(ConfigDir.get('violations'), { follow: rest.includes('--follow') || rest.includes('-f') })
		} else if (command === 'cli') {
			const sub = rest[0]
			if (sub === '--help' || sub === '-h') {
				process.stdout.write(CLI_GROUP_HELP)
				process.exit(0)
			} else if (sub === 'version') {
				warnUnknownArgs(rest.slice(1), [], 'violations cli version')
				const channel = readChannelFromConfig(ConfigDir.get('violations'))
				await cliVersionCommand('@wadeck-app/violations-cli', VERSION, channel)
			} else if (sub === 'self-check') {
				warnUnknownArgs(rest.slice(1), [], 'violations cli self-check')
				await cmdCliSelfCheck()
			} else if (sub === 'update') {
				await runForegroundUpdate(rest.slice(1))
			} else if (sub === 'logs') {
				const subArgs = rest.slice(1)
				warnUnknownArgs(subArgs, ['--follow', '-f'], 'violations cli logs')
				await cliLogsCommand(ConfigDir.get('violations'), { follow: subArgs.includes('--follow') || subArgs.includes('-f') })
			} else {
				process.stderr.write(`[fail] Unknown subcommand: cli ${sub ?? ''}\nRun: violations cli --help\n`)
				process.exit(1)
			}
		} else {
			process.stderr.write(`[fail] Unknown command: ${command}\nRun: violations --help\n`)
			process.exit(1)
		}
	} finally {
		// Passing VERSION: dev builds never auto-update, only GitHub Packages releases (CalVer) may touch the global install.
		if (!userConfig.update.disabled) {
			updater.scheduleBackgroundUpdate(bundlePath, 'violations-updater.cjs', VERSION)
		}
	}
}

const isEntryPoint =
	process.argv[1] !== undefined &&
	(process.argv[1] === fileURLToPath(import.meta.url) ||
		process.argv[1].endsWith('cli.js') ||
		process.argv[1].endsWith('violations') ||
		process.argv[1].endsWith('violations.cjs'))

if (isEntryPoint) {
	main().catch(err => {
		process.stderr.write(`violations: ${String(err)}\n`)
		process.exit(1)
	})
}
export { main as runViolationsCommand }
