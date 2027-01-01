// `--help` text of every command. cli.ts types its handler table with CommandPath,
// so a command without help (or help without command) does not compile.

const UPDATE_OPTIONS = `Options:
  none besides -h, --help

Example:
  violations update

When to use:
  To get the latest published version now instead of waiting for the background update.
  A dev build refuses to update and says why.
`

const LOGS_OPTIONS = `Options:
  -f, --follow   keep printing new lines

Example:
  violations logs --follow

When to use:
  To see which invocations ran today and with which arguments, e.g. from a hook or CI.
`

export const COMMAND_HELP = {
	check: `violations check - scan files against all enabled rules

Usage:
  violations check [--staged] [--files <path> [<path> ...]] [--json] [--fail-on <severity>]
  violations check --base <ref> [--json] [--fail-on <severity>]

Options:
  --base <ref>   report only the findings that <ref> does not have (the gate for a merge).
                 The current config and rules are applied to both sides. A finding is the
                 same one when rule, file (renames followed), message and the text of its
                 line match, so shifted lines are not new; editing the offending line makes
                 it new. Git-ignored files are left out. Exit code = number of new findings,
                 with or without --json (--fail-on works as usual, default warning).
                 Not combinable with --files or --staged.
  --staged       only git-staged files (git diff --cached), read from the working tree;
                 nothing staged checks nothing
  --files        file paths to check: comma-separated ("a,b"), space-separated ("a" "b") or
                 repeated (--files a --files b). Relative paths resolve against the project
                 root. A path that does not exist is an error.
  --json         print one JSON object on stdout instead of text:
                 { findings: [{ file, line, ruleId, severity, message }], errors, warnings, infos }
                 Exits 0 whenever the run completed; gate with --fail-on.
  --fail-on <error|warning|info>
                 exit with the number of findings at that severity or worse (max 254).
                 Default: "warning" without --json (infos do not gate), none with --json.

Example:
  violations check --base origin/main

When to use:
  From the project root: before a commit (--staged), before a merge (--base), in CI.
`,
	test: `violations test - run rule unit tests with node --test

Usage:
  violations test [--rule <id>] [--local]

Options:
  --rule <id>   run the tests of a single rule
  --local       only the tests in .violations/rules/ (skip package rules)

Example:
  violations test --local

When to use:
  After writing or changing a rule.
`,
	'rules list': `violations rules list - list the rules available in the registry

Usage:
  violations rules list [--tag <tag>] [--json]

Options:
  --tag <tag>   only rules with this tag
  --json        JSON output (automatic when stdout is not a terminal)

Example:
  violations rules list --tag ts

When to use:
  To find a rule id before configuring or suppressing it.
`,
	'rules info': `violations rules info - show tag, default severity and default scope of a rule

Usage:
  violations rules info <id>

Options:
  none besides -h, --help

Example:
  violations rules info shared/no-duplicate-code

When to use:
  To know which files a rule scans and how strict it is by default.
`,
	'rules create': `violations rules create - scaffold a local rule and its test

Usage:
  violations rules create <name> --lang ts|js

Options:
  --lang ts|js   language of the scaffold (default: ts)

Example:
  violations rules create no-console --lang ts

When to use:
  For a check specific to this project; files go to .violations/rules/.
`,
	'config validate': `violations config validate - type-check .violations/config.ts and resolve its rules

Usage:
  violations config validate

Options:
  none besides -h, --help

Example:
  violations config validate

When to use:
  After editing .violations/config.ts, before relying on a check.
`,
	'cache clear': `violations cache clear - delete .violations/.cache/

Usage:
  violations cache clear

Options:
  none besides -h, --help

Example:
  violations cache clear

When to use:
  When a local rule or config change does not seem to be picked up. The next run recompiles.
`,
	logs: `violations logs - print today's invocation log (same as "violations cli logs")

Usage:
  violations logs [--follow]

${LOGS_OPTIONS}`,
	update: `violations update - update to the latest published version (same as "violations cli update")

Usage:
  violations update

${UPDATE_OPTIONS}`,
	'cli update': `violations cli update - update to the latest published version (same as "violations update")

Usage:
  violations cli update

${UPDATE_OPTIONS}`,
	'cli logs': `violations cli logs - print today's invocation log (same as "violations logs")

Usage:
  violations cli logs [--follow]

${LOGS_OPTIONS}`,
	'cli version': `violations cli version - show the installed version and update channel

Usage:
  violations cli version

Options:
  none besides -h, --help

Example:
  violations cli version

When to use:
  To report a problem or check whether an update arrived.
`,
	'cli self-check': `violations cli self-check - validate installation and bundle integrity

Usage:
  violations cli self-check

Options:
  none besides -h, --help

Example:
  violations cli self-check

When to use:
  After an install or update, or when the CLI behaves unexpectedly.
`,
}

export type CommandPath = keyof typeof COMMAND_HELP

export const GROUP_HELP: Record<string, string> = {
	rules: `violations rules - manage violation rules

Usage:
  violations rules list [--tag <tag>] [--json]
  violations rules info <id>
  violations rules create <name> --lang ts|js

Run "violations rules <command> --help" for details.
`,
	config: `violations config - manage project configuration

Usage:
  violations config validate

Run "violations config validate --help" for details.
`,
	cache: `violations cache - manage compilation cache

Usage:
  violations cache clear

Run "violations cache clear --help" for details.
`,
	cli: `violations cli - CLI tooling commands

Usage:
  violations cli version
  violations cli self-check
  violations cli update
  violations cli logs [--follow]

Run "violations cli <command> --help" for details.
`,
}
