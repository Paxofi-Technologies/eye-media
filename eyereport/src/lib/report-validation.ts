import { z } from 'zod'
import { randomCode } from './ids'
import { findCouncil } from './councils'

export const NG_STATES = [
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo',
  'Ekiti', 'Enugu', 'FCT (Abuja)', 'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos',
  'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara',
] as const

export const MAX_PHOTOS = 5
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024
/** One short video per report or project update (D42), sent straight to Mux. */
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024
export const MAX_VIDEO_SECONDS = 5 * 60
/** Photos are shrunk on the phone to this longest side before upload, to save data. */
export const PHOTO_MAX_SIDE = 2048

const LAGOS_OFFSET_MS = 60 * 60_000 // WAT is UTC+1 all year

/** "2026-12-07T14:30" typed in Lagos time → the moment in UTC. */
export function parseLagosLocal(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!m) return null
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number]
  const utc = Date.UTC(y, mo - 1, d, h, mi) - LAGOS_OFFSET_MS
  const back = new Date(utc + LAGOS_OFFSET_MS)
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null
  return new Date(utc)
}

/** The other way, for the form's default value. */
export function toLagosLocal(at: Date): string {
  return new Date(at.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 16)
}

export const optional = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label}: use ${max} characters or fewer.`)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .default(null)

export const coord = (min: number, max: number) =>
  z
    .union([z.literal(''), z.coerce.number().min(min).max(max)])
    .nullable()
    .default(null)
    .transform((v) => (v === '' || v == null ? null : Math.round(v * 1e6) / 1e6))

export function reportSchema(now = new Date()) {
  return z
    .object({
      category: z.string().min(1, 'Choose what kind of incident this is.').max(60),
      title: z.string().trim().min(5, 'Give your report a short title (at least 5 characters).').max(150, 'Keep the title under 150 characters.'),
      description: z
        .string()
        .trim()
        .min(20, 'Describe what happened in a few sentences (at least 20 characters).')
        .max(5000, 'Keep the description under 5,000 characters.'),
      occurredAt: z.string().transform((v, ctx) => {
        const at = parseLagosLocal(v)
        if (!at) {
          ctx.addIssue({ code: 'custom', message: 'Enter the date and time it happened.' })
          return z.NEVER
        }
        if (at.getTime() > now.getTime() + 10 * 60_000) {
          ctx.addIssue({ code: 'custom', message: 'The time cannot be in the future.' })
          return z.NEVER
        }
        if (at.getTime() < now.getTime() - 366 * 86_400_000) {
          ctx.addIssue({ code: 'custom', message: 'Reports must be about the last 12 months.' })
          return z.NEVER
        }
        return at
      }),
      state: z.enum(NG_STATES, { error: 'Choose the state.' }),
      council: z.string().trim().max(80).default(''),
      area: optional(120, 'Area or neighbourhood'),
      locationText: z.string().trim().min(3, 'Say where it happened: a street, landmark or address.').max(200, 'Keep the location under 200 characters.'),
      pollingUnit: optional(120, 'Polling unit'),
      latitude: coord(-90, 90),
      longitude: coord(-180, 180),
      accuracy: z
        .union([z.literal(''), z.coerce.number().min(0).max(100_000)])
        .nullable()
        .default(null)
        .transform((v) => (v === '' || v == null ? null : Math.round(v))),
      showName: z
        .union([z.literal('on'), z.null()])
        .default(null)
        .transform((v) => v === 'on'),
      truthful: z.literal('on', { error: 'Please confirm that this report is true to the best of your knowledge.' }),
      photos: z.array(z.uuid()).max(MAX_PHOTOS, `Add at most ${MAX_PHOTOS} photos.`).default([]),
    })
    .superRefine((v, ctx) => {
      if (!findCouncil(v.state, v.council)) ctx.addIssue({ code: 'custom', path: ['council'], message: 'Choose the local government (LGA or LCDA).' })
    })
    .transform((v) => (v.latitude == null || v.longitude == null ? { ...v, latitude: null, longitude: null, accuracy: null } : v))
}

export type ReportInput = z.output<ReturnType<typeof reportSchema>>

/** E.g. ER-7K4P2Q. 32^6 ≈ 1 billion; a clash is retried by the caller. */
export const newReference = () => `ER-${randomCode(6)}`

export const STATUS_LABEL: Record<string, string> = {
  submitted: 'Submitted',
  under_review: 'Under review',
  needs_info: 'More information needed',
  approved: 'Approved',
  published: 'Published',
  rejected: 'Not published',
  duplicate: 'Already reported',
  spam: 'Not accepted',
  forwarded: 'Passed to the authorities',
  resolved: 'Resolved',
}

export const STATUS_HELP: Record<string, string> = {
  submitted: 'We have your report. An editor will look at it soon.',
  under_review: 'An editor is checking your report.',
  needs_info: 'An editor needs more details from you. See the message below.',
  approved: 'Your report has been approved and will be published shortly.',
  published: 'Your report is published.',
  rejected: 'After review, your report was not published.',
  duplicate: 'Someone else has already reported this. We are following it up there.',
  spam: 'This report was not accepted.',
  forwarded: 'Your report is published and we have passed it to the authority responsible.',
  resolved: 'The problem you reported has been dealt with. Thank you.',
}
