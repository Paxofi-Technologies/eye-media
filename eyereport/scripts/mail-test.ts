import 'dotenv/config'
import { createSmtpTransport, explainMailError, mailFromProblem, resolveFrom } from '../src/lib/mail-transport'

/**
 * Sends one test email with the app's SMTP settings and explains any failure.
 * On cPanel: Setup Node.js App → EyeReport → Run JS script → eyereport:mail-test.
 * Goes to MAIL_TEST_TO if set, otherwise to the sending mailbox itself (SMTP_USER).
 */
async function main() {
  const env = process.env
  const missing = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'].filter((k) => !env[k]?.trim())
  if (missing.length) {
    console.error(`Not set: ${missing.join(', ')}. Add them under Environment variables, Save, and run this again.`)
    process.exit(1)
  }
  const fromProblem = mailFromProblem(env.MAIL_FROM, env.SMTP_USER)
  if (fromProblem) {
    console.error(fromProblem)
    process.exit(1)
  }
  const to = (env.MAIL_TEST_TO || env.SMTP_USER)!.trim()
  const via = `${env.SMTP_HOST!.trim()}:${env.SMTP_PORT || 465}${env.SMTP_TLS_SERVERNAME ? ` (certificate name ${env.SMTP_TLS_SERVERNAME.trim()})` : ''}`
  console.log(`Sending a test email to ${to} through ${via}…`)
  const t = createSmtpTransport(env)
  try {
    await t.verify()
    await t.sendMail({ from: resolveFrom(env.MAIL_FROM, env.SMTP_USER)!, to, subject: 'EyeReport mail test', text: 'If you can read this, EyeReport can send sign-in codes.' })
    console.log('Sent. Check the inbox (and spam) of ' + to + '.')
  } catch (err) {
    console.error('Not sent: ' + explainMailError(err))
    process.exit(1)
  } finally {
    t.close()
  }
}

void main()
