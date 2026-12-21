/**
 * LANDAS Postgres schema (ARCHITECTURE.md §4.3 with the §11 threat-model changes).
 * Geometry is EPSG:4326. Migrations are generated from this file (`npm run db:generate`) and live in
 * `db/migrations/`; roles, grants, triggers and functions are hand-written migrations next to them.
 *
 * Privacy rules this schema encodes (docs/THREAT_MODEL.md):
 * - users hold no name, email, phone or birth date (§5.1);
 * - sessions and recovery codes are stored only as SHA-256 hashes (A1, A3);
 * - segment_checks has no user_id at all (§7.3);
 * - audit_log has no foreign key to users, so deleting a user never has to touch it (C8);
 * - hatid_sessions keeps only the latest ciphertext and is capped at 12 h (H1, H3, §7.7).
 * - hatid_ended keeps only how and when a share ended (no position), for 24 h (H1, H8).
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Uint8Array; driverData: string | Uint8Array }>({
  dataType: () => 'bytea',
  toDriver: (value) => value,
  fromDriver: (value) => {
    if (value instanceof Uint8Array) return value;
    // The HTTP driver returns bytea as a '\x…' hex string.
    const hex = value.startsWith('\\x') ? value.slice(2) : value;
    return Uint8Array.from(Buffer.from(hex, 'hex'));
  },
});

/** MultiPolygon in EPSG:4326, read and written as EWKT/EWKB text by PostGIS functions in SQL. */
const multiPolygon = customType<{ data: string }>({
  dataType: () => 'geometry(MultiPolygon,4326)',
});

/** Point in EPSG:4326. Written as EWKT, read from the hex EWKB Postgres returns. */
export const pointType = customType<{ data: { x: number; y: number }; driverData: string }>({
  dataType: () => 'geometry(Point,4326)',
  toDriver: ({ x, y }) => `SRID=4326;POINT(${x} ${y})`,
  fromDriver: (hex) => parseEwkbPoint(hex),
});
const point = (name: string) => pointType(name);

/** Parses a hex EWKB point (with or without the SRID flag). */
export function parseEwkbPoint(hex: string): { x: number; y: number } {
  const buf = Buffer.from(hex, 'hex');
  const le = buf.readUInt8(0) === 1;
  const type = le ? buf.readUInt32LE(1) : buf.readUInt32BE(1);
  const offset = type & 0x20000000 ? 9 : 5;
  const x = le ? buf.readDoubleLE(offset) : buf.readDoubleBE(offset);
  const y = le ? buf.readDoubleLE(offset + 8) : buf.readDoubleBE(offset + 8);
  return { x, y };
}
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const tz = (name: string) => timestamp(name, { withTimezone: true });

export const ROLE_NAMES = ['moderator', 'venue_manager', 'lgu_officer', 'organiser', 'admin'] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

// ---------------------------------------------------------------- accounts

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    handle: text('handle').notNull(),
    locale: text('locale').notNull().default('en'),
    trust: integer('trust').notNull().default(0),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: createdAt(),
    deletedAt: tz('deleted_at'),
  },
  (t) => [
    uniqueIndex('users_handle_key').on(t.handle),
    check('users_handle_shape', sql`${t.handle} ~ '^[a-z0-9_]{3,24}$'`),
  ],
);

export const passkeys = pgTable(
  'passkeys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    credentialId: text('credential_id').notNull(),
    publicKey: bytea('public_key').notNull(),
    counter: bigint('counter', { mode: 'number' }).notNull().default(0),
    transports: text('transports').array(),
    deviceType: text('device_type'),
    backedUp: boolean('backed_up').notNull().default(false),
    createdAt: createdAt(),
    lastUsedAt: tz('last_used_at'),
  },
  (t) => [uniqueIndex('passkeys_credential_id_key').on(t.credentialId), index('passkeys_user_idx').on(t.userId)],
);

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 (hex) of the 256-bit random id held by the cookie or the native bearer token. */
    idHash: text('id_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** 'web' (cookie) or 'native' (Android bearer token, ARCHITECTURE §11.6). */
    kind: text('kind').notNull().default('web'),
    /** Signed in with a recovery code: may only add a passkey until it does (THREAT_MODEL A3). */
    recovery: boolean('recovery').notNull().default(false),
    createdAt: createdAt(),
    lastSeenAt: tz('last_seen_at').notNull().defaultNow(),
    expiresAt: tz('expires_at').notNull(),
    /** Last fresh passkey assertion on this session (export, delete, role changes need ≤ 5 min). */
    reauthAt: tz('reauth_at'),
  },
  (t) => [
    index('sessions_user_idx').on(t.userId),
    index('sessions_expires_idx').on(t.expiresAt),
    check('sessions_kind', sql`${t.kind} in ('web', 'native')`),
  ],
);

