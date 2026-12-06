import { describe, expect, it } from 'vitest'
import { databaseUrlProblem } from './migrate'

describe('databaseUrlProblem', () => {
  it('accepts a normal address and an encoded password', () => {
    expect(databaseUrlProblem('mysql://u:p@localhost:3306/db')).toBeNull()
    expect(databaseUrlProblem('mysql://u:p%23ss@localhost:3306/db')).toBeNull()
  })
  it('explains each common mistake without repeating the value', () => {
    const secret = 'mysql://u:se#cret@localhost:3306/db'
    const msg = databaseUrlProblem(secret)!
    expect(msg).toContain('%23')
    expect(msg).not.toContain('se#cret')
    expect(databaseUrlProblem(undefined)).toContain('not set')
    expect(databaseUrlProblem(' mysql://u:p@localhost/db')).toContain('space')
    expect(databaseUrlProblem('localhost')).toContain('mysql://')
    expect(databaseUrlProblem('mysql://u:p@localhost:3306/')).toContain('database name')
  })
})
