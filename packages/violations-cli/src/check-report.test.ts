import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { RuleResult, Severity } from '@wadeck-app/violations-rules'
import { buildReport, countGating, exitCodeFor, isSeverity } from './check-report.js'

function result(ruleId: string, severity: Severity, count: number): RuleResult {
	const violations = Array.from({ length: count }, (_, i) => ({ file: `src/${ruleId}.ts`, line: i + 1, message: `m${i}` }))
	return { ruleId, severity, violations, suppressed: [], counts: { violations: count, suppressed: 0 } }
}

describe('check-report', () => {
	const results = [result('a', 'error', 1), result('b', 'warning', 2), result('c', 'info', 3)]

	it('builds findings with severity and counts per severity', () => {
		const report = buildReport(results)
		assert.equal(report.findings.length, 6)
		assert.deepEqual([report.errors, report.warnings, report.infos], [1, 2, 3])
		assert.deepEqual(report.findings[0], { file: 'src/a.ts', line: 1, ruleId: 'a', severity: 'error', message: 'm0' })
	})

	it('gates on the given severity or worse', () => {
		const report = buildReport(results)
		assert.equal(countGating(report, 'error'), 1)
		assert.equal(countGating(report, 'warning'), 3)
		assert.equal(countGating(report, 'info'), 6)
		assert.equal(countGating(report, undefined), 0)
	})

	it('info-only findings never fail with fail-on warning, even many of them', () => {
		const report = buildReport([result('c', 'info', 300)])
		assert.equal(exitCodeFor(report, 'warning'), 0)
		assert.equal(exitCodeFor(report, 'info'), 254)
	})

	it('validates severity names', () => {
		assert.ok(isSeverity('info'))
		assert.ok(!isSeverity('fatal'))
	})
})
