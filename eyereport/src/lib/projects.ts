import { z } from 'zod'
import { PROJECT_PROGRESS, PROJECT_TYPES } from '@/db/schema'
import { findCouncil } from './councils'
import { randomCode } from './ids'
import { MAX_PHOTOS, NG_STATES, coord, optional, parseLagosLocal } from './report-validation'

/**
 * Government projects citizens track (SRS v1.3 FR-17, decision D40). Pure rules, safe in the browser.
 */
export type ProjectType = (typeof PROJECT_TYPES)[number]
export type Progress = (typeof PROJECT_PROGRESS)[number]

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  road: 'Road or bridge',
  borehole: 'Borehole or water scheme',
  clinic: 'Health centre or clinic',
  school: 'School',
  market: 'Market or motor park',
  drainage: 'Drainage or erosion control',
  other: 'Something else',
}

export const PROGRESS_LABELS: Record<Progress, string> = {
  completed: 'Completed',
  ongoing: 'Work ongoing',
  stalled: 'Stalled',
  abandoned: 'Abandoned',
  no_work: 'No work done',
}

export const PROGRESS_HELP: Record<Progress, string> = {
  completed: 'Finished and in use.',
  ongoing: 'Workers or machines were on site recently.',
  stalled: 'Started, but no work for some weeks.',
  abandoned: 'Started, then left for months: the site is deserted.',
  no_work: 'Announced or paid for, but nothing has been done at the site.',
}

export const isProgress = (v: unknown): v is Progress => (PROJECT_PROGRESS as readonly unknown[]).includes(v)
export const isProjectType = (v: unknown): v is ProjectType => (PROJECT_TYPES as readonly unknown[]).includes(v)

/** E.g. PJ-7K4P2Q. A clash is retried by the caller. */
export const newProjectReference = () => `PJ-${randomCode(6)}`
export const PROJECT_REF = /^PJ-[0-9A-Z]{6}$/

/** The evidence part, used both for a new project and for a later update. */
function evidence(now: Date) {
  return {
    progress: z.enum(PROJECT_PROGRESS, { error: 'Choose what you saw.' }),
    note: z
      .string()
      .trim()
      .min(10, 'Say what you saw (at least 10 characters).')
      .max(2000, 'Keep this under 2,000 characters.'),
    observedAt: z.string().transform((v, ctx) => {
      const at = parseLagosLocal(v)
      if (!at) {
        ctx.addIssue({ code: 'custom', message: 'Enter the date and time you saw it.' })
        return z.NEVER
      }
      if (at.getTime() > now.getTime() + 10 * 60_000) {
        ctx.addIssue({ code: 'custom', message: 'The time cannot be in the future.' })
        return z.NEVER
      }
      if (at.getTime() < now.getTime() - 366 * 86_400_000) {
        ctx.addIssue({ code: 'custom', message: 'Evidence must be from the last 12 months.' })
        return z.NEVER
      }
      return at
    }),
    truthful: z.literal('on', { error: 'Please confirm that this is what you saw yourself.' }),
    photos: z.array(z.uuid()).max(MAX_PHOTOS, `Add at most ${MAX_PHOTOS} photos.`).default([]),
  }
}

export function updateSchema(now = new Date()) {
  return z.object(evidence(now))
}

export function projectSchema(now = new Date()) {
  const thisMonth = new Date(now.getTime() + 60 * 60_000).toISOString().slice(0, 7)
  return z
    .object({
      state: z.enum(NG_STATES, { error: 'Choose the state.' }),
      council: z.string().trim().max(80).default(''),
      title: z
        .string()
        .trim()
        .min(5, 'Name the project (at least 5 characters), e.g. “Borehole at Ward 3 primary school”.')
        .max(150, 'Keep the name under 150 characters.'),
      type: z.enum(PROJECT_TYPES, { error: 'Choose the kind of project.' }),
      locationText: z.string().trim().min(3, 'Say where the project is: a street, landmark or community.').max(200, 'Keep the location under 200 characters.'),
      latitude: coord(-90, 90),
      longitude: coord(-180, 180),
      accuracy: z
        .union([z.literal(''), z.coerce.number().min(0).max(100_000)])
        .nullable()
        .default(null)
        .transform((v) => (v === '' || v == null ? null : Math.round(v))),
      description: z
        .string()
        .trim()
        .min(20, 'Describe the project in a few sentences (at least 20 characters).')
        .max(5000, 'Keep the description under 5,000 characters.'),
      contractor: optional(150, 'Contractor'),
      budget: optional(60, 'Budget'),
      startedOn: z
        .string()
        .trim()
        .default('')
        .refine((v) => v === '' || (/^\d{4}-(0[1-9]|1[0-2])$/.test(v) && v >= '1999-01' && v <= thisMonth), 'Enter the month work started, not in the future.')
        .transform((v) => (v === '' ? null : v)),
      source: optional(300, 'Source'),
      ...evidence(now),
    })
    .superRefine((v, ctx) => {
      if (!findCouncil(v.state, v.council)) ctx.addIssue({ code: 'custom', path: ['council'], message: 'Choose the local government (LGA or LCDA).' })
      if ((v.contractor || v.budget || v.startedOn) && !v.source) {
        ctx.addIssue({ code: 'custom', path: ['source'], message: 'Say where the contractor, budget or start date comes from, e.g. “signboard at the site”.' })
      }
    })
    .transform((v) => (v.latitude == null || v.longitude == null ? { ...v, latitude: null, longitude: null, accuracy: null } : v))
}

export type ProjectInput = z.output<ReturnType<typeof projectSchema>>
export type UpdateInput = z.output<ReturnType<typeof updateSchema>>

/**
 * A project's current status: the latest approved update by when it was seen (then by when it was sent), so an old
 * photo sent late does not overwrite newer evidence.
 */
export function currentProgress<T extends { progress: Progress; observedAt: Date; createdAt: Date }>(approved: T[]): T | null {
  return approved.reduce<T | null>(
    (best, u) => (!best || u.observedAt > best.observedAt || (+u.observedAt === +best.observedAt && u.createdAt > best.createdAt) ? u : best),
    null,
  )
}