export const recoveryCodes = pgTable(
  'recovery_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    createdAt: createdAt(),
    usedAt: tz('used_at'),
  },
  (t) => [uniqueIndex('recovery_codes_hash_key').on(t.codeHash), index('recovery_codes_user_idx').on(t.userId)],
);

/**
 * Short-lived server-side state for passkey ceremonies and the Android one-time sign-in code.
 * Not in the original §4.3 list: the threat model allows no cookie but the session cookie (§6.2),
 * so challenges live here and the client echoes back only the row id.
 */
export const authChallenges = pgTable(
  'auth_challenges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    purpose: text('purpose').notNull(),
    /** The WebAuthn challenge (base64url) or, for 'native', the SHA-256 of the one-time code. */
    challenge: text('challenge').notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    data: jsonb('data').$type<Record<string, unknown>>(),
    createdAt: createdAt(),
    expiresAt: tz('expires_at').notNull(),
  },
  (t) => [
    index('auth_challenges_expires_idx').on(t.expiresAt),
    index('auth_challenges_challenge_idx').on(t.challenge),
    check('auth_challenges_purpose', sql`${t.purpose} in ('register', 'login', 'reauth', 'add_passkey', 'native')`),
  ],
);

export const roles = pgTable(
  'roles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').$type<RoleName>().notNull(),
    /** Jurisdiction scope; null only for admin. Scope = this code and its descendants. */
    psgcCode: text('psgc_code').references(() => jurisdictions.psgcCode),
    /** Who granted it. No FK: the granter's account may be deleted; the audit log keeps the history. */
    grantedBy: uuid('granted_by'),
    grantedAt: tz('granted_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('roles_user_role_scope_key').on(t.userId, t.role, sql`coalesce(${t.psgcCode}, '')`),
    check(
      'roles_role',
      sql`${t.role} in ('moderator', 'venue_manager', 'lgu_officer', 'organiser', 'admin')`,
    ),
  ],
);

// ---------------------------------------------------------------- places and jurisdictions

export const jurisdictions = pgTable(
  'jurisdictions',
  {
    psgcCode: text('psgc_code').primaryKey(),
    name: text('name').notNull(),
    /** reg, prov, city, mun, submun, bgy */
    level: text('level').notNull(),
    parent: text('parent'),
    geom: multiPolygon('geom'),
    isDemo: boolean('is_demo').notNull().default(false),
  },
  (t) => [
    index('jurisdictions_parent_idx').on(t.parent),
    index('jurisdictions_geom_gist').using('gist', t.geom),
  ],
);

// ---------------------------------------------------------------- community reports

export const reports = pgTable(
  'reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    submissionKey: text('submission_key'),
    submissionHash: text('submission_hash'),
    reporterId: uuid('reporter_id').references(() => users.id, { onDelete: 'set null' }),
    category: text('category').notNull(),
    tier: text('tier').notNull(),
    status: text('status').notNull().default('open'),
    geom: point('geom').notNull(),
    /** Stable OSM way id + offset. */
    segmentKey: text('segment_key'),
    /** Free text; deleted at verification when unmoderated, and on account deletion. */
    note: text('note'),
    createdAt: createdAt(),
    expiresAt: tz('expires_at'),
    verifiedAt: tz('verified_at'),
    closedAt: tz('closed_at'),
    mergedInto: uuid('merged_into'),
    /** The reporter was trusted when they sent it: clearing it then needs two people (src/reports/rules.ts). */
    trustedOrigin: boolean('trusted_origin').notNull().default(false),
    /** Bumped on every state change; votes and moderation update only the revision they read. */
    revision: integer('revision').notNull().default(0),
    /** The report changed state since its reporter last opened My reports (the calm "Updated" marker). */
    updateUnseen: boolean('update_unseen').notNull().default(false),
  },
  (t) => [
    uniqueIndex('reports_submission_key').on(t.submissionKey),
    index('reports_geom_gist').using('gist', t.geom),
    index('reports_reporter_idx').on(t.reporterId),
    index('reports_segment_idx').on(t.segmentKey),
    check('reports_tier', sql`${t.tier} in ('temporary', 'permanent')`),
    check('reports_note_len', sql`${t.note} is null or char_length(${t.note}) <= 500`),
    check(
      'reports_status',
      sql`${t.status} in ('open', 'unconfirmed', 'held', 'pending', 'verified', 'cleared', 'rejected', 'merged')`,
    ),
  ],
);

