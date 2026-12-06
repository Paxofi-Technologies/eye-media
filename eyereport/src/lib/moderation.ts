import type { ReportStatus } from '@/db/schema'
import type { Permission } from './rbac'

/**
 * What staff can do to a report, from which statuses, and with which permission (SRS FR-03, FR-22, FR-23).
 * Pure, so the rules are unit-tested; the server action applies them inside a transaction.
 */
export const MODERATION_ACTIONS = [
  'start_review',
  'request_info',
  'approve',
  'publish',
  'unpublish',
  'reject',
  'duplicate',
  'spam',
  'forward',
  'resolve',
  'reopen',
] as const
export type ModerationAction = (typeof MODERATION_ACTIONS)[number]

type Rule = {
  from: readonly ReportStatus[]
  to: ReportStatus
  permission: Permission
  label: string
  /** What the form must carry. */
  needs?: 'message' | 'duplicateOf' | 'agency'
  /** The reporter gets an email about it. */
  notify?: boolean
}

const OPEN: readonly ReportStatus[] = ['submitted', 'under_review', 'needs_info']

export const RULES: Record<ModerationAction, Rule> = {
  start_review: { from: ['submitted', 'needs_info'], to: 'under_review', permission: 'queue.moderate', label: 'Start review' },
  request_info: { from: ['submitted', 'under_review'], to: 'needs_info', permission: 'queue.moderate', label: 'Ask the reporter for more details', needs: 'message', notify: true },
  approve: { from: OPEN, to: 'approved', permission: 'queue.moderate', label: 'Approve' },
  publish: { from: ['approved'], to: 'published', permission: 'report.publish', label: 'Publish', notify: true },
  unpublish: { from: ['published'], to: 'approved', permission: 'report.publish', label: 'Unpublish' },
  reject: { from: [...OPEN, 'approved'], to: 'rejected', permission: 'queue.moderate', label: 'Do not publish', needs: 'message', notify: true },
  duplicate: { from: OPEN, to: 'duplicate', permission: 'queue.moderate', label: 'Mark as duplicate', needs: 'duplicateOf' },
  spam: { from: OPEN, to: 'spam', permission: 'queue.moderate', label: 'Mark as spam' },
  forward: { from: ['published'], to: 'forwarded', permission: 'report.forward', label: 'Passed to an agency', needs: 'agency', notify: true },
  resolve: { from: ['forwarded'], to: 'resolved', permission: 'report.forward', label: 'Mark as resolved', notify: true },
  reopen: { from: ['rejected', 'duplicate', 'spam'], to: 'under_review', permission: 'report.publish', label: 'Reopen for review' },
}

/** Reports the public may see once the public feed exists. */
export const PUBLIC_STATUSES: readonly ReportStatus[] = ['published', 'forwarded', 'resolved']

/** Queue tabs. */
export const QUEUE_TABS = {
  open: { label: 'To review', statuses: ['submitted', 'under_review', 'needs_info'] },
  approved: { label: 'Approved', statuses: ['approved'] },
  public: { label: 'Published', statuses: PUBLIC_STATUSES },
  closed: { label: 'Closed', statuses: ['rejected', 'duplicate', 'spam'] },
} as const satisfies Record<string, { label: string; statuses: readonly ReportStatus[] }>
export type QueueTab = keyof typeof QUEUE_TABS | 'all'

export function isModerationAction(v: unknown): v is ModerationAction {
  return typeof v === 'string' && (MODERATION_ACTIONS as readonly string[]).includes(v)
}

/** The actions open to someone with these permissions on a report in this status, in display order. */
export function availableActions(status: ReportStatus, can: (p: Permission) => boolean): ModerationAction[] {
  return MODERATION_ACTIONS.filter((a) => RULES[a].from.includes(status) && can(RULES[a].permission))
}

export type ModerationCheck = { ok: true; to: ReportStatus } | { ok: false; error: 'forbidden' | 'wrong_status' | 'missing_message' | 'missing_duplicate' | 'missing_agency' }

export function checkModeration(
  action: ModerationAction,
  status: ReportStatus,
  can: (p: Permission) => boolean,
  input: { message?: string; duplicateOf?: string; agency?: string },
): ModerationCheck {
  const rule = RULES[action]
  if (!can(rule.permission)) return { ok: false, error: 'forbidden' }
  if (!rule.from.includes(status)) return { ok: false, error: 'wrong_status' }
  if (rule.needs === 'message' && !input.message?.trim()) return { ok: false, error: 'missing_message' }
  if (rule.needs === 'duplicateOf' && !input.duplicateOf?.trim()) return { ok: false, error: 'missing_duplicate' }
  if (rule.needs === 'agency' && !input.agency?.trim()) return { ok: false, error: 'missing_agency' }
  return { ok: true, to: rule.to }
}
