import 'dotenv/config'
import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { r2Config, r2Delete, r2Get, r2Put } from '../src/lib/r2'
import { checkSetup } from '../src/lib/setup-check'
import { checkTurnstileSecret, turnstileEnabled } from '../src/lib/turnstile'
import { checkEyeTvSecret } from '../src/lib/eyetv'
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
  // With R2 set up, store, read back and delete a tiny test file, so a wrong key or bucket shows here, not on a report.
  const r2 = r2Config()
  if (r2) {
    const key = `setup-check/${randomBytes(8).toString('hex')}.txt`
    try {
      await r2Put(r2, key, Buffer.from('EyeReport setup check'), 'text/plain')
      const back = await r2Get(r2, key)
      await r2Delete(r2, key)
      if (back?.toString() !== 'EyeReport setup check') throw new Error('R2 did not give the test file back.')
      lines.push({ name: 'R2 (live test)', level: 'ok', note: 'Stored, read back and deleted a test file. Photos go to R2.' })
    } catch (e) {
      const msg = (e instanceof Error ? e.message : String(e)).replace(/\.$/, '')
      const hint = /AccessDenied|InvalidAccessKeyId|SignatureDoesNotMatch/.test(msg)
        ? ' Check the Access Key ID and Secret, and that the token has Object Read & Write on this bucket.'
        : /NoSuchBucket/.test(msg)
          ? ' Check R2_BUCKET is spelled exactly as in Cloudflare.'
          : ' Check R2_ACCOUNT_ID.'
      lines.push({ name: 'R2 (live test)', level: 'error', note: `${msg}.${hint}` })
    }
  }
  if (turnstileEnabled()) {
    const t = await checkTurnstileSecret()
    lines.push({ name: 'Turnstile (live test)', level: t.ok ? 'ok' : 'error', note: t.note })
  }
  if (lines.find((l) => l.name === 'EYE_REPORT_WEBHOOK_SECRET')?.level === 'ok') {
    const t = await checkEyeTvSecret()
    lines.push({ name: 'Eye TV (live test)', level: t.ok ? 'ok' : 'error', note: t.note })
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