export const reportVotes = pgTable(
  'report_votes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reportId: uuid('report_id')
      .notNull()
      .references(() => reports.id, { onDelete: 'cascade' }),
    /** Nulled 30 days after the report closes (ARCHITECTURE §11.3). */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    kind: text('kind').notNull(),
    distanceM: integer('distance_m'),
    /** Trust weight when cast (src/reports/rules.ts voteWeight). Only counted votes are stored. */
    weight: real('weight').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('report_votes_report_user_key').on(t.reportId, t.userId),
    check('report_votes_kind', sql`${t.kind} in ('still_there', 'cleared', 'confirm')`),
  ],
);

export const photos = pgTable(
  'photos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reportId: uuid('report_id')
      .notNull()
      .references(() => reports.id, { onDelete: 'cascade' }),
    /** Who sent it. A merge can move a photo to someone else's report, so the report's owner is not enough. */
    uploaderId: uuid('uploader_id').references(() => users.id, { onDelete: 'set null' }),
    /** Path in the private Blob store (until approved). */
    privateKey: text('private_key'),
    /** Public Blob URL, set only after approval. */
    publicUrl: text('public_url'),
    status: text('status').notNull().default('pending'),
    width: integer('width'),
    height: integer('height'),
    bytes: integer('bytes'),
    contentType: text('content_type'),
    /** Hidden from the public report page because enough people flagged it; a moderator decides next. */
    hiddenAt: tz('hidden_at'),
    createdAt: createdAt(),
  },
  (t) => [
    index('photos_report_idx').on(t.reportId),
    index('photos_uploader_idx').on(t.uploaderId),
    /** One photo per report while it is pending or shown. */
    uniqueIndex('photos_one_per_report').on(t.reportId).where(sql`${t.status} <> 'rejected'`),
    check('photos_status', sql`${t.status} in ('pending', 'approved', 'rejected')`),
  ],
);

/**
 * "Report this photo" flags (THREAT_MODEL R12). `flagger` is a keyed hash: of the account for signed-in people, of
 * the daily IP key otherwise. One flag per photo per flagger; rows go with the photo or when a moderator reviews it.
 */
export const photoFlags = pgTable(
  'photo_flags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    photoId: uuid('photo_id')
      .notNull()
      .references(() => photos.id, { onDelete: 'cascade' }),
    flagger: text('flagger').notNull(),
    reason: text('reason').notNull(),
    /** src/reports/rules.ts flagWeight: 1 for an established account, 0.5 otherwise. */
    weight: real('weight').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('photo_flags_photo_flagger_key').on(t.photoId, t.flagger),
    check('photo_flags_reason', sql`${t.reason} in ('person', 'private', 'unrelated', 'offensive')`),
  ],
);

/** Opt-in Web Push for a reporter: "one of your reports changed". Payload is fixed; no place, no report id. */
export const reportPush = pgTable(
  'report_push',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('report_push_user_endpoint_key').on(t.userId, t.endpoint),
    check('report_push_endpoint_https', sql`${t.endpoint} like 'https://%' and length(${t.endpoint}) <= 1024`),
  ],
);

/** Post-trip micro-validation. No user_id by design: these rows would otherwise be a trip history. */
export const segmentChecks = pgTable(
  'segment_checks',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    segmentKey: text('segment_key').notNull(),
    /** HMAC(user, daily salt): lets the server drop duplicates without knowing who answered. */
    dedupHash: text('dedup_hash'),
    question: text('question').notNull(),
    answer: text('answer').notNull(),
    distanceM: integer('distance_m'),
    /** Truncated to the day on insert by the API. */
    createdAt: createdAt(),
  },
  (t) => [index('segment_checks_segment_idx').on(t.segmentKey)],
);

