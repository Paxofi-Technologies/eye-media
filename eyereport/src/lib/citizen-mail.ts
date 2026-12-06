import 'server-only'
import { CODE_TTL_MS } from './otp'
import { simpleMail, type Mail } from './mail'
import { siteUrl } from './site'

const minutes = CODE_TTL_MS / 60_000

export function codeMail(to: string, name: string, code: string, purpose: 'join' | 'login'): Mail {
  return simpleMail(to, `${code} is your EyeReport code`, {
    paragraphs: [
      `Hello ${name},`,
      purpose === 'join'
        ? `Enter this code to confirm your email and finish creating your EyeReport account. It works for ${minutes} minutes.`
        : `Enter this code to sign in to EyeReport. It works for ${minutes} minutes.`,
      'Never share this code. Eye Media staff will never ask you for it. If you did not ask for it, ignore this email: nobody can sign in without the code.',
    ],
    code,
  })
}

/** Sent instead of a code when someone tries to join with an email or phone number that already has an account. */
export function alreadyRegisteredMail(to: string, sameAccount: boolean): Mail {
  return simpleMail(to, 'Your EyeReport account', {
    paragraphs: sameAccount
      ? [
          'Someone, probably you, tried to create an EyeReport account with this email address, but you already have one.',
          'Sign in with your phone number instead. We will email you a code.',
          'If this was not you, you can ignore this email.',
        ]
      : [
          'Someone, probably you, tried to create an EyeReport account with this email address. We could not create it, because the email address or the phone number entered is already used by another account.',
          'If you already have an account, sign in with its phone number. If the phone number is yours and you did not create that account, reply to this email and our team will help.',
        ],
    link: { href: `${siteUrl()}/login`, label: 'Sign in to EyeReport' },
  })
}

/** Tells a reporter their report moved on. Messages from editors are quoted; internal notes never are. */
export function statusMail(to: string, name: string, reference: string, title: string, status: string, message?: string | null): Mail {
  const lead: Record<string, string> = {
    needs_info: 'An editor needs a few more details about your report before it can be published.',
    published: 'Your report has been checked and is now published. Thank you for reporting.',
    rejected: 'An editor has reviewed your report and it will not be published.',
    forwarded: 'Your report has been passed to the authority responsible.',
    resolved: 'The problem you reported has been marked as resolved.',
  }
  return simpleMail(to, `Your EyeReport report ${reference}`, {
    paragraphs: [
      `Hello ${name},`,
      `${lead[status] ?? 'There is news about your report.'} (“${title}”, ${reference})`,
      ...(message ? [`Message from the editor: ${message}`] : []),
      status === 'needs_info' ? 'Open your report to reply.' : 'You can follow your report in your EyeReport account.',
    ],
    link: { href: `${siteUrl()}/reports/${reference}`, label: 'Open your report' },
  })
}
