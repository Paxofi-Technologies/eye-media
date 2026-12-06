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
 * review" step: the editor asks the citizen for more details.
 */
export const REPORT_STATUSES = ['submitted', 'under_review', 'needs_info', 'approved', 'published', 'rejected'] as const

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
    // A message to the reporter (e.g. what more is needed). Internal moderation notes live elsewhere.
    statusMessage: varchar('status_message', { length: 500 }),
    ipHash: char('ip_hash', { length: 64 }),
    createdAt: ts('created_at').notNull().$defaultFn(now),
    updatedAt: ts('updated_at').notNull().$defaultFn(now),
  },
  (t) => [
    uniqueIndex('reports_reference_unique').on(t.reference),
    index('reports_citizen_idx').on(t.citizenId, t.createdAt),
    index('reports_status_idx').on(t.status, t.createdAt),
    index('reports_category_idx').on(t.categoryId),
  ],
)

export const MEDIA_KINDS = ['photo', 'video'] as const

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
    kind: mysqlEnum('kind', MEDIA_KINDS).notNull(),
    storageKey: varchar('storage_key', { length: 200 }),
    mimeType: varchar('mime_type', { length: 60 }).notNull(),
    byteSize: int('byte_size').notNull(),
    sortOrder: int('sort_order').notNull().default(0),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('report_media_report_idx').on(t.reportId), index('report_media_orphan_idx').on(t.citizenId, t.reportId, t.createdAt)],
)

export type Citizen = typeof citizens.$inferSelect
export type Report = typeof reports.$inferSelect
export type ReportStatus = (typeof REPORT_STATUSES)[number]
export type ReportCategory = typeof reportCategories.$inferSelect
