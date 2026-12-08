import type { StaffRole } from '@/db/schema'

/**
 * EyeReport staff permissions, checked by every staff page and action (as Eye TV's rbac.ts). Hiding a button is
 * only cosmetic; the server checks again.
 */
export const PERMISSIONS = [
  'queue.view', // see the review queue and reports
  'queue.moderate', // review, ask for details, approve, reject, mark duplicate or spam, add notes
  'report.publish', // publish, unpublish, reopen a closed report
  'report.forward', // record that a report was passed to an agency, and its outcome
  'audit.view',
  'users.manage',
  'settings.manage', // site settings, e.g. switching council ratings on
  'directory.edit', // council figures: chairman, population, allocations (D41)
] as const
export type Permission = (typeof PERMISSIONS)[number]

const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  admin: PERMISSIONS,
  editor: ['queue.view', 'queue.moderate', 'report.publish', 'report.forward', 'audit.view', 'directory.edit'],
  moderator: ['queue.view', 'queue.moderate'],
}

export const ROLE_LABELS: Record<StaffRole, string> = {
  admin: 'Administrator',
  editor: 'Editor',
  moderator: 'Moderator',
}

export const ROLE_HELP: Record<StaffRole, string> = {
  admin: 'Everything, including staff accounts and site settings.',
  editor: 'Reviews, publishes, records agency follow-up, keeps council figures up to date, sees the activity log.',
  moderator: 'Reviews reports and approves them for an editor to publish.',
}

export function can(role: StaffRole | null | undefined, permission: Permission): boolean {
  return !!role && ROLE_PERMISSIONS[role].includes(permission)
}
