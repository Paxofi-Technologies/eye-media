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
  const fromProblem = mailFromProblem(env)
  if (fromProblem) {
    console.error(fromProblem)
    process.exit(1)
  }
  const to = (env.MAIL_TEST_TO?.trim() || resolveFrom(env)!.address).trim()
  const via = `${env.SMTP_HOST!.trim()}:${env.SMTP_PORT || 465}${env.SMTP_TLS_SERVERNAME ? ` (certificate name ${env.SMTP_TLS_SERVERNAME.trim()})` : ''}`
  console.log(`Sending a test email to ${to} through ${via}…`)
  const t = createSmtpTransport(env)
  try {
    await t.verify()
    await t.sendMail({ from: resolveFrom(env)!, to, subject: 'EyeReport mail test', text: 'If you can read this, EyeReport can send sign-in codes.' })
    console.log('Accepted by the mail server. Check the inbox (and spam) of ' + to + '.')
    if (!env.MAIL_TEST_TO?.trim()) {
      console.log('This went to EyeReport\'s own mailbox, which proves little: set MAIL_TEST_TO to a Gmail or Yahoo address and run this again.')
    }
    console.log('If it never arrives, look it up in cPanel → Email → Track Delivery: it shows the receiving server\'s reason.')
  } catch (err) {
    console.error('Not sent: ' + explainMailError(err))
    process.exit(1)
  } finally {
    t.close()
  }
}

void main()
