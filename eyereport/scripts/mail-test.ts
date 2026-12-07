import 'dotenv/config'
import { createSmtpTransport, explainMailError, mailFromProblem, resolveFrom } from '../src/lib/mail-transport'
import { MAIL_METHOD_INVALID, brevoKeyProblem, explainBrevoError, mailMethod, sendViaBrevo } from '../src/lib/brevo'

/**
 * Sends one test email the way the app sends (MAIL_METHOD: Brevo's web API or SMTP) and explains any failure.
 * On cPanel: Setup Node.js App → EyeReport → Run JS script → eyereport:mail-test.
 * Goes to MAIL_TEST_TO if set, otherwise to the sending mailbox itself (SMTP_USER).
 */
async function viaBrevo(env: NodeJS.ProcessEnv) {
  const problem =
    (env.BREVO_API_KEY?.trim() ? null : 'Not set: BREVO_API_KEY (Brevo → SMTP & API → API Keys).') ??
    (env.MAIL_FROM?.trim() ? null : 'Not set: MAIL_FROM (the sender name, e.g. EyeReport).') ??
    brevoKeyProblem(env.BREVO_API_KEY) ?? mailFromProblem(env)
  if (problem) {
    console.error(problem)
    process.exit(1)
  }
  const from = resolveFrom(env)!
  const to = env.MAIL_TEST_TO?.trim() || from.address
  console.log('Method: Brevo web API' + (env.MAIL_METHOD?.trim() ? ' (MAIL_METHOD=api)' : '') + '.')
  console.log(`Sending a test email to ${to} through Brevo's web API, from ${from.address}…`)
  try {
    await sendViaBrevo(env.BREVO_API_KEY!, { from, to, subject: 'EyeReport mail test', text: 'If you can read this, EyeReport can send sign-in codes.' })
    console.log('Accepted by Brevo. Check the inbox (and spam) of ' + to + '. Brevo → Transactional → Logs shows what happened to it.')
  } catch (err) {
    if (/unrecogni[sz]ed IP/i.test(String((err as Error).message))) {
      const ip = /IP address ([0-9a-f.:]+)/i.exec((err as Error).message)?.[1]
      if (ip) console.error(`This server's IP address, as Brevo sees it: ${ip}`)
    }
    console.error('Not sent: ' + explainBrevoError(err))
    process.exit(1)
  }
}

async function main() {
  const env = process.env
  const method = mailMethod(env)
  if (method === 'invalid') {
    console.error(MAIL_METHOD_INVALID)
    process.exit(1)
  }
  if (method === 'api') return viaBrevo(env)
  console.log('Method: SMTP' + (env.MAIL_METHOD?.trim() ? ' (MAIL_METHOD=smtp)' : '') + '.')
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
