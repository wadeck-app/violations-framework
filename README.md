# violations-framework

Two npm packages that centralise code-quality violation rules across TypeScript, React, and C# projects.

| Package | Role |
|---------|------|
| `@wadeck-app/violations-rules` | Rule definitions and TypeScript types |
| `@wadeck-app/violations-cli` | `violations` binary, runner, and local rule compiler |

## Install

Add to `~/.npmrc`:

```
@wadeck-app:registry=https://npm.pkg.github.com/
//npm.pkg.github.com/:_authToken=<GitHub PAT with read:packages scope>
```

```sh
npm install @wadeck-app/violations-rules @wadeck-app/violations-cli
```

## Usage

```
violations <command> [options]
```

| Command | Description |
|---------|-------------|
| `check [--staged] [--files a,b,c] [--json] [--fail-on error\|warning\|info]` | Run all active rules; exit code = number of error/warning findings (infos never fail unless `--fail-on info`). A rule that crashes or a local rule that fails to load fails the run (exit 1). `--staged` checks the staged files only. `--json` prints `{ findings, errors, warnings, infos }` and exits 0 unless `--fail-on` is given |
| `check --base <ref> [--json] [--fail-on ...]` | Report only findings `<ref>` does not have (merge gate, e.g. `--base origin/main`); exit code = number of new error/warning findings, also with `--json`. Shifted lines and renames are not new; a missing ref fails |
| `test [--local] [--rule <id>]` | Run rule unit tests |
| `rules list [--tag <tag>]` | List available rules |
| `rules info <id>` | Show rule details |
| `rules create <name> --lang ts\|js` | Scaffold a new local rule |
| `config validate` | Validate `.violations/config.ts` |
| `cache clear` | Clear the local rule compilation cache |
| `cli self-check` | Validate installation |
| `update` (alias `cli update`) | Update the global install to the latest published version now |

Rules are configured in `.violations/config.ts` at the project root.

Local rules: every top-level `.ts`/`.js` file in `.violations/rules/` runs by default; declare it in `config.rules` only to override it, or to disable it with `{ $severity: false }`. Excluded from discovery: `*.test.*`, `*.d.ts`, `_`-prefixed helpers, subfolders (`fixtures/`). A discovered file that exports no rule, or a `<name>.ts` + `<name>.js` pair, fails the check.

## Configuration

Config dir: `~/.config/violations/` (override: `VIOLATIONS_CONFIG_DIR` env)

## Update

Auto-updates in background on every invocation. Manual: `violations update`

## Versioning

Version format: `1.0.YYYYMMDD-HHMMSS-BUILD-SHA` - published on every push to `main` via `.github/workflows/publish.yml` using the built-in `GITHUB_TOKEN`.
