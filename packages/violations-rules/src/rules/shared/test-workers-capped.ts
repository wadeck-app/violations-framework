import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { Rule, Violation } from '../types.js'

export type Config = Record<never, never>

type Runner = {
  name: string
  // Matches one shell command of a package.json script that starts this runner.
  command: RegExp
  // Command-line flags that cap the workers.
  cliCap: RegExp
  // Config file names, empty when the runner takes no config file for this.
  configs: string[]
  configCap: RegExp
  fix: string
}

const CONFIG_EXTENSIONS = ['ts', 'mts', 'cts', 'js', 'mjs', 'cjs']
const configNames = (base: string): string[] => CONFIG_EXTENSIONS.map((ext) => `${base}.config.${ext}`)

// `maxWorkers: undefined` alone is the uncapped default, so it does not count.
const VITEST_CAP = /\b(?:maxWorkers|maxForks|maxThreads)\s*:(?!\s*undefined\b)|\bfileParallelism\s*:\s*false\b|\bsingle(?:Fork|Thread)\s*:\s*true\b/

const RUNNERS: Runner[] = [
  {
    name: 'vitest',
    command: /(?:^|\s|\/)vitest(?:\s|$)/,
    cliCap: /--(?:maxWorkers|max-workers|no-file-parallelism|fileParallelism=false)\b/,
    configs: [...configNames('vitest'), ...configNames('vite')],
    configCap: VITEST_CAP,
    fix: "in vitest.config.ts (create it if missing) set test: { maxWorkers: process.env.CI ? undefined : 2 }",
  },
  {
    name: 'jest',
    command: /(?:^|\s|\/)jest(?:\s|$)/,
    cliCap: /--(?:maxWorkers|max-workers|runInBand)\b|\s-(?:i|w)(?:\s|=|\d|$)/,
    configs: configNames('jest'),
    configCap: /\bmaxWorkers["']?\s*:(?!\s*undefined\b)/,
    fix: "in jest.config.js (create it if missing) set maxWorkers: process.env.CI ? undefined : 2",
  },
  {
    name: 'playwright',
    command: /(?:^|\s|\/)playwright\s+test(?:\s|$)/,
    cliCap: /--workers\b|\s-j(?:\s|=|\d)/,
    configs: configNames('playwright'),
    configCap: /\bworkers\s*:(?!\s*undefined\b)/,
    fix: "in playwright.config.ts (create it if missing) set workers: process.env.CI ? undefined : 2",
  },
  {
    name: 'node --test',
    command: /(?:^|\s|\/)(?:node|tsx)\s(?:.*\s)?--test(?:\s|$)/,
    cliCap: /--test-concurrency[=\s]\d/,
    configs: [],
    configCap: /(?!)/,
    fix: 'add --test-concurrency=2 to the script command (node has no config file for it)',
  },
]

async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return undefined
  }
}

const stripComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

// The config file and the files it imports by relative path (shared presets).
async function configCaps(path: string, cap: RegExp): Promise<boolean> {
  const text = stripComments((await readText(path)) ?? '')
  if (cap.test(text)) {
    return true
  }
  for (const match of text.matchAll(/(?:from|require\()\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const base = resolve(dirname(path), match[1]!)
    const bare = base.replace(/\.[cm]?js$/, '')
    for (const candidate of [base, ...CONFIG_EXTENSIONS.map((ext) => `${bare}.${ext}`)]) {
      const imported = await readText(candidate)
      if (imported !== undefined && cap.test(stripComments(imported))) {
        return true
      }
    }
  }
  return false
}

// Runners look for their config upwards: nearest directory holding one, stopping at the repository root.
function findConfig(startDir: string, names: string[]): string | undefined {
  let dir = startDir
  while (names.length > 0) {
    const found = names.map((name) => join(dir, name)).find((path) => existsSync(path))
    if (found !== undefined) {
      return found
    }
    if (existsSync(join(dir, '.git')) || dirname(dir) === dir) {
      break
    }
    dir = dirname(dir)
  }
  return undefined
}

export const rule: Rule<Config> = {
  id: 'shared/test-workers-capped',
  tags: 'shared',
  defaultScope: ['**/package.json'],
  defaultSeverity: 'error',

  async check(files: string[], _config: Config): Promise<Violation[]> {
    const violations: Violation[] = []

    for (const file of files) {
      const text = await readText(file)
      if (text === undefined) {
        continue
      }
      let scripts: Record<string, unknown>
      try {
        scripts = (JSON.parse(text) as { scripts?: Record<string, unknown> }).scripts ?? {}
      } catch (error) {
        violations.push({ file, line: 1, message: `cannot check test workers, invalid JSON: ${(error as Error).message}. Fix the syntax of this package.json.` })
        continue
      }
      const lines = text.split('\n')

      for (const [scriptName, script] of Object.entries(scripts)) {
        if (typeof script !== 'string') {
          continue
        }
        // One report per runner and script, however many commands of the script start it.
        const reported = new Set<string>()
        for (const command of script.split(/&&|\|\||;|\|/)) {
          const runner = RUNNERS.find((candidate) => candidate.command.test(command))
          if (runner === undefined || reported.has(runner.name) || runner.cliCap.test(command)) {
            continue
          }
          const explicit = /(?:--config|\s-c)[=\s]+["']?([^\s"']+)/.exec(command)?.[1]
          const configPath = runner.configs.length === 0 ? undefined : explicit ? resolve(dirname(file), explicit) : findConfig(dirname(file), runner.configs)
          if (configPath !== undefined && (await configCaps(configPath, runner.configCap))) {
            continue
          }
          const line = lines.findIndex((candidate) => candidate.includes(`"${scriptName}"`)) + 1
          reported.add(runner.name)
          violations.push({
            file,
            line: Math.max(line, 1),
            message: `script "${scriptName}" runs ${runner.name} without a cap on local workers, so it takes every core of the machine. Fix: ${runner.fix}.`,
          })
        }
      }
    }

    return violations
  },
}
