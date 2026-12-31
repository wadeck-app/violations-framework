import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { stripComments } from './strip-comments.js'

describe('stripComments', () => {
  it('does not open a block comment from a /* written in a line comment or a string', () => {
    const source = "// imports '#<folder>/*.js'\nconst a = { maxWorkers: 2, exclude: ['**/node_modules/**'] }\n"
    assert.equal(stripComments(source), "\nconst a = { maxWorkers: 2, exclude: ['**/node_modules/**'] }\n")
  })

  it('removes line and block comments, keeping // inside strings', () => {
    assert.equal(stripComments("/* a // b */const url = 'http://x' // tail\n"), "const url = 'http://x' \n")
  })
})