export const repairs = pgTable(
  'repairs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reportId: uuid('report_id')
      .notNull()
      .references(() => reports.id, { onDelete: 'cascade' }),
    psgcCode: text('psgc_code').references(() => jurisdictions.psgcCode),
    status: text('status').notNull(),
    officerId: uuid('officer_id').references(() => users.id, { onDelete: 'set null' }),
    note: text('note'),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [check('repairs_status', sql`${t.status} in ('registered', 'scheduled', 'resolved')`)],
);

// ---------------------------------------------------------------- stations and venues

export const stations = pgTable(
  'stations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    line: text('line').notNull(),
    name: text('name').notNull(),
    osmRef: text('osm_ref'),
    geom: point('geom').notNull(),
    /** Stable id from data/stations/stations.json ("mrt3-north-avenue"); a row is created on the first update. */
    slug: text('slug'),
    /** The city the station is in (PSGC); venue managers' scope is checked against it on the server. */
    psgcCode: text('psgc_code'),
  },
  (t) => [index('stations_geom_gist').using('gist', t.geom), uniqueIndex('stations_slug_key').on(t.slug)],
);

export const facilities = pgTable(
  'facilities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    stationId: uuid('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    label: text('label').notNull(),
    /**
     * working, out_of_order or unknown. A status older than 24 hours reads as unknown (docs/VOICE.md §7.3). Planned
     * repairs are the planned_from/planned_until window, shown as closed while it lasts.
     */
    status: text('status').notNull().default('unknown'),
    plannedUntil: tz('planned_until'),
    plannedFrom: tz('planned_from'),
    /** Stable facility id from data/stations/stations.json ("mrt3-north-avenue/elevator-1"). */
    key: text('key'),
    /** Who said it last: 'walker' or 'venue_manager'. */
    source: text('source').notNull().default('walker'),
    /** Staff only: set for venue-manager updates. Walker updates keep no user id (it would be a trip trace). */
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('facilities_station_idx').on(t.stationId),
    uniqueIndex('facilities_key_key').on(t.key),
    check('facilities_status', sql`${t.status} in ('working', 'out_of_order', 'planned_closure', 'unknown')`),
    check('facilities_source', sql`${t.source} in ('walker', 'venue_manager')`),
    check('facilities_planned', sql`${t.plannedFrom} is null or ${t.plannedUntil} is null or ${t.plannedFrom} < ${t.plannedUntil}`),
  ],
);

export const venues = pgTable(
  'venues',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    osmRef: text('osm_ref').notNull(),
    hoursOverride: text('hours_override'),
    accessibleEntrance: point('accessible_entrance'),
    /** The city the venue is in (PSGC), derived on the server from the jurisdiction that covers the entrance. */
    psgcCode: text('psgc_code'),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('venues_osm_ref_key').on(t.osmRef)],
);

// ---------------------------------------------------------------- mapathons

export const mapathons = pgTable(
  'mapathons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    area: multiPolygon('area').notNull(),
    organiserId: uuid('organiser_id').references(() => users.id, { onDelete: 'set null' }),
    startsAt: tz('starts_at'),
    endsAt: tz('ends_at'),
    createdAt: createdAt(),
  },
  (t) => [index('mapathons_area_gist').using('gist', t.area)],
);

export const auditTasks = pgTable(
  'audit_tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    mapathonId: uuid('mapathon_id')
      .notNull()
      .references(() => mapathons.id, { onDelete: 'cascade' }),
    segmentKey: text('segment_key').notNull(),
    status: text('status').notNull().default('open'),
  },
  (t) => [index('audit_tasks_mapathon_idx').on(t.mapathonId)],
);

export const audits = pgTable(
  'audits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => auditTasks.id, { onDelete: 'cascade' }),
    auditorId: uuid('auditor_id').references(() => users.id, { onDelete: 'set null' }),
    answers: jsonb('answers').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('audits_task_idx').on(t.taskId), index('audits_auditor_idx').on(t.auditorId)],
);

// ---------------------------------------------------------------- Hatid (safe-walk sharing)

