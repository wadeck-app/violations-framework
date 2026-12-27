import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import type { Rule, Violation } from '../types.js'

export type Config = {
  /** Files with fewer significant lines (non-blank, non-comment) are ignored. Default 15. */
  minLines?: number
  /** Share (0..1) of the smaller file's line windows found in another file to call it a near-duplicate. Default 0.8. */
  similarity?: number
}

const DEFAULT_MIN_LINES = 15
const DEFAULT_SIMILARITY = 0.8
// A window is 4 consecutive significant lines; one shared window is weak evidence, many are strong.
const WINDOW = 4
// A window present in more files than this is boilerplate (license header, imports), not evidence of a copy.
const MAX_FILES_PER_WINDOW = 8

const EXCLUDED_PATH_RE = /(?:\.(?:test|spec|stories|d|min|generated|g)\.[a-z]+$|\.d\.ts$|[\\/](?:__tests__|generated|dist|node_modules|bin|obj)[\\/])/i
const COMMENT_ONLY_RE = /^(?:\/\/|\/\*|\*|#)/

type Source = { file: string; lines: string[]; windows: Set<string>; hash: string }

function significantLines(text: string): string[] {
  const result: string[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    // One- or two-character lines ("}", "{", ");") carry no identity.
    if (line.length <= 2 || COMMENT_ONLY_RE.test(line)) {
      continue
    }
    result.push(line)
  }
  return result
}

function windowsOf(lines: string[]): Set<string> {
  const windows = new Set<string>()
  for (let i = 0; i + WINDOW <= lines.length; i++) {
    windows.add(createHash('sha1').update(lines.slice(i, i + WINDOW).join('\n')).digest('hex'))
  }
  return windows
}

function fixHint(original: string): string {
  return `Fix: keep one copy and import it from the other place (a shared package if they live in different packages), then delete this file. Original: ${original}`
}

export const rule: Rule<Config> = {
  id: 'shared/no-duplicate-code',
  tags: 'shared',
  defaultScope: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.cs'],
  defaultSeverity: 'warning',

  async check(files: string[], config: Config): Promise<Violation[]> {
    const minLines = config.minLines ?? DEFAULT_MIN_LINES
    const similarity = config.similarity ?? DEFAULT_SIMILARITY
    const violations: Violation[] = []

    const sources: Source[] = []
    for (const file of [...files].sort()) {
      if (EXCLUDED_PATH_RE.test(file)) {
        continue
      }
      let text: string
      try {
        text = await readFile(file, 'utf8')
      } catch {
        continue
      }
      const lines = significantLines(text)
      if (lines.length < minLines) {
        continue
      }
      sources.push({ file, lines, windows: windowsOf(lines), hash: createHash('sha1').update(lines.join('\n')).digest('hex') })
    }

    // (a) identical (ignoring blank lines, comments and indentation): the first path is the original.
    const firstByHash = new Map<string, Source>()
    const identical = new Set<string>()
    for (const source of sources) {
      const original = firstByHash.get(source.hash)
      if (original === undefined) {
        firstByHash.set(source.hash, source)
        continue
      }
      identical.add(source.file)
      violations.push({
        file: source.file,
        line: 1,
        message: `Identical to ${original.file} (${source.lines.length} significant lines). ${fixHint(original.file)}`,
      })
    }

    // (b) near-duplicates: count shared windows per pair through an inverted index.
    const filesByWindow = new Map<string, number[]>()
    sources.forEach((source, index) => {
      for (const window of source.windows) {
        const list = filesByWindow.get(window)
        if (list) {
          list.push(index)
        } else {
          filesByWindow.set(window, [index])
        }
      }
    })
    const shared = new Map<number, Map<number, number>>()
    for (const list of filesByWindow.values()) {
      if (list.length < 2 || list.length > MAX_FILES_PER_WINDOW) {
        continue
      }
      for (let a = 0; a < list.length; a++) {
        for (let b = a + 1; b < list.length; b++) {
          const first = list[a]!
          const second = list[b]!
          const row = shared.get(second) ?? new Map<number, number>()
          row.set(first, (row.get(first) ?? 0) + 1)
          shared.set(second, row)
        }
      }
    }
    for (const [secondIndex, row] of shared) {
      const second = sources[secondIndex]!
      if (identical.has(second.file)) {
        continue
      }
      // One report per file: its best match among the files sorted before it.
      let bestIndex = -1
      let bestRatio = 0
      for (const [firstIndex, count] of row) {
        const first = sources[firstIndex]!
        if (first.hash === second.hash) {
          continue
        }
        const ratio = count / Math.min(first.windows.size, second.windows.size)
        if (ratio > bestRatio) {
          bestRatio = ratio
          bestIndex = firstIndex
        }
      }
      if (bestIndex >= 0 && bestRatio >= similarity) {
        const original = sources[bestIndex]!
        violations.push({
          file: second.file,
          line: 1,
          message: `Near-duplicate of ${original.file} (${Math.round(bestRatio * 100)}% of the smaller file's code is shared). ${fixHint(original.file)}`,
        })
      }
    }

    return violations
  },
}
