/**
 * MySQL / MariaDB schema (target: cPanel MariaDB 10.6+ / MySQL 8).
 * Portability rules:
 *  - ids are UUID strings generated in the app (MySQL has no RETURNING);
 *  - JSON is stored as TEXT via `jsonText` (MariaDB's JSON type is only a LONGTEXT alias);
 *  - all datetimes are stored in UTC (the connection is opened with timezone 'Z').
 */
import { randomUUID } from 'node:crypto'
import { RIGHTS_BASES } from '../lib/rights'
import {
  mysqlTable,
  type AnyMySqlColumn,
  mysqlEnum,
  char,
  varchar,
  text,
  boolean,
  int,
  bigint,
  datetime,
  index,
  uniqueIndex,
  primaryKey,
  customType,
} from 'drizzle-orm/mysql-core'

const id = () => char('id', { length: 36 }).primaryKey().$defaultFn(() => randomUUID())
const ref = (name: string) => char(name, { length: 36 })
const ts = (name: string) => datetime(name, { mode: 'date', fsp: 3 })
const now = () => new Date()
/** Up to 16 MB; the app allows far less. */
const mediumblob = customType<{ data: Buffer }>({ dataType: () => 'mediumblob' })

const jsonText = <T>(name: string) =>
  customType<{ data: T; driverData: string }>({
    dataType: () => 'text',
    toDriver: (value) => JSON.stringify(value),
    fromDriver: (value) => JSON.parse(value) as T,
  })(name)

/* ------------------------------------------------------------------ */
/* Identity & access                                                   */
/* ------------------------------------------------------------------ */

// Kept deliberately small (SRS FR-09). Permissions per role live in src/lib/rbac.ts.
export const ROLES = ['admin', 'editor', 'moderator', 'media_manager', 'reporter'] as const

