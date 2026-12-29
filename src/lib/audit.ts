import 'server-only'
import { db, schema } from '@/db'
import type { SessionUser } from './auth'

export type AuditAction =
  | 'auth.login'
  | 'auth.logout'
  | 'video.created'
  | 'video.imported'
  | 'video.updated'
  | 'video.published'
  | 'video.unpublished'
  | 'video.status_changed'
  | 'video.deleted'
  | 'moderation.approved'
  | 'moderation.approved_channel'
  | 'channel.slot_added'
  | 'channel.slot_removed'
  | 'channel.slot_moved'
  | 'channel.day_copied'
  | 'channel.settings_updated'
  | 'channel.fallback_changed'
  | 'channel.day_filled'
  | 'channel.timetable_updated'
  | 'programme.saved'
  | 'moderation.rejected'
  | 'moderation.flagged'
  | 'live.updated'
  | 'live.started'
  | 'live.ended'
  | 'live.cancelled'
  | 'live.event_created'
  | 'live.event_updated'
  | 'live.event_deleted'
  | 'live.replay_created'
  | 'live.stream_created'
  | 'live.key_viewed'
  | 'live.key_reset'
  | 'live.simulcast_added'
  | 'live.simulcast_removed'
  | 'graphics.shown'
  | 'graphics.hidden'
  | 'graphics.settings'
  | 'graphics.logo'
  | 'schedule.created'
  | 'schedule.deleted'
  | 'user.created'
  | 'user.deactivated'
  | 'user.reactivated'

export const AUDIT_LABELS: Record<AuditAction, string> = {
  'auth.login': 'Signed in',
  'auth.logout': 'Signed out',
  'video.created': 'Created video',
  'video.imported': 'Received video from EyeReport',
  'video.updated': 'Edited metadata',
  'video.published': 'Published',
  'video.unpublished': 'Unpublished',
  'video.status_changed': 'Changed status',
  'video.deleted': 'Deleted (rejected, retention period over)',
  'moderation.approved': 'Approved & published',
  'moderation.approved_channel': 'Approved for the channel only',
  'channel.slot_added': 'Added to the channel schedule',
  'channel.slot_removed': 'Removed from the channel schedule',
  'channel.slot_moved': 'Moved in the channel schedule',
  'channel.day_filled': 'Filled a day from the timetable',
  'channel.timetable_updated': 'Changed the daily timetable',
  'programme.saved': 'Saved a programme',
  'channel.day_copied': 'Copied a channel day',
  'channel.settings_updated': 'Updated channel settings',
  'channel.fallback_changed': 'Changed the fallback playlist',
  'moderation.rejected': 'Rejected',
  'moderation.flagged': 'Flagged for senior review',
  'live.updated': 'Updated live settings',
  'live.started': 'Went live',
  'live.ended': 'Ended live stream',
  'live.cancelled': 'Cancelled live event',
  'live.event_created': 'Scheduled live event',
  'live.event_updated': 'Edited live event',
  'live.event_deleted': 'Deleted live event',
  'live.replay_created': 'Created replay from live event',
  'live.stream_created': 'Created Mux live stream',
  'live.key_viewed': 'Viewed stream key',
  'live.key_reset': 'Reset stream key',
  'live.simulcast_added': 'Added simulcast destination',
  'live.simulcast_removed': 'Removed simulcast destination',
  'graphics.shown': 'Put a lower third on air',
  'graphics.hidden': 'Took a lower third off air',
  'graphics.settings': 'Changed the on-screen logo',
  'graphics.logo': 'Changed the Eye TV logo image',
  'schedule.created': 'Added schedule slot',
  'schedule.deleted': 'Removed schedule slot',
  'user.created': 'Created staff user',
  'user.deactivated': 'Deactivated staff user',
  'user.reactivated': 'Reactivated staff user',
}

export async function recordAudit(
  actor: Pick<SessionUser, 'id' | 'name'> | { id: null; name: string },
  action: AuditAction,
  target: { type: string; id?: string | null; label?: string | null },
  notes?: string | null,
) {
  await db.insert(schema.auditLog).values({
    actorId: actor.id,
    actorName: actor.name,
    action,
    targetType: target.type,
    targetId: target.id ?? null,
    targetLabel: target.label?.slice(0, 200) ?? null,
    notes: notes ?? null,
  })
}
