# violations-framework

Two npm packages that centralise code-quality violation rules across TypeScript, React, and C# projects.

## Local setup (one time)

Add to `~/.npmrc` to consume `@wadeck-app` packages from GitHub Packages:
```
@wadeck-app:registry=https://npm.pkg.github.com/
//npm.pkg.github.com/:_authToken=<GitHub PAT with read:packages scope>
```

```
@wadeck-app/violations-rules   <- rule definitions + TypeScript types
@wadeck-app/violations-cli     <- `violations` binary + runner + compiler
```

Published to GitHub Packages (`https://npm.pkg.github.com/`) on every push to `main`. For version format see `ci/scripts/compute-version.sh`.

---

## Dev commands

```bash
npm run build              # compile both packages (tsc)
npm test                   # run all 208+ tests (node:test)
node packages/violations-cli/dist/cli.js check   # self-check violations on this repo
```

---

## Project layout

```
packages/
  violations-rules/src/
    types.ts               <- Rule<Config>, Violation, RuleOverride, ViolationsConfig, RuleResult
    rules/
      shared/              <- language-agnostic rules
      ts/                  <- TypeScript rules
      cs/                  <- C# rules
      unity/               <- Unity/Mono rules
      react/               <- React/TSX rules
      tailwind/            <- Tailwind CSS rules
      violations-meta/     <- rules about the violations system itself
    public-api.ts          <- re-exports types + allRules array
  violations-cli/src/
    cli.ts                 <- binary entry point (violations check/test/rules/config/cache)
    engine/runner.ts       <- orchestrator: loads config, resolves rules, runs checks
    engine/compiler.ts     <- TypeScript compiler API: on-demand compile of local .ts rules
    engine/suppress.ts     <- isSuppressed() - three suppress styles
    engine/walk.ts         <- file tree walker with glob exclude support
    reporting/report.ts    <- writes .violations/.reports/
.violations/
  config.ts                <- this repo's own violations config (self-application)
ci/scripts/
  compute-version.sh       <- produces 1.0.YYYYMMDD-HHMMSS-BUILD-SHA
```

Where things are: `CODEMAP.md` (concept -> path) and a `README.md` in every folder. New code goes in the matching category folder (CLI: `engine/` runs rules, `reporting/` prints results); update the folder README when adding a file.

---

## Adding a rule

1. Create `packages/violations-rules/src/rules/<tag>/<id>.ts`:

```ts
import { readFile } from 'node:fs/promises'
import type { Rule, Violation } from '../../types.js'

export type Config = Record<never, never>

export const rule: Rule<Config> = {
  id: '<tag>/<id>',
  tags: '<tag>',                          // single tag, most-specific only
  defaultScope: ['**/*.ts'],
  defaultSeverity: 'error',
  async check(files: string[], _config: Config): Promise<Violation[]> {
    const violations: Violation[] = []
    for (const file of files) {
      const text = await readFile(file, 'utf8').catch(() => '')
      const lines = text.split('\n')
      for (let i = 0; i < lines.length; i++) {
        if (/* condition */) {
          violations.push({ file, line: i + 1, message: '...' })
        }
      }
    }
    return violations
  },
}
```

2. Create `<id>.test.ts` next to it - at minimum one true-positive and one true-negative using `node:test`.
3. Export from `src/rules/all-rules.ts` and add to `allRules`.

Rules receive pre-filtered `files[]` - never call `walk()` inside a rule.

---

## Key design decisions

- **Rule folders are not subdivided** - rule id `<tag>/<name>` is the import path `@wadeck-app/violations-rules/rules/<id>` (package `exports`, `runner.ts`); sub-folders would break published paths. One folder per tag, a README in each.
- **`tags: string`** (not array) - AND logic for activation; declare only the most-specific tag (`react` implies `ts`, `unity` implies `cs`).
- **`$scope` was dropped** - use `$scopeAdd` to extend and `$exclude` to punch holes. Full replacement creates blind spots.
- **TypeScript compiler API** (not esbuild) in `engine/compiler.ts` - gives real type-checking of local `.ts` rules, not just transpilation.
- **`Record<never, never>`** as default Config generic - avoids index signature conflict that `Record<string, never>` causes in `RuleOverride` intersection.
- **Reports go in `.violations/.reports/`** - gitignored via `.violations/.gitignore`, never in project root.
- **Only GitHub Packages releases auto-update** - `@wadeck-app/shared-cli/ReleaseVersion` (`isReleaseVersion`, also enforced by `UpdateManager.scheduleBackgroundUpdate` when given the version) accepts only the CI-stamped CalVer `YYYY.MM.DD-BBB-hash8`; any other version (`0.1.0`, local HHMMSS bundle) is a dev build. Dev builds skip the background update, and `cli update` and `violations-updater.cjs` exit 1 with a message. Stable semver releases (`1.2.0`) are never published, so they are deliberately not supported. Reason: an interrupted `npm install -g` uninstalls the global CLI (incident 2026-10-24).
- **Spawned CLIs in tests run isolated** - `cli.integration.test.ts` gives every spawn a temp config dir, home, npm prefix/cache/config and an unreachable registry, never the real ones. Keep this for any new test that spawns the CLI.
- **Test temp dirs are named `violations-*`** - every `mkdtemp` in tests uses that prefix so a leftover in `%TEMP%` is traceable. Each test removes its own dirs; `npm test` (`scripts/test-with-tmp-cleanup.mjs`) also sweeps `violations-*` entries older than 1 h as a safety net.
- **`violations-meta/no-legacy-violations-folder`** suppressed in this repo - we host the migration tooling, `scripts/violations/` intentionally absent here.

---

## Suppress syntax

```ts
// violations-suppress: rule-id optional reason          <- same line or line above
// violations-suppress-start: rule-id                    <- open zone
// violations-suppress-end: rule-id                      <- close zone (omit = rest of file)
```

## CI

- `ci.yml` - runs on every push and PR (build + test)
- `publish.yml` - runs on every push to `main` (build + test + self-check + publish both packages)
- No repository secret needed - publishing uses the built-in `GITHUB_TOKEN`
- `violations-rules` is published before `violations-cli` (CLI has it as peer dep)

## Knowledge base

- Project lessons: `.claude/kb/lessons-learned.md` - add entries with the `kb` skill or by editing directly.

## Agent reference docs

| Doc | Description |
|---|---|
| `.claude/guiding-principles.md` | Rule authoring, tag/scope contracts, compiler constraints + session lessons |
| `.claude/out-of-scope.md` | What this project explicitly does not cover |
| `.claude/product-vision.md` | Phase 4 sub-path imports, injectable CLI export |
| `.claude/threat-model.md` | NTFS concurrency, cache integrity, rollback risks |
