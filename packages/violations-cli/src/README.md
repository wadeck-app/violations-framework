# violations-cli/src

The `violations` binary: command parsing, installation checks, version.

- `cli.ts` - entry point; dispatches `check/test/rules/config/cache/cli/update/logs`
- `cli.test.ts`, `cli.integration.test.ts` - spawn the built `dist/cli.js` (integration runs fully isolated, see root `CLAUDE.md`)
- `help.ts` - `--help` text of every command; a new command needs its entry here
- `config.ts` - loads the user config (`update.disabled`, channel)
- `selfCheck.ts` - `violations cli self-check`
- `version.ts` - CalVer `VERSION` stamped at build
- `engine/` - runs rules over a project: config, file walk, suppress, compile
- `reporting/` - check output and `.violations/.reports/` files
- `updater/` - separate bundle that performs the global update