export const users = mysqlTable('users', {
  id: id(),
  email: varchar('email', { length: 254 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  title: varchar('title', { length: 160 }),
  role: mysqlEnum('role', ROLES).notNull().default('reporter'),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  active: boolean('active').notNull().default(true),
  lastLoginAt: ts('last_login_at'),
  createdAt: ts('created_at').notNull().$defaultFn(now),
  updatedAt: ts('updated_at').notNull().$defaultFn(now),
})

// Session id stored here is a SHA-256 hash of the cookie token; the raw token never touches the DB.
export const sessions = mysqlTable(
  'sessions',
  {
    id: char('id', { length: 64 }).primaryKey(),
    userId: ref('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: ts('expires_at').notNull(),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('sessions_user_idx').on(t.userId), index('sessions_expires_idx').on(t.expiresAt)],
)

/* ------------------------------------------------------------------ */
/* Eye TV content                                                      */
/* ------------------------------------------------------------------ */

export const videoCategories = mysqlTable('video_categories', {
  id: id(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  sortOrder: int('sort_order').notNull().default(0),
})

// 'mux' is the platform. 'youtube' and 'upload' are older values kept so existing rows stay valid; neither plays any
// more (both were removed) and such videos show as unavailable until a file is uploaded to Mux.
export const VIDEO_PROVIDERS = ['youtube', 'upload', 'mux'] as const
export const MEDIA_STATUSES = ['ready', 'processing', 'errored'] as const

// 'approved' = reviewed and cleared for the Eye TV channel but NOT public (not in the archive): channel only.
export const VIDEO_STATUSES = ['draft', 'pending', 'flagged', 'approved', 'published', 'rejected', 'unpublished'] as const

// Broadcast clearance: why Eye Media may air a video on the channel (and repeat it).
export { RIGHTS_BASES, type RightsBasis } from '../lib/rights'

export const videos = mysqlTable(
  'videos',
  {
    id: id(),
    slug: varchar('slug', { length: 160 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    summary: varchar('summary', { length: 400 }),
    description: text('description'),
    categoryId: ref('category_id').references(() => videoCategories.id, { onDelete: 'set null' }),
    // The Eye TV programme this is an episode of (D27).
    programmeId: ref('programme_id').references((): AnyMySqlColumn => programmes.id, { onDelete: 'set null' }),
    source: mysqlEnum('source', ['staff', 'eye_report']).notNull().default('staff'),
    // Mux for everything new. 'youtube' and 'upload' rows are older content: 'youtube' no longer plays.
    // 'upload' = an old file stored on the server before Mux (no longer served); provider_ref was the media_uploads id.
    provider: mysqlEnum('provider', VIDEO_PROVIDERS).notNull().default('mux'),
    providerRef: varchar('provider_ref', { length: 64 }),
    // Mux: the asset plus its two playback ids. The private (signed) id exists from upload and is only
    // ever used for staff preview; the public id exists only while the video is published.
    muxAssetId: varchar('mux_asset_id', { length: 64 }),
    muxPrivatePlaybackId: varchar('mux_private_playback_id', { length: 64 }),
    muxPublicPlaybackId: varchar('mux_public_playback_id', { length: 64 }),
    mediaStatus: mysqlEnum('media_status', MEDIA_STATUSES).notNull().default('ready'),
    // The EyeReport item this video was handed over from (source = 'eye_report'); makes the hand-off idempotent.
    externalRef: varchar('external_ref', { length: 100 }),
    // Broadcast clearance for the channel (null basis = not cleared). Valid until the date, or without end if null.
    rightsBasis: mysqlEnum('rights_basis', RIGHTS_BASES),
    rightsValidUntil: ts('rights_valid_until'),
    rightsNotes: varchar('rights_notes', { length: 500 }),
    thumbnailUrl: varchar('thumbnail_url', { length: 500 }),
    durationSeconds: int('duration_seconds'),
    location: varchar('location', { length: 160 }),
    tags: jsonText<string[]>('tags').notNull().$defaultFn(() => []),
    reporterName: varchar('reporter_name', { length: 120 }),
    reporterId: ref('reporter_id').references(() => users.id, { onDelete: 'set null' }),
    status: mysqlEnum('status', VIDEO_STATUSES).notNull().default('draft'),
    sensitive: boolean('sensitive').notNull().default(false),
    verified: boolean('verified').notNull().default(false),
    featured: boolean('featured').notNull().default(false),
    editorsPick: boolean('editors_pick').notNull().default(false),
    viewCount: int('view_count').notNull().default(0),
    publishedAt: ts('published_at'),
    createdAt: ts('created_at').notNull().$defaultFn(now),
    updatedAt: ts('updated_at').notNull().$defaultFn(now),
  },
  (t) => [
    uniqueIndex('videos_slug_idx').on(t.slug),
    index('videos_status_published_idx').on(t.status, t.publishedAt),
    index('videos_category_idx').on(t.categoryId),
    index('videos_programme_idx').on(t.programmeId),
    index('videos_mux_asset_idx').on(t.muxAssetId),
    uniqueIndex('videos_external_ref_uq').on(t.externalRef),
  ],
)

export const moderationReviews = mysqlTable(
  'moderation_reviews',
  {
    id: id(),
    videoId: ref('video_id')
      .notNull()
      .references(() => videos.id, { onDelete: 'cascade' }),
    reviewerId: ref('reviewer_id').references(() => users.id, { onDelete: 'set null' }),
    decision: mysqlEnum('decision', ['approved', 'approved_channel', 'rejected', 'flagged', 'note']).notNull(),
    notes: text('notes'),
    checklist: jsonText<Record<string, boolean>>('checklist').notNull().$defaultFn(() => ({})),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('moderation_reviews_video_idx').on(t.videoId)],
)

/**
 * Direct uploads to Mux started by staff and reporters (video registry).
 * The file goes straight from the browser to Mux; only the upload token's *hash* is stored here.
 */
export const mediaUploads = mysqlTable(
  'media_uploads',
  {
    id: id(),
    purpose: mysqlEnum('purpose', ['staff']).notNull(),
    status: mysqlEnum('status', ['uploading', 'complete', 'attached']).notNull().default('uploading'),
    tokenHash: char('token_hash', { length: 64 }).notNull(),
    // Mux direct upload and the asset it produced (set once the browser has finished sending the file).
    muxUploadId: varchar('mux_upload_id', { length: 64 }),
    muxAssetId: varchar('mux_asset_id', { length: 64 }),
    originalName: varchar('original_name', { length: 200 }).notNull(),
    mimeType: varchar('mime_type', { length: 60 }).notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    receivedBytes: bigint('received_bytes', { mode: 'number' }).notNull().default(0),
    uploadedBy: ref('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    ipHash: char('ip_hash', { length: 64 }),
    createdAt: ts('created_at').notNull().$defaultFn(now),
    completedAt: ts('completed_at'),
  },
  (t) => [index('media_uploads_status_created_idx').on(t.status, t.createdAt)],
)

/* ------------------------------------------------------------------ */
/* Live stream & schedule                                              */
/* ------------------------------------------------------------------ */

// Single-row table (id = 1). We store only the public YouTube video id needed to embed the
// stream. The YouTube *stream key* is a broadcast secret and deliberately never stored here.
export const liveStream = mysqlTable('live_stream', {
  id: int('id').primaryKey().default(1),
  title: varchar('title', { length: 200 }).notNull().default('Eye TV Live'),
  description: text('description'),
  categoryId: ref('category_id').references(() => videoCategories.id, { onDelete: 'set null' }),
  youtubeVideoId: varchar('youtube_video_id', { length: 64 }),
  status: mysqlEnum('status', ['offline', 'live']).notNull().default('offline'),
  startedAt: ts('started_at'),
  updatedAt: ts('updated_at').notNull().$defaultFn(now),
})

export const scheduleItems = mysqlTable(
  'schedule_items',
  {
    id: id(),
    startsAt: ts('starts_at').notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    categoryId: ref('category_id').references(() => videoCategories.id, { onDelete: 'set null' }),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('schedule_items_starts_idx').on(t.startsAt)],
)

/**
 * Live events: any number of scheduled/concurrent broadcasts (one per location, camera or phone).
 * Replaces the single `live_stream` row + `schedule_items`, which are kept read-only until a later
 * release drops them (their data is copied here by migration 0003).
 */
export const LIVE_EVENT_STATUSES = ['scheduled', 'live', 'ended', 'cancelled'] as const

export const liveEvents = mysqlTable(
  'live_events',
  {
    id: id(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description'),
    categoryId: ref('category_id').references(() => videoCategories.id, { onDelete: 'set null' }),
    // City/venue shown on the schedule and used by its location filter, e.g. "Lagos", "Abuja".
    city: varchar('city', { length: 80 }),
    venue: varchar('venue', { length: 160 }),
    provider: mysqlEnum('provider', VIDEO_PROVIDERS).notNull().default('mux'),
    // Legacy YouTube video id (existing events only).
    providerRef: varchar('provider_ref', { length: 64 }),
    // Mux live stream. The stream key itself is NOT stored: it is fetched from Mux when authorised staff ask.
    muxLiveStreamId: varchar('mux_live_stream_id', { length: 64 }),
    muxPrivatePlaybackId: varchar('mux_private_playback_id', { length: 64 }),
    muxPublicPlaybackId: varchar('mux_public_playback_id', { length: 64 }),
    // Latest recording produced by the stream (becomes the replay).
    recordingAssetId: varchar('recording_asset_id', { length: 64 }),
    // true: go live automatically when the encoder connects. false: an editor presses Go live.
    autoLive: boolean('auto_live').notNull().default(false),
    // Mux stamps the Eye TV logo into this stream, so the website does not draw a second one.
    logoBurned: boolean('logo_burned').notNull().default(false),
    status: mysqlEnum('status', LIVE_EVENT_STATUSES).notNull().default('scheduled'),
    featured: boolean('featured').notNull().default(false),
    startsAt: ts('starts_at').notNull(),
    endsAt: ts('ends_at'),
    startedAt: ts('started_at'),
    endedAt: ts('ended_at'),
    // Archive copy published after the event (goes through the normal video workflow).
    replayVideoId: ref('replay_video_id').references(() => videos.id, { onDelete: 'set null' }),
    createdBy: ref('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: ts('created_at').notNull().$defaultFn(now),
    updatedAt: ts('updated_at').notNull().$defaultFn(now),
  },
  (t) => [
    index('live_events_starts_idx').on(t.startsAt),
    index('live_events_status_idx').on(t.status, t.startsAt),
    index('live_events_mux_stream_idx').on(t.muxLiveStreamId),
  ],
)

/** Mux webhook deliveries: de-duplicates retries and shows "last event received" in the admin. */
export const muxEvents = mysqlTable(
  'mux_events',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    type: varchar('type', { length: 80 }).notNull(),
    objectId: varchar('object_id', { length: 64 }),
    receivedAt: ts('received_at').notNull().$defaultFn(now),
    processedAt: ts('processed_at'),
    error: text('error'),
  },
  (t) => [index('mux_events_received_idx').on(t.receivedAt)],
)

/** Outbox of decisions to report back to EyeReport; delivered with retries so a temporary outage loses nothing. */
export const EYE_REPORT_EVENTS = ['approved', 'published', 'rejected', 'unpublished'] as const
export type EyeReportEventType = (typeof EYE_REPORT_EVENTS)[number]
export const eyeReportEvents = mysqlTable(
  'eye_report_events',
  {
    id: id(),
    videoId: ref('video_id').references(() => videos.id, { onDelete: 'cascade' }),
    externalRef: varchar('external_ref', { length: 100 }).notNull(),
    event: mysqlEnum('event', EYE_REPORT_EVENTS).notNull(),
    createdAt: ts('created_at').notNull().$defaultFn(now),
    attempts: int('attempts').notNull().default(0),
    nextAttemptAt: ts('next_attempt_at').notNull().$defaultFn(now),
    deliveredAt: ts('delivered_at'),
    lastError: text('last_error'),
  },
  (t) => [index('eye_report_events_due_idx').on(t.deliveredAt, t.nextAttemptAt)],
)

/* ------------------------------------------------------------------ */
/* Audit                                                               */
/* ------------------------------------------------------------------ */

export const auditLog = mysqlTable(
  'audit_log',
  {
    id: id(),
    actorId: ref('actor_id').references(() => users.id, { onDelete: 'set null' }),
    // Denormalised so the trail survives user deletion.
    actorName: varchar('actor_name', { length: 120 }).notNull(),
    action: varchar('action', { length: 60 }).notNull(),
    targetType: varchar('target_type', { length: 40 }).notNull(),
    targetId: varchar('target_id', { length: 64 }),
    targetLabel: varchar('target_label', { length: 200 }),
    notes: text('notes'),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('audit_log_created_idx').on(t.createdAt), index('audit_log_action_idx').on(t.action)],
)

export type User = typeof users.$inferSelect
export type Role = (typeof ROLES)[number]
export type Video = typeof videos.$inferSelect
export type VideoStatus = (typeof VIDEO_STATUSES)[number]
export type VideoCategory = typeof videoCategories.$inferSelect
export type LiveEvent = typeof liveEvents.$inferSelect
export type MediaUpload = typeof mediaUploads.$inferSelect
export type MediaStatus = (typeof MEDIA_STATUSES)[number]
export type VideoProvider = (typeof VIDEO_PROVIDERS)[number]
export type LiveEventStatus = (typeof LIVE_EVENT_STATUSES)[number]

/* ------------------------------------------------------------------ */
/* Eye TV linear channel (CR-001)                                       */
/* ------------------------------------------------------------------ */

export const LOGO_LOOKS = ['colour', 'white'] as const
export const LOGO_CORNERS = ['tl', 'tr', 'br'] as const

/** One row today (slug 'eye-tv'); the id on every slot lets more channels be added later. */
export const channels = mysqlTable(
  'channels',
  {
    id: id(),
    slug: varchar('slug', { length: 40 }).notNull(),
    name: varchar('name', { length: 80 }).notNull(),
    // Daily on-air window in Lagos time, "HH:MM". End may be "24:00"; an end before the start wraps past midnight.
    onAirStart: varchar('on_air_start', { length: 5 }).notNull().default('07:00'),
    onAirEnd: varchar('on_air_end', { length: 5 }).notNull().default('23:00'),
    // How long a live-event slot shows "Starting soon" before falling back if the event is not live.
    startingSoonMinutes: int('starting_soon_minutes').notNull().default(10),
    offAirMessage: varchar('off_air_message', { length: 300 }),
    // On-air graphics (D24): the Eye TV logo on the picture, for the channel and live events.
    logoOn: boolean('logo_on').notNull().default(true),
    logoLook: mysqlEnum('logo_look', LOGO_LOOKS).notNull().default('colour'),
    logoCorner: mysqlEnum('logo_corner', LOGO_CORNERS).notNull().default('tr'),
    // Tenths of a percent-of-width unit: 15 = the approved size.
    logoSize: int('logo_size').notNull().default(15),
    logoOpacity: int('logo_opacity').notNull().default(100),
    // Show "Now playing / Up next" by itself when a programme starts.
    autoNowNext: boolean('auto_now_next').notNull().default(true),
    // Ask Mux to stamp the logo into new live streams (stays in the recording for good).
    burnLogo: boolean('burn_logo').notNull().default(false),
    createdAt: ts('created_at').notNull().$defaultFn(now),
    updatedAt: ts('updated_at').notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex('channels_slug_idx').on(t.slug)],
)

/** The programmes of Eye TV (D27). `colour` paints the programme's card; hidden ones are off the public pages. */
export const programmes = mysqlTable(
  'programmes',
  {
    id: id(),
    slug: varchar('slug', { length: 80 }).notNull(),
    name: varchar('name', { length: 80 }).notNull(),
    description: varchar('description', { length: 300 }).notNull(),
    colour: varchar('colour', { length: 7 }).notNull(),
    isNews: boolean('is_news').notNull().default(false),
    active: boolean('active').notNull().default(true),
    position: int('position').notNull().default(0),
    createdAt: ts('created_at').notNull().$defaultFn(now),
    updatedAt: ts('updated_at').notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex('programmes_slug_idx').on(t.slug)],
)

export const TIMETABLE_MODES = ['episode', 'repeat', 'replay', 'filler'] as const

/** The timetable that repeats every day. A block runs until the next one starts; times are minutes of the Lagos day. */
export const timetableBlocks = mysqlTable(
  'timetable_blocks',
  {
    id: id(),
    channelId: ref('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    startMinute: int('start_minute').notNull(),
    programmeId: ref('programme_id').references(() => programmes.id, { onDelete: 'set null' }),
    // Shown instead of the programme's name, for example "EYE TV Midday News".
    name: varchar('name', { length: 80 }),
    mode: mysqlEnum('mode', TIMETABLE_MODES).notNull().default('episode'),
  },
  (t) => [index('timetable_blocks_channel_idx').on(t.channelId, t.startMinute)],
)

export const CHANNEL_SLOT_KINDS = ['video', 'live_event'] as const

/** One item on the channel timeline. Times are UTC. Slots never overlap (checked when written). */
export const channelSlots = mysqlTable(
  'channel_slots',
  {
    id: id(),
    channelId: ref('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    kind: mysqlEnum('kind', CHANNEL_SLOT_KINDS).notNull(),
    videoId: ref('video_id').references(() => videos.id, { onDelete: 'cascade' }),
    liveEventId: ref('live_event_id').references(() => liveEvents.id, { onDelete: 'cascade' }),
    startsAt: ts('starts_at').notNull(),
    endsAt: ts('ends_at').notNull(),
    // Pinned = fixed start time (live events and items placed at an exact time); others chain after the previous item.
    pinned: boolean('pinned').notNull().default(false),
    createdBy: ref('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('channel_slots_range_idx').on(t.channelId, t.startsAt, t.endsAt)],
)

/** Plays, in order and in a loop, when there is a gap inside on-air hours or a video cannot play. */
export const channelFallbackItems = mysqlTable(
  'channel_fallback_items',
  {
    id: id(),
    channelId: ref('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    videoId: ref('video_id')
      .notNull()
      .references(() => videos.id, { onDelete: 'cascade' }),
    position: int('position').notNull().default(0),
  },
  (t) => [index('channel_fallback_pos_idx').on(t.channelId, t.position)],
)

/**
 * Channel audience (FR-14.12): how many viewers were watching each item, minute by minute. Counts only: no
 * viewer id, IP or device is stored. A viewer is counted once per minute, against the item on air then.
 */
export const channelViewing = mysqlTable(
  'channel_viewing',
  {
    minute: datetime('minute', { mode: 'date' }).notNull(),
    // The channel's key for the item on air (e.g. "slot:<id>", "live:<id>"), so one airing groups together.
    itemKey: varchar('item_key', { length: 80 }).notNull(),
    title: varchar('title', { length: 300 }),
    state: varchar('state', { length: 16 }).notNull(),
    viewers: int('viewers').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.minute, t.itemKey] })],
)

export const GRAPHIC_KINDS = ['name', 'topic', 'news'] as const

/**
 * Lower thirds prepared by staff (D24). `scope` is 'channel' or a live event id. At most one per scope is on air:
 * `shownAt` is set while it is, and `hideAt` when it should leave by itself. No foreign key on purpose: the event's
 * delete action removes its rows, and the migration cannot fail on hosts with mixed table settings.
 */
export const onAirGraphics = mysqlTable(
  'on_air_graphics',
  {
    id: id(),
    scope: varchar('scope', { length: 36 }).notNull(),
    kind: mysqlEnum('kind', GRAPHIC_KINDS).notNull(),
    line1: varchar('line1', { length: 90 }).notNull(),
    line2: varchar('line2', { length: 200 }),
    // 0 = stays until someone hides it.
    holdSeconds: int('hold_seconds').notNull().default(0),
    shownAt: ts('shown_at'),
    hideAt: ts('hide_at'),
    createdAt: ts('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('on_air_graphics_scope_idx').on(t.scope, t.createdAt), index('on_air_graphics_shown_idx').on(t.shownAt)],
)

/** Images uploaded by staff in place of the built-in Eye TV logo (D26). At most one row per kind. */
export const brandImages = mysqlTable('brand_images', {
  kind: mysqlEnum('kind', ['logo', 'symbol']).primaryKey(),
  data: mediumblob('data').notNull(),
  // First part of the SHA-256; makes the public address change with the picture.
  hash: char('hash', { length: 16 }).notNull(),
  width: int('width').notNull(),
  height: int('height').notNull(),
  updatedAt: ts('updated_at').notNull().$defaultFn(now),
})

export type OnAirGraphic = typeof onAirGraphics.$inferSelect
export type Channel = typeof channels.$inferSelect
export type ChannelSlot = typeof channelSlots.$inferSelect