export const hatidSessions = pgTable(
  'hatid_sessions',
  {
    /** 128-bit random id, 22 base64url characters. */
    id: text('id').primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** HMAC(HATID_SIGNING_SECRET, write token); the token itself is never stored or put in the link. */
    writeTokenHash: text('write_token_hash').notNull(),
    /** Latest position envelope only (AES-GCM, base64url); no history. */
    ciphertext: text('ciphertext'),
    iv: text('iv'),
    /** Encrypted route and arrival time, uploaded once (bounded). */
    routeCiphertext: text('route_ciphertext'),
    /** The walker's display name alone, sealed under label `name` (`iv.ct`). Copied to hatid_ended at the end. */
    nameCiphertext: text('name_ciphertext'),
    lastSeq: integer('last_seq').notNull().default(0),
    viewerCount: integer('viewer_count').notNull().default(0),
    status: text('status').notNull().default('active'),
    deadlineAt: tz('deadline_at'),
    graceS: integer('grace_s').notNull().default(900),
    snoozeUntil: tz('snooze_until'),
    /** When the walker's phone last reported it had stopped moving (cleared when it moves again). No position. */
    stillSince: tz('still_since'),
    /** Last sign of life from the walker's phone (position or heartbeat). */
    beatAt: tz('beat_at'),
    /** When the walker was last asked to check in, and when contacts were last told. Reset by "I'm OK". */
    checkinPushAt: tz('checkin_push_at'),
    stopToldAt: tz('stop_told_at'),
    overdueToldAt: tz('overdue_told_at'),
    /** Short keyed hashes of random viewer ids (at most 20), for "1 person has opened your link". No IPs. */
    viewers: text('viewers').array().notNull().default(sql`'{}'::text[]`),
    createdAt: createdAt(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
    expiresAt: tz('expires_at').notNull(),
  },
  (t) => [
    index('hatid_sessions_owner_idx').on(t.ownerId),
    index('hatid_sessions_expires_idx').on(t.expiresAt),
    check('hatid_sessions_id_shape', sql`${t.id} ~ '^[A-Za-z0-9_-]{22}$'`),
    check('hatid_sessions_cap_12h', sql`${t.expiresAt} <= ${t.createdAt} + interval '12 hours'`),
    check('hatid_sessions_route_len', sql`${t.routeCiphertext} is null or length(${t.routeCiphertext}) <= 44000`),
    check('hatid_sessions_ct_len', sql`${t.ciphertext} is null or length(${t.ciphertext}) <= 2800`),
    check('hatid_sessions_name_len', sql`${t.nameCiphertext} is null or length(${t.nameCiphertext}) <= 600`),
    check('hatid_sessions_viewers_cap', sql`cardinality(${t.viewers}) <= 20`),
  ],
);

export const hatidPush = pgTable(
  'hatid_push',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: text('session_id')
      .notNull()
      .references(() => hatidSessions.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    /** 'contact' (told about stops, lateness and arrival) or 'walker' (asked to check in). */
    role: text('role').notNull().default('contact'),
    createdAt: createdAt(),
  },
  (t) => [
    index('hatid_push_session_idx').on(t.sessionId),
    uniqueIndex('hatid_push_session_endpoint_key').on(t.sessionId, t.endpoint),
    check('hatid_push_role', sql`${t.role} in ('contact', 'walker')`),
    check('hatid_push_endpoint_https', sql`${t.endpoint} like 'https://%' and length(${t.endpoint}) <= 1024`),
  ],
);

/**
 * How a share ended, kept for 24 hours after its row (and every position, the route and the push sign-ups) is deleted,
 * so a contact holding the link reads "Ana arrived at 6:42 pm" instead of a bare "no longer shared".
 * No owner, no position, no route, no distance: the share id the link already holds, the reason, the time, and the
 * name sealed with the link key (the server cannot read it). The Hatid sweep and the retention job delete it at
 * purge_at (THREAT_MODEL H1, H8; docs/DECISIONS.md 2026-12-20).
 */
export const hatidEnded = pgTable(
  'hatid_ended',
  {
    id: text('id').primaryKey(),
    /** 'arrived' or 'stopped' (by the walker), or 'expired' (the share ran out of time). */
    reason: text('reason').notNull(),
    endedAt: tz('ended_at').notNull().defaultNow(),
    nameCiphertext: text('name_ciphertext'),
    purgeAt: tz('purge_at').notNull(),
  },
  (t) => [
    index('hatid_ended_purge_idx').on(t.purgeAt),
    check('hatid_ended_id_shape', sql`${t.id} ~ '^[A-Za-z0-9_-]{22}$'`),
    check('hatid_ended_reason', sql`${t.reason} in ('arrived', 'stopped', 'expired')`),
    check('hatid_ended_name_len', sql`${t.nameCiphertext} is null or length(${t.nameCiphertext}) <= 600`),
    check('hatid_ended_cap_24h', sql`${t.purgeAt} <= ${t.endedAt} + interval '24 hours'`),
  ],
);

// ---------------------------------------------------------------- modes

export const weatherOverrides = pgTable(
  'weather_overrides',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    psgcCode: text('psgc_code').references(() => jurisdictions.psgcCode),
    geom: multiPolygon('geom'),
    mode: text('mode').notNull(),
    source: text('source').notNull(),
    setBy: uuid('set_by').references(() => users.id, { onDelete: 'set null' }),
    until: tz('until').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('weather_overrides_mode', sql`${t.mode} in ('rain', 'typhoon', 'flood')`),
    check('weather_overrides_where', sql`${t.psgcCode} is not null or ${t.geom} is not null`),
  ],
);

