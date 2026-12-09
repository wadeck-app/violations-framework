import type { RuleResult, Severity } from '@wadeck-app/violations-rules'

export type Finding = { file: string; line: number | undefined; ruleId: string; severity: Severity; message: string }
export type CheckReport = { findings: Finding[]; errors: number; warnings: number; infos: number }

export const FAIL_ON_VALUES: readonly Severity[] = ['error', 'warning', 'info']

// Lower rank = more severe. A finding gates when its rank is <= the rank of --fail-on.
const RANK: Record<Severity, number> = { error: 0, warning: 1, info: 2 }

export function isSeverity(value: string): value is Severity {
	return (FAIL_ON_VALUES as readonly string[]).includes(value)
}

export function buildReport(results: RuleResult[]): CheckReport {
	const report: CheckReport = { findings: [], errors: 0, warnings: 0, infos: 0 }
	for (const result of results) {
		for (const v of result.violations) {
			report.findings.push({ file: v.file, line: v.line, ruleId: result.ruleId, severity: result.severity, message: v.message })
			if (result.severity === 'error') {
				report.errors++
			} else if (result.severity === 'warning') {
				report.warnings++
			} else {
				report.infos++
			}
		}
	}
	return report
}

// Number of findings at `failOn` severity or worse; undefined = no gating (always 0).
export function countGating(report: CheckReport, failOn: Severity | undefined): number {
	if (failOn === undefined) {
		return 0
	}
	return report.findings.filter((f) => RANK[f.severity] <= RANK[failOn]).length
}

// Exit code of `violations check`: the number of gating findings, capped at 254.
// 1 also means "config/runtime failure" (documented in --help), which is why --json callers
// should read the JSON rather than the code.
export function exitCodeFor(report: CheckReport, failOn: Severity | undefined): number {
	return Math.min(countGating(report, failOn), 254)
}
