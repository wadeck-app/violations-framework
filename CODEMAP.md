# CODEMAP

Concept -> path. Per-folder detail: the `README.md` in each folder.

## Packages

| Package | Path | Role |
|---|---|---|
| `@wadeck-app/violations-rules` | `packages/violations-rules/` | rule definitions + types |
| `@wadeck-app/violations-cli` | `packages/violations-cli/` | `violations` binary, runner, compiler |

## Entry points

| What | Path |
|---|---|
| CLI binary (command dispatch) | `packages/violations-cli/src/cli.ts` |
| Rules package public API | `packages/violations-rules/src/public-api.ts` |
| Rule/config types (`Rule`, `Violation`, `ViolationsConfig`) | `packages/violations-rules/src/types.ts` |
| Rule registry (`allRules`) | `packages/violations-rules/src/rules/all-rules.ts` |
| Updater bundle (separate) | `packages/violations-cli/src/updater/entry.ts` |
| Bundle build (`violations.cjs`, updater) | `packages/violations-cli/scripts/bundle.ts` |

## Concepts

| Concept | Path |
|---|---|
| `check` / `test` / `rules` / `config` / `cache` commands | `packages/violations-cli/src/cli.ts` (`cmd*` functions) |
| Rule resolution, overrides, scope, severity | `packages/violations-cli/src/engine/runner.ts` |
| Compile local `.ts` rules and config (TS compiler API, cache) | `packages/violations-cli/src/engine/compiler.ts` |
| File walking, globs | `packages/violations-cli/src/engine/walk.ts` |
| Suppress comments (3 styles) | `packages/violations-cli/src/engine/suppress.ts` |
| Gate on new findings only (`check --base`) | `packages/violations-cli/src/engine/baseline.ts` |
| `--fail-on`, exit code, JSON report | `packages/violations-cli/src/reporting/check-report.ts` |
| `.violations/.reports/` files | `packages/violations-cli/src/reporting/report.ts` |
| Self-update (`violations update`, `cli update`) | `cli.ts` (`runForegroundUpdate`) + `src/updater/` |
| Version stamp (CalVer) | `packages/violations-cli/src/version.ts`, `ci/scripts/compute-version.sh` |
| Rules by tag (`shared`, `ts`, `react`, `tailwind`, `cs`, `unity`, `app-module`, `dsl`, `cli`, `queue-sdk`, `violations-meta`) | `packages/violations-rules/src/rules/<tag>/` |
| App-module layout rules and shared layout helpers | `packages/violations-rules/src/rules/app-module/` |
| Test fixtures for rules | `packages/violations-rules/src/rules/test-utils/` |
| This repo's own config (self-check) | `.violations/config.ts` |
| Test runner with temp-dir sweep | `scripts/test-with-tmp-cleanup.mjs` |
| CI / publish | `.github/workflows/` |

## Where new code goes

- New rule: `packages/violations-rules/src/rules/<tag>/<id>.ts` + test + export in `all-rules.ts` (see `CLAUDE.md`).
- New CLI command: handler in `cli.ts`, `--help` text in `help.ts`; logic that runs rules goes in `engine/`, output in `reporting/`.