// ---------------------------------------------------------------- platform

/** Fixed-window counters (docs/DECISIONS.md, account). Keys are HMAC(IP, daily salt) or a user id, never a raw IP. */
export const rateLimits = pgTable(
  'rate_limits',
  {
    key: text('key').notNull(),
    windowStart: tz('window_start').notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] }), index('rate_limits_window_idx').on(t.windowStart)],
);

/**
 * Append-only. `app_rw` may only INSERT; a trigger rejects UPDATE, DELETE and TRUNCATE for every role,
 * and fills `prev_hash`/`hash` so the chain can be verified (THREAT_MODEL C8).
 * No subject coordinates, Hatid ids or report free text go in here.
 */
export const auditLog = pgTable(
  'audit_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    /** Staff actor. Null for a walker's own self-service actions (export, deletion). No FK on purpose. */
    actorId: uuid('actor_id'),
    role: text('role'),
    action: text('action').notNull(),
    target: text('target'),
    details: jsonb('details').$type<Record<string, unknown>>(),
    at: tz('at').notNull().defaultNow(),
    prevHash: text('prev_hash'),
    hash: text('hash'),
    version: smallint('version').notNull().default(1),
  },
  (t) => [index('audit_log_at_idx').on(t.at), index('audit_log_action_idx').on(t.action)],
);

// ---------------------------------------------------------------- backup of needs and saved places (sync)

/** Kinds of synced item: a saved mobility profile, a saved place, or the home/work shortcut. */
export const SYNC_KINDS = ['profile', 'place', 'shortcut'] as const;
export type SyncKind = (typeof SYNC_KINDS)[number];

/**
 * One row per account that said yes to the backup consent (SPEC AC5: a mobility profile is health information,
 * RA 10173 §3(l)). Deleting the row deletes every synced item (FK cascade), so no item can outlive the consent.
 * `last_sync_at` drives the idle rule in the retention job. The console and snapshot roles get no grant.
 */
export const syncConsents = pgTable(
  'sync_consents',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The consent text the person agreed to, e.g. 'backup-1'. */
    version: text('version').notNull(),
    consentedAt: tz('consented_at').notNull().defaultNow(),
    lastSyncAt: tz('last_sync_at').notNull().defaultNow(),
  },
  (t) => [check('sync_consents_version_shape', sql`${t.version} ~ '^backup-[0-9]{1,3}$'`)],
);

/**
 * A synced profile or place. `body` is AES-256-GCM ciphertext made by the API (server/me/sync.ts), bound to the
 * row's user, kind and item id; null marks a deletion that other devices still need to see. `rev` is the item's
 * revision for compare-and-set (docs/DECISIONS.md, "Profile and saved-place backup").
 */
export const syncedItems = pgTable(
  'synced_items',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => syncConsents.userId, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    itemId: text('item_id').notNull(),
    rev: integer('rev').notNull().default(1),
    body: bytea('body'),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.kind, t.itemId] }),
    check('synced_items_kind', sql`${t.kind} in ('profile', 'place', 'shortcut')`),
    check('synced_items_item_id_length', sql`length(${t.itemId}) between 1 and 128`),
    check('synced_items_body_size', sql`${t.body} is null or octet_length(${t.body}) <= 4096`),
    check('synced_items_rev_positive', sql`${t.rev} >= 1`),
  ],
);
