/**
 * EyeReport database (MySQL 8 / MariaDB 10.6+). Its own database, separate from Eye TV's.
 * Same portability rules as Eye TV: UUID ids made in the app, datetimes in UTC.
 */
import { randomUUID } from 'node:crypto'
import { mysqlTable, mysqlEnum, char, varchar, text, boolean, int, datetime, decimal, index, uniqueIndex } from 'drizzle-orm/mysql-core'

const id = () => char('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID())
const ref = (name: string) => char(name, { length: 36 })
const ts = (name: string) => datetime(name, { mode: 'date', fsp: 3 })
const now = () => new Date()

/* ------------------------------------------------------------------ */
/* Citizen accounts                                                    */
/* ------------------------------------------------------------------ */

/**
 * Citizens who report. They sign in with their phone number and a one-time code sent to their email (decision D25).
 * Phone numbers are stored in international form (+234…). The email is verified by the first code they enter; the
 * phone is not verified yet (SMS comes later).
 */
export const citizens = mysqlTable('citizens', {
  id: id(),
  name: varchar('name', { length: 120 }).notNull(),
  phone: varchar('phone', { length: 20 }).notNull().unique(),
  email: varchar('email', { length: 254 }).notNull().unique(),
  emailVerifiedAt: ts('email_verified_at'),
  termsVersion: varchar('terms_version', { length: 20 }).notNull(),
  termsAcceptedAt: ts('terms_accepted_at').notNull(),
  active: boolean('active').notNull().default(true),
  lastLoginAt: ts('last_login_at'),
  createdAt: ts('created_at').notNull().$defaultFn(now),
  updatedAt: ts('updated_at').notNull().$defaultFn(now),
})

// The id is a SHA-256 hash of the cookie token; the raw token never touches the database.
export const citizenSessions = mysqlTable(
  'citizen_sessions',
  {
    id: char('id', { length: 64 }).primaryKey(),
    citizenId: ref('citizen_id')
      .notNull()
      .references(() => citizens.id, { onDelete: 'cascade' }),
    expiresAt: ts('expires_at').notNull(),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('citizen_sessions_citizen_idx').on(t.citizenId), index('citizen_sessions_expires_idx').on(t.expiresAt)],
)

/**
 * One-time sign-in codes. The id is a SHA-256 hash of a token kept in the visitor's cookie, so a code only works in
 * the browser that asked for it. `citizen_id` is empty for a request that matched no account: it can never succeed,
 * but it looks and behaves the same, so the forms do not reveal who has an account.
 */
export const citizenCodes = mysqlTable(
  'citizen_codes',
  {
    id: char('id', { length: 64 }).primaryKey(),
    citizenId: ref('citizen_id').references(() => citizens.id, { onDelete: 'cascade' }),
    codeHash: char('code_hash', { length: 64 }).notNull(),
    attempts: int('attempts').notNull().default(0),
    sends: int('sends').notNull().default(1),
    expiresAt: ts('expires_at').notNull(),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('citizen_codes_citizen_idx').on(t.citizenId), index('citizen_codes_expires_idx').on(t.expiresAt)],
)


/* ------------------------------------------------------------------ */
/* Reports                                                             */
/* ------------------------------------------------------------------ */

export const CATEGORY_GROUPS = ['election', 'community'] as const

// Editors may rename or retire categories; reports keep pointing at the row (D33).
export const reportCategories = mysqlTable('report_categories', {
  id: id(),
  slug: varchar('slug', { length: 60 }).notNull().unique(),
  name: varchar('name', { length: 80 }).notNull(),
  groupKey: mysqlEnum('group_key', CATEGORY_GROUPS).notNull(),
  sortOrder: int('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
})

/**
 * SRS FR-03: Submitted → Under review → Approved → Published, or Rejected. `needs_info` is the "request further
 * review" step: the editor asks the citizen for more details. `duplicate` and `spam` close a report without a
 * review (FR-22). `forwarded` and `resolved` follow publication when a report is passed to an agency (FR-23).
 * Allowed moves between them live in src/lib/moderation.ts.
 */
export const REPORT_STATUSES = [
  'submitted',
  'under_review',
  'needs_info',
  'approved',
  'published',
  'rejected',
  'duplicate',
  'spam',
  'forwarded',
  'resolved',
] as const

export const reports = mysqlTable(
  'reports',
  {
    id: id(),
    // Shown to the citizen and quoted when they contact us, e.g. ER-7K4P2Q.
    reference: varchar('reference', { length: 12 }).notNull(),
    citizenId: ref('citizen_id')
      .notNull()
      .references(() => citizens.id, { onDelete: 'restrict' }),
    categoryId: ref('category_id')
      .notNull()
      .references(() => reportCategories.id, { onDelete: 'restrict' }),
    title: varchar('title', { length: 150 }).notNull(),
    description: text('description').notNull(),
    occurredAt: ts('occurred_at').notNull(),
    state: varchar('state', { length: 40 }).notNull(),
    // The local council (LGA or Lagos LCDA) within the state, as a slug from src/lib/councils-data.ts (D38). Empty for
    // older reports whose free-text area named no council; staff can set it.
    council: varchar('council', { length: 80 }),
    area: varchar('area', { length: 120 }),
    locationText: varchar('location_text', { length: 200 }).notNull(),
    pollingUnit: varchar('polling_unit', { length: 120 }),
    // Exact position from the citizen's phone, only if they chose to share it. Never shown publicly as is (D29).
    latitude: decimal('latitude', { precision: 9, scale: 6 }),
    longitude: decimal('longitude', { precision: 9, scale: 6 }),
    locationAccuracyM: int('location_accuracy_m'),
    // Off by default: published reports say "EyeReport citizen" unless the reporter asks to be named.
    showName: boolean('show_name').notNull().default(false),
    status: mysqlEnum('status', REPORT_STATUSES).notNull().default('submitted'),
    // The latest message to the reporter (e.g. what more is needed). The full thread is in report_messages.
    statusMessage: varchar('status_message', { length: 500 }),
    // Moderation: who last acted on it, the original of a duplicate, and the agency it was passed to.
    reviewerId: ref('reviewer_id').references(() => staffUsers.id, { onDelete: 'set null' }),
    reviewedAt: ts('reviewed_at'),
    duplicateOfId: ref('duplicate_of_id'),
    agency: varchar('agency', { length: 120 }),
    ipHash: char('ip_hash', { length: 64 }),
    createdAt: ts('created_at').notNull().$defaultFn(now),
    updatedAt: ts('updated_at').notNull().$defaultFn(now),
  },
  (t) => [
    uniqueIndex('reports_reference_unique').on(t.reference),
    index('reports_citizen_idx').on(t.citizenId, t.createdAt),
    index('reports_status_idx').on(t.status, t.createdAt),
    index('reports_category_idx').on(t.categoryId),
    index('reports_state_idx').on(t.state),
    index('reports_council_idx').on(t.state, t.council, t.status),
  ],
)

export const MEDIA_KINDS = ['photo', 'video'] as const
export const VIDEO_STATUSES = ['uploading', 'processing', 'ready', 'errored'] as const

/**
 * Photos and videos. Uploaded before the report is sent, so `report_id` is empty until then; unattached files are
 * removed after a day. Photos are stored privately (never at a public address) and served only to their owner and
 * to staff until the report is published.
 */
export const reportMedia = mysqlTable(
  'report_media',
  {
    id: id(),
    citizenId: ref('citizen_id')
      .notNull()
      .references(() => citizens.id, { onDelete: 'cascade' }),
    reportId: ref('report_id').references(() => reports.id, { onDelete: 'cascade' }),
    // Or the project update it is evidence for (D40). A photo belongs to one or the other, never both.
    projectUpdateId: ref('project_update_id').references(() => projectUpdates.id, { onDelete: 'cascade' }),
    kind: mysqlEnum('kind', MEDIA_KINDS).notNull(),
    storageKey: varchar('storage_key', { length: 200 }),
    mimeType: varchar('mime_type', { length: 60 }).notNull(),
    byteSize: int('byte_size').notNull(),
    // Videos (D42) live on Mux, not on our disk: the direct upload, the asset it became, its signed playback id.
    muxUploadId: varchar('mux_upload_id', { length: 64 }),
    muxAssetId: varchar('mux_asset_id', { length: 64 }),
    muxPlaybackId: varchar('mux_playback_id', { length: 64 }),
    videoStatus: mysqlEnum('video_status', VIDEO_STATUSES),
    videoError: varchar('video_error', { length: 200 }),
    durationSeconds: int('duration_seconds'),
    checkedAt: ts('checked_at'),
    sortOrder: int('sort_order').notNull().default(0),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [
    index('report_media_report_idx').on(t.reportId),
    index('report_media_update_idx').on(t.projectUpdateId),
    index('report_media_orphan_idx').on(t.citizenId, t.reportId, t.createdAt),
    index('report_media_asset_idx').on(t.muxAssetId),
    index('report_media_upload_idx').on(t.muxUploadId),
  ],
)

/* ------------------------------------------------------------------ */
/* Staff and moderation                                                */
/* ------------------------------------------------------------------ */

// EyeReport's own staff accounts (D31). Permissions per role live in src/lib/rbac.ts.
export const STAFF_ROLES = ['admin', 'editor', 'moderator'] as const

export const staffUsers = mysqlTable('staff_users', {
  id: id(),
  email: varchar('email', { length: 254 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  role: mysqlEnum('role', STAFF_ROLES).notNull().default('moderator'),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  // Set for a password made by an admin or the set-up script: the person must choose their own at first sign-in.
  mustChangePassword: boolean('must_change_password').notNull().default(true),
  active: boolean('active').notNull().default(true),
  lastLoginAt: ts('last_login_at'),
  createdAt: ts('created_at').notNull().$defaultFn(now),
  updatedAt: ts('updated_at').notNull().$defaultFn(now),
})

// The id is a SHA-256 hash of the cookie token; the raw token never touches the database.
export const staffSessions = mysqlTable(
  'staff_sessions',
  {
    id: char('id', { length: 64 }).primaryKey(),
    staffId: ref('staff_id')
      .notNull()
      .references(() => staffUsers.id, { onDelete: 'cascade' }),
    expiresAt: ts('expires_at').notNull(),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('staff_sessions_staff_idx').on(t.staffId), index('staff_sessions_expires_idx').on(t.expiresAt)],
)

export const MESSAGE_AUTHORS = ['citizen', 'staff'] as const

/**
 * The conversation about a report: messages from editors to the reporter, the reporter's replies, and internal
 * notes (`internal`), which only staff see. Staff names are kept for the staff view; reporters see "EyeReport editor".
 */
export const reportMessages = mysqlTable(
  'report_messages',
  {
    id: id(),
    reportId: ref('report_id')
      .notNull()
      .references(() => reports.id, { onDelete: 'cascade' }),
    author: mysqlEnum('author', MESSAGE_AUTHORS).notNull(),
    staffId: ref('staff_id').references(() => staffUsers.id, { onDelete: 'set null' }),
    staffName: varchar('staff_name', { length: 120 }),
    internal: boolean('internal').notNull().default(false),
    body: text('body').notNull(),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('report_messages_report_idx').on(t.reportId, t.createdAt)],
)

// Every staff action, kept indefinitely (D32). Names are copied so the trail survives an account being removed.
export const auditLog = mysqlTable(
  'audit_log',
  {
    id: id(),
    actorId: ref('actor_id').references(() => staffUsers.id, { onDelete: 'set null' }),
    actorName: varchar('actor_name', { length: 120 }).notNull(),
    action: varchar('action', { length: 60 }).notNull(),
    targetType: varchar('target_type', { length: 40 }).notNull(),
    targetId: varchar('target_id', { length: 64 }),
    targetLabel: varchar('target_label', { length: 200 }),
    notes: text('notes'),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [
    index('audit_log_created_idx').on(t.createdAt),
    index('audit_log_target_idx').on(t.targetType, t.targetId, t.createdAt),
  ],
)

/* ------------------------------------------------------------------ */
/* Council ratings (SRS v1.3 FR-16, D39)                               */
/* ------------------------------------------------------------------ */

export const COMMENT_STATUSES = ['none', 'pending', 'approved', 'rejected'] as const

/**
 * One citizen's rating of one council for one calendar month (Lagos time), editable during that month. Each of the
 * nine areas is 1 to 5, or empty when the citizen chose "Not sure". The optional comment is public only once approved.
 */
export const councilRatings = mysqlTable(
  'council_ratings',
  {
    id: id(),
    citizenId: ref('citizen_id')
      .notNull()
      .references(() => citizens.id, { onDelete: 'cascade' }),
    state: varchar('state', { length: 40 }).notNull(),
    council: varchar('council', { length: 80 }).notNull(),
    month: char('month', { length: 7 }).notNull(), // 2026-12
    infrastructure: int('infrastructure'),
    health: int('health'),
    water: int('water'),
    education: int('education'),
    sanitation: int('sanitation'),
    agriculture: int('agriculture'),
    economy: int('economy'),
    registration: int('registration'),
    governance: int('governance'),
    comment: varchar('comment', { length: 500 }),
    commentStatus: mysqlEnum('comment_status', COMMENT_STATUSES).notNull().default('none'),
    commentReviewerId: ref('comment_reviewer_id').references(() => staffUsers.id, { onDelete: 'set null' }),
    createdAt: ts('created_at').notNull().$defaultFn(now),
    updatedAt: ts('updated_at').notNull().$defaultFn(now),
  },
  (t) => [
    uniqueIndex('council_ratings_once_unique').on(t.citizenId, t.state, t.council, t.month),
    index('council_ratings_council_idx').on(t.state, t.council, t.month),
    index('council_ratings_month_idx').on(t.month),
    index('council_ratings_comment_idx').on(t.commentStatus, t.updatedAt),
  ],
)

/** Settings an administrator changes in the staff area, e.g. whether council ratings are public. */
export const siteSettings = mysqlTable('site_settings', {
  key: varchar('key', { length: 60 }).primaryKey(),
  value: varchar('value', { length: 200 }).notNull(),
  updatedAt: ts('updated_at').notNull().$defaultFn(now),
  updatedBy: varchar('updated_by', { length: 120 }),
})

/* ------------------------------------------------------------------ */
/* Government projects (D40)                                           */
/* ------------------------------------------------------------------ */

export const PROJECT_TYPES = ['road', 'borehole', 'clinic', 'school', 'market', 'drainage', 'other'] as const
// What the evidence shows. "no_work": nothing has been done at the site.
export const PROJECT_PROGRESS = ['completed', 'ongoing', 'stalled', 'abandoned', 'no_work'] as const
export const PROJECT_REVIEW = ['pending', 'published', 'rejected', 'merged'] as const
export const UPDATE_REVIEW = ['pending', 'approved', 'rejected'] as const

/**
 * A government project a citizen logged in a council: a road, a borehole, a clinic. Nothing is public until staff
 * publish it. Its status is the one in its latest approved update (kept here as `progress` for listing).
 */
export const projects = mysqlTable(
  'projects',
  {
    id: id(),
    // e.g. PJ-7K4P2Q
    reference: varchar('reference', { length: 12 }).notNull(),
    citizenId: ref('citizen_id')
      .notNull()
      .references(() => citizens.id, { onDelete: 'restrict' }),
    state: varchar('state', { length: 40 }).notNull(),
    council: varchar('council', { length: 80 }).notNull(),
    title: varchar('title', { length: 150 }).notNull(),
    type: mysqlEnum('type', PROJECT_TYPES).notNull(),
    // Where the project is: a public site, so shown publicly (unlike a reporter's address).
    locationText: varchar('location_text', { length: 200 }).notNull(),
    latitude: decimal('latitude', { precision: 9, scale: 6 }),
    longitude: decimal('longitude', { precision: 9, scale: 6 }),
    locationAccuracyM: int('location_accuracy_m'),
    description: text('description').notNull(),
    // Optional facts, with where they come from (a signboard, a budget document, a news story).
    contractor: varchar('contractor', { length: 150 }),
    budget: varchar('budget', { length: 60 }),
    startedOn: char('started_on', { length: 7 }),
    source: varchar('source', { length: 300 }),
    review: mysqlEnum('review', PROJECT_REVIEW).notNull().default('pending'),
    reviewNote: varchar('review_note', { length: 500 }),
    reviewerId: ref('reviewer_id').references(() => staffUsers.id, { onDelete: 'set null' }),
    reviewedAt: ts('reviewed_at'),
    mergedIntoId: ref('merged_into_id'),
    progress: mysqlEnum('progress', PROJECT_PROGRESS),
    progressAt: ts('progress_at'),
    publishedAt: ts('published_at'),
    createdAt: ts('created_at').notNull().$defaultFn(now),
    updatedAt: ts('updated_at').notNull().$defaultFn(now),
  },
  (t) => [
    uniqueIndex('projects_reference_unique').on(t.reference),
    index('projects_council_idx').on(t.state, t.council, t.review),
    index('projects_review_idx').on(t.review, t.createdAt),
    index('projects_citizen_idx').on(t.citizenId, t.createdAt),
  ],
)

/** One dated piece of evidence about a project: what state it is in, a note and photos. Each is checked by staff. */
export const projectUpdates = mysqlTable(
  'project_updates',
  {
    id: id(),
    projectId: ref('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    citizenId: ref('citizen_id')
      .notNull()
      .references(() => citizens.id, { onDelete: 'restrict' }),
    progress: mysqlEnum('progress', PROJECT_PROGRESS).notNull(),
    note: varchar('note', { length: 2000 }).notNull(),
    // When the citizen saw it.
    observedAt: ts('observed_at').notNull(),
    review: mysqlEnum('review', UPDATE_REVIEW).notNull().default('pending'),
    reviewNote: varchar('review_note', { length: 500 }),
    reviewerId: ref('reviewer_id').references(() => staffUsers.id, { onDelete: 'set null' }),
    reviewedAt: ts('reviewed_at'),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('project_updates_project_idx').on(t.projectId, t.review, t.observedAt), index('project_updates_review_idx').on(t.review, t.createdAt)],
)

export type Project = typeof projects.$inferSelect
export type ProjectUpdate = typeof projectUpdates.$inferSelect
/* ------------------------------------------------------------------ */
/* Council directory figures (D41)                                     */
/* ------------------------------------------------------------------ */

export const FACT_KINDS = ['chairman', 'population', 'allocation'] as const

/**
 * Facts about a council that editors enter by hand or import, each with its source and the date it was true. Nothing
 * is overwritten: a new figure is a new row, and the latest one is shown, so the history stays. A mistake is withdrawn,
 * not deleted. Allocations are per month (`period`).
 */
export const councilFacts = mysqlTable(
  'council_facts',
  {
    id: id(),
    state: varchar('state', { length: 40 }).notNull(),
    council: varchar('council', { length: 80 }).notNull(),
    kind: mysqlEnum('kind', FACT_KINDS).notNull(),
    // A name, or a whole number as text (population; allocation in naira, kobo dropped).
    value: varchar('value', { length: 200 }).notNull(),
    // For allocations: the month allocated, YYYY-MM.
    period: char('period', { length: 7 }),
    // The date the figure was true or published, YYYY-MM-DD.
    asOf: char('as_of', { length: 10 }).notNull(),
    source: varchar('source', { length: 300 }).notNull(),
    sourceUrl: varchar('source_url', { length: 500 }),
    createdById: ref('created_by_id').references(() => staffUsers.id, { onDelete: 'set null' }),
    createdByName: varchar('created_by_name', { length: 120 }).notNull(),
    createdAt: ts('created_at').notNull().$defaultFn(now),
    withdrawnAt: ts('withdrawn_at'),
    withdrawnReason: varchar('withdrawn_reason', { length: 300 }),
  },
  (t) => [index('council_facts_council_idx').on(t.state, t.council, t.kind, t.asOf), index('council_facts_kind_idx').on(t.kind, t.period)],
)

export type CouncilFact = typeof councilFacts.$inferSelect

export type CouncilRating = typeof councilRatings.$inferSelect

export type StaffUser = typeof staffUsers.$inferSelect
export type StaffRole = (typeof STAFF_ROLES)[number]
export type ReportMessage = typeof reportMessages.$inferSelect
export type Citizen = typeof citizens.$inferSelect
export type Report = typeof reports.$inferSelect
export type ReportStatus = (typeof REPORT_STATUSES)[number]
export type ReportCategory = typeof reportCategories.$inferSelect

/**
 * Hand-off of a published report's video to Eye TV (D34, D47). One row per report; Eye TV is told the report's
 * reference, never who sent it. The background job moves a row along:
 *   waiting_video → preparing_mp4 → sending → sent → published | rejected | unpublished
 * and to failed (with the reason) when Eye TV refuses it or retries run out. Staff can send a failed one again.
 */
export const HANDOFF_STATUSES = ['waiting_video', 'preparing_mp4', 'sending', 'sent', 'published', 'rejected', 'unpublished', 'failed'] as const
export type HandoffStatus = (typeof HANDOFF_STATUSES)[number]

export const eyeTvHandoffs = mysqlTable(
  'eyetv_handoffs',
  {
    id: id(),
    reportId: ref('report_id')
      .notNull()
      .references(() => reports.id, { onDelete: 'cascade' }),
    mediaId: ref('media_id')
      .notNull()
      .references(() => reportMedia.id, { onDelete: 'cascade' }),
    status: mysqlEnum('status', HANDOFF_STATUSES).notNull().default('waiting_video'),
    attempts: int('attempts').notNull().default(0),
    nextAttemptAt: ts('next_attempt_at').notNull().$defaultFn(now),
    lastError: varchar('last_error', { length: 500 }),
    // Eye TV's own id for the video, and its public page once an Eye TV editor publishes it.
    eyeTvVideoId: varchar('eyetv_video_id', { length: 64 }),
    eyeTvUrl: varchar('eyetv_url', { length: 500 }),
    // When the latest decision from Eye TV happened (callbacks can arrive out of order).
    decidedAt: ts('decided_at'),
    requestedById: ref('requested_by_id').references(() => staffUsers.id, { onDelete: 'set null' }),
    requestedByName: varchar('requested_by_name', { length: 120 }).notNull(),
    createdAt: ts('created_at').notNull().$defaultFn(now),
    updatedAt: ts('updated_at').notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex('eyetv_handoffs_report_uq').on(t.reportId), index('eyetv_handoffs_due_idx').on(t.status, t.nextAttemptAt)],
)

export type EyeTvHandoff = typeof eyeTvHandoffs.$inferSelect
