import 'dotenv/config'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import mysql from 'mysql2/promise'
import { defaultMigrationsDir, describeError } from './migrate'

/**
 * Read-only health report for the database (no changes are made). Run it from cPanel → Setup Node.js App →
 * Run JS script → eyetv:db-check, and send the output to the developer.
 * Checks: table type and character set, the foreign keys the schema expects, rows pointing at missing
 * parents, and how close the account is to its connection limit.
 */
type Fk = { name: string; table: string; column: string; parent: string; parentColumn: string; onDelete: string }

function expectedForeignKeys(dir: string): Fk[] {
  const meta = path.join(dir, 'meta')
  const latest = readdirSync(meta).filter((f) => /^\d+_snapshot\.json$/.test(f)).sort().pop()
  if (!latest) throw new Error(`No schema snapshot in ${meta}`)
  const snap = JSON.parse(readFileSync(path.join(meta, latest), 'utf8')) as {
    tables: Record<string, { foreignKeys?: Record<string, { name: string; tableFrom: string; columnsFrom: string[]; tableTo: string; columnsTo: string[]; onDelete: string }> }>
  }
  return Object.values(snap.tables).flatMap((t) =>
    Object.values(t.foreignKeys ?? {}).map((fk) => ({
      name: fk.name,
      table: fk.tableFrom,
      column: fk.columnsFrom[0]!,
      parent: fk.tableTo,
      parentColumn: fk.columnsTo[0]!,
      onDelete: fk.onDelete,
    })),
  )
}

const id = (s: string) => '`' + s.replace(/`/g, '') + '`'

export async function dbCheck(url: string, dir = defaultMigrationsDir()): Promise<{ lines: string[]; problems: number }> {
  const conn = await mysql.createConnection({ uri: url })
  const lines: string[] = []
  let problems = 0
  const ok = (m: string) => lines.push(`OK    ${m}`)
  const warn = (m: string) => {
    problems++
    lines.push(`WARN  ${m}`)
  }
  try {
    const [[ver]] = (await conn.query('SELECT VERSION() AS v, DATABASE() AS db')) as unknown as [{ v: string; db: string }[]]
    lines.push(`Database ${ver!.db} on ${ver!.v}`)

    const [tables] = (await conn.query(
      "SELECT TABLE_NAME AS t, ENGINE AS e, TABLE_COLLATION AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME",
    )) as unknown as [{ t: string; e: string; c: string }[]]
    const app = tables.filter((r) => r.t !== '__drizzle_migrations')
    const oddTables = app.filter((r) => r.e !== 'InnoDB' || !r.c.startsWith('utf8mb4'))
    if (oddTables.length) for (const r of oddTables) warn(`table ${r.t} is ${r.e} / ${r.c} (expected InnoDB / utf8mb4)`)
    else ok(`${app.length} tables are InnoDB / utf8mb4`)

    const [existing] = (await conn.query(
      'SELECT CONSTRAINT_NAME AS n FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE()',
    )) as unknown as [{ n: string }[]]
    const have = new Set(existing.map((r) => r.n))
    const fks = expectedForeignKeys(dir)
    let present = 0
    for (const fk of fks) {
      const [[o]] = (await conn.query(
        `SELECT COUNT(*) AS n FROM ${id(fk.table)} c LEFT JOIN ${id(fk.parent)} p ON p.${id(fk.parentColumn)} = c.${id(fk.column)} WHERE c.${id(fk.column)} IS NOT NULL AND p.${id(fk.parentColumn)} IS NULL`,
      )) as unknown as [{ n: number }[]]
      const orphans = Number(o!.n)
      if (have.has(fk.name)) present++
      else warn(`missing foreign key ${fk.table}.${fk.column} -> ${fk.parent}${orphans ? ` (${orphans} row(s) point at a missing ${fk.parent} row)` : ''}`)
      if (orphans && have.has(fk.name)) warn(`${orphans} row(s) in ${fk.table}.${fk.column} point at a missing ${fk.parent} row`)
    }
    if (present === fks.length) ok(`all ${fks.length} foreign keys present`)
    else lines.push(`      ${present} of ${fks.length} foreign keys present`)

    // Old YouTube content no longer plays (YouTube support was removed): list what still needs replacing.
    const [[yt]] = (await conn.query(
      "SELECT (SELECT COUNT(*) FROM videos WHERE provider = 'upload') AS uploads, (SELECT COUNT(*) FROM videos WHERE provider = 'youtube' AND status IN ('published', 'approved')) AS videos, (SELECT COUNT(*) FROM live_events WHERE (provider = 'youtube' OR (provider_ref IS NOT NULL AND mux_live_stream_id IS NULL)) AND status IN ('scheduled', 'live')) AS events",
    )) as unknown as [{ uploads: number; videos: number; events: number }[]]
    if (Number(yt!.videos) || Number(yt!.events)) {
      lines.push(
        `NOTE  ${yt!.videos} published video(s) and ${yt!.events} upcoming live event(s) are old YouTube items and show as unavailable: upload the file to replace them, or unpublish them (demo content is removed with eyetv:remove-demo)`,
      )
    } else ok('no old YouTube videos on the site')
    // Videos still stored as files on this server (before Mux): they need MEDIA_DIR and its backups until replaced.
    lines.push(`      old file uploads (before Mux): ${yt!.uploads}`)

    const [[lim]] = (await conn.query(
      'SELECT @@max_connections AS maxConn, @@max_user_connections AS maxUser, (SELECT COUNT(*) FROM information_schema.PROCESSLIST WHERE USER = SUBSTRING_INDEX(CURRENT_USER(), "@", 1)) AS mine',
    )) as unknown as [{ maxConn: number; maxUser: number; mine: number }[]]
    const cap = Number(lim!.maxUser) || Number(lim!.maxConn)
    const pool = Number(process.env.DB_POOL_SIZE ?? 5)
    lines.push(`      connections: ${lim!.mine} open for this account, limit ${cap}${Number(lim!.maxUser) ? ' per account' : ' (server-wide)'}; app pool size ${pool} per process`)
    if (Number(lim!.mine) >= cap * 0.8) warn('connections are close to the limit: lower DB_POOL_SIZE or ask the host for more')
  } finally {
    await conn.end()
  }
  return { lines, problems }
}

if (process.argv[1] && /db-check\.(ts|cjs|js)$/.test(process.argv[1])) {
  dbCheck(process.env.DATABASE_URL!)
    .then(({ lines, problems }) => {
      console.log(lines.join('\n'))
      console.log(problems ? `\n${problems} problem(s) found. Send this output to the developer.` : '\nNo problems found.')
    })
    .catch((err) => {
      console.error(describeError(err))
      process.exit(1)
    })
}
