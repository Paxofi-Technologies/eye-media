/**
 * EyeReport database (MySQL 8 / MariaDB 10.6+). Its own database, separate from Eye TV's.
 * Same portability rules as Eye TV: UUID ids made in the app, datetimes in UTC.
 */
import { randomUUID } from 'node:crypto'
import { mysqlTable, char, varchar, boolean, int, datetime, index } from 'drizzle-orm/mysql-core'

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

export type Citizen = typeof citizens.$inferSelect
