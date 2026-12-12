import { readFileSync } from 'node:fs'
import type { Rule, Violation } from '../types.js'
import { importSpecifiers, isReactSpecifier, moduleRootOf, srcFolderOf } from './layout.js'

export type Config = Record<never, never>

// React lives only in src/dsl-components and src/dsl-forks (built into the module's dsl-lib). JSX files (.tsx/.jsx) are
// forbidden everywhere else under src, and src/backend and src/commons must not import react/react-dom.
// Mirrors `app-core-cli check`; test files are not exempt there either.
export const rule: Rule<Config> = {
  id: 'app-module/no-react',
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

      if (/\.[jt]sx$/.test(file) && folder !== 'dsl-components' && folder !== 'dsl-forks' && folder !== 'dsl-views') {
        violations.push({ file, line: 1, message: `JSX files are only allowed in src/dsl-components and src/dsl-forks, found one in src/${folder}. Move the component there, or rename the file to .ts/.js if it has no JSX.` })
      }
      if (folder === 'backend' || folder === 'commons') {
        for (const { spec, line } of importSpecifiers(readFileSync(file, 'utf-8'))) {
          if (isReactSpecifier(spec)) {
            violations.push({ file, line, message: `src/${folder} must not import "${spec}". Move the React code to src/dsl-components.` })
          }
        }
      }
    }

    return violations
  },
}
