import { readFile } from 'node:fs/promises'
import type { Rule, Violation } from '../types.js'

export type Config = Record<never, never>

const DEEP_RELATIVE_RE = /^\s*(?:import|export)\b.*from\s+['"](\.\.\/){2,}/

// '@/' aliases are NOT suggested: tsc does not rewrite them, so a tsc-built package breaks at runtime.
// Package subpath imports ('#folder/x.js') resolve at runtime without rewriting (proven on queue-core).
const DEEP_RELATIVE_MESSAGE =
  "Deep relative import (../../) - use a package subpath import ('#<folder>/x.js'), never a '@/' alias (tsc does not rewrite it). " +
  'Setup: package.json "imports": {"#<folder>/*.js": {"source": "./src/<folder>/*.ts", "default": "./dist/<folder>/*.js"}}; ' +
  'tsconfig "customConditions": ["source"] (module/moduleResolution node16/nodenext/bundler); ' +
  "vitest resolve.conditions: ['source'] AND ssr.resolve.conditions: ['source'] (with only the first, '#' imports resolve to dist and modules get duplicated). " +
  'A barrel/re-export file does not satisfy the rule. Declaration-only packages (main points at src) cannot use "#": move the code so the dependency is local.'

export const rule: Rule<Config> = {
  id: 'ts/no-deep-relative',
  tags: 'ts',
  defaultScope: ['**/*.ts', '**/*.tsx'],
  defaultSeverity: 'error',
  async check(files: string[], _config: Config): Promise<Violation[]> {
    const violations: Violation[] = []
    for (const file of files) {
      const text = await readFile(file, 'utf8').catch(() => '')
      const lines = text.split('\n')
      for (let i = 0; i < lines.length; i++) {
        if (DEEP_RELATIVE_RE.test(lines[i]!)) {
          violations.push({ file, line: i + 1, message: DEEP_RELATIVE_MESSAGE })
        }
      }
    }
    return violations
  },
}
