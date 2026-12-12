import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import type { Rule, Violation } from '../types.js'
import { FORBIDDEN_FOLDER_IMPORTS, importSpecifiers, isNodeSpecifier, moduleRootOf, srcFolderOf } from './layout.js'

export type Config = Record<never, never>

// src/commons is shared with the browser-side dsl-components: no Node builtins there, nor in the
// browser-side src/dsl-scenarios. And the folders may not reach into each other (see FORBIDDEN_FOLDER_IMPORTS,
// the same table as app-core): backend and dsl-components never import each other, dsl-forks imports neither
// them nor dsl-scenarios, backend and commons never import a fork, dsl-scenarios never imports
// backend (it may import commons and dsl-components), and commons imports none of them.
// Mirrors `app-core-cli check`.
export const rule: Rule<Config> = {
  id: 'app-module/import-boundaries',
  tags: 'app-module',
  alwaysActive: true,
  defaultScope: [
    '**/app-module-*/src/**/*.ts',
    '**/app-module-*/src/**/*.tsx',
    '**/app-module-*/src/**/*.js',
    '**/app-module-*/src/**/*.jsx',
    '**/app-module-*/src/**/*.mjs',
    '**/app-module-*/src/**/*.cjs',
  ],
  defaultSeverity: 'error',

  async check(files: string[], _config: Config): Promise<Violation[]> {
    const violations: Violation[] = []

    for (const file of files) {
      const root = moduleRootOf(file)
      if (root === undefined) {
        continue
      }
      const folder = srcFolderOf(root, file)
      if (folder === undefined) {
        continue
      }

      for (const { spec, line } of importSpecifiers(readFileSync(file, 'utf-8'))) {
        if (folder === 'commons' && isNodeSpecifier(spec)) {
          violations.push({ file, line, message: `src/commons must not import the Node builtin "${spec}" (it is shared with the browser-side dsl-components). Move that code to src/backend.` })
        }
        if (folder === 'dsl-scenarios' && isNodeSpecifier(spec)) {
          violations.push({ file, line, message: `src/dsl-scenarios must not import the Node builtin "${spec}" (it runs in the browser). Keep the mock backend to plain objects and browser APIs; share types and data through src/commons.` })
        }
        if (spec.startsWith('.')) {
          const target = srcFolderOf(root, resolve(dirname(file), spec))
          if (target !== undefined && FORBIDDEN_FOLDER_IMPORTS[folder].includes(target)) {
            violations.push({ file, line, message: `src/${folder} must not import from src/${target} ("${spec}"). Move what both sides need to src/commons.` })
          }
        }
      }
    }

    return violations
  },
}
