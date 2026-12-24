import 'server-only'
import { db, schema } from '@/db'
import type { ModerationAction } from './moderation'

export type AuditAction =
  | 'auth.login'
  | 'auth.logout'
  | 'auth.password_changed'
  | 'user.created'
  | 'user.deactivated'
  | 'user.reactivated'
  | 'user.password_reset'
  | 'user.role_changed'
  | 'report.note'
  | 'report.council_set'
  | 'report.contact_viewed'
  | 'report.reporter_replied'
  | 'report.eyetv_sent'
  | 'report.eyetv_decision'
  | 'report.deleted_retention'
  | 'settings.changed'
  | 'rating.comment_approved'
  | 'rating.comment_rejected'
  | 'rating.rater_viewed'
  | 'project.published'
  | 'project.rejected'
  | 'project.unpublished'
  | 'project.merged'
  | 'project.update_approved'
  | 'project.update_rejected'
  | 'project.contributors_viewed'
  | 'directory.fact_added'
  | 'directory.fact_withdrawn'
  | 'directory.imported'
  | `report.${ModerationAction}`

export const AUDIT_LABELS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.logout': 'Signed out',
  'auth.password_changed': 'Changed their password',
  'user.created': 'Created staff account',
  'user.deactivated': 'Deactivated staff account',
  'user.reactivated': 'Reactivated staff account',
  'user.password_reset': 'Reset staff password',
  'user.role_changed': 'Changed staff role',
  'report.note': 'Added an internal note',
  'report.council_set': 'Set the local government',
  'report.contact_viewed': "Viewed the reporter's contact details",
  'report.reporter_replied': 'Reporter replied with more details',
  'report.eyetv_sent': 'Sent the video to Eye TV',
  'report.eyetv_decision': 'Eye TV editor decided',
  'report.deleted_retention': 'Deleted: rejected more than a year ago',
  'report.start_review': 'Started review',
  'report.request_info': 'Asked the reporter for more details',
  'report.approve': 'Approved',
  'report.publish': 'Published',
  'report.unpublish': 'Unpublished',
  'report.reject': 'Did not publish',
  'report.duplicate': 'Marked as duplicate',
  'report.spam': 'Marked as spam',
  'report.forward': 'Recorded as passed to an agency',
  'report.resolve': 'Marked as resolved',
  'report.reopen': 'Reopened for review',
  'settings.changed': 'Changed a site setting',
  'rating.comment_approved': 'Approved a rating comment',
  'rating.comment_rejected': 'Did not publish a rating comment',
  'rating.rater_viewed': 'Viewed who wrote a rating comment',
  'project.published': 'Published a project',
  'project.rejected': 'Did not publish a project',
  'project.unpublished': 'Unpublished a project',
  'project.merged': 'Merged a duplicate project',
  'project.update_approved': 'Approved project evidence',
  'project.update_rejected': 'Did not show project evidence',
  'project.contributors_viewed': 'Viewed who sent a project',
  'directory.fact_added': 'Added a council figure',
  'directory.fact_withdrawn': 'Withdrew a council figure',
  'directory.imported': 'Imported council figures',
}

type Tx = Pick<typeof db, 'insert'>

export async function recordAudit(
  actor: { id: string | null; name: string },
  action: AuditAction,
  target: { type: 'report' | 'staff' | 'auth' | 'settings' | 'rating' | 'project' | 'council'; id?: string | null; label?: string | null },
  notes?: string | null,
  tx: Tx = db,
) {
  await tx.insert(schema.auditLog).values({
    actorId: actor.id,
    actorName: actor.name,
    action,
    targetType: target.type,
    targetId: target.id ?? null,
    targetLabel: target.label?.slice(0, 200) ?? null,
    notes: notes?.slice(0, 2000) ?? null,
  })
}
