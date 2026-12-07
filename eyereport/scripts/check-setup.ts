import 'dotenv/config'
import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { checkSetup } from '../src/lib/setup-check'
import { databaseUrlProblem } from './migrate'

/**
 * Checks the EyeReport settings on cPanel: Setup Node.js App → Run JS script → eyereport:check-setup.
 * Prints OK / CHECK / WRONG per variable, never a value.
 */
async function main() {
  const lines = checkSetup(process.env, databaseUrlProblem)
  const dir = process.env.STORAGE_DIR?.trim()
  if (dir) {
    try {
      if (!(await stat(dir)).isDirectory()) throw new Error()
      await access(dir, constants.W_OK)
      lines.push({ name: 'STORAGE_DIR', level: 'ok', note: 'Folder exists and can be written.' })
    } catch {
      lines.push({ name: 'STORAGE_DIR', level: 'error', note: 'That folder does not exist or cannot be written. Create it in File Manager (step 6).' })
    }
  }
  const tag = { ok: 'OK   ', warn: 'CHECK', error: 'WRONG' } as const
  for (const l of lines) console.log(`${tag[l.level]}  ${l.name.padEnd(20)} ${l.note}`)
  const secretLine = lines.find((l) => l.name === 'IP_HASH_SECRET')
  if (secretLine && secretLine.level !== 'ok') {
    console.log(`\nA new IP_HASH_SECRET you can paste in (letters and numbers only): ${randomBytes(32).toString('hex')}`)
  }
  const wrong = lines.filter((l) => l.level === 'error').length
  console.log(wrong ? `\n${wrong} setting(s) to fix. Save, Restart, and run this again.` : '\nAll settings look right. Run eyereport:mail-test to check email.')
  if (wrong) process.exitCode = 1
}

void main()
