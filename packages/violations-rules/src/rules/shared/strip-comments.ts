// Strings are matched first so that a `/*` or `//` inside one is kept; matching comments in the same pass
// keeps a `/*` written in a `//` comment from opening a block comment (and the reverse).
const TOKEN_RE = /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/.*/g

/** Removes the comments of a JavaScript/TypeScript source, leaving string literals untouched. */
export function stripComments(source: string): string {
  return source.replace(TOKEN_RE, (_match, literal: string | undefined) => literal ?? '')
}
