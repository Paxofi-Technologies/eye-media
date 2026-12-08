import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { and, asc, gt, isNotNull } from 'drizzle-orm'
import { createDb } from '../src/db/client'
import * as schema from '../src/db/schema'
import { r2Config, r2Exists, r2Put } from '../src/lib/r2'
import { databaseUrlProblem } from './migrate'

/**
 * Copies every photo from the server's photo folder (STORAGE_DIR) to Cloudflare R2 (D44).
 * cPanel → Setup Node.js App → Run JS script → eyereport:move-photos-to-r2. Safe to run again: photos already in
 * R2 are skipped. It never deletes anything: the folder stays as a backup until you remove it yourself.
 */
async function main() {
  const url = process.env.DATABASE_URL
  const problem = databaseUrlProblem(url)
  if (problem) throw new Error(problem)
  const r2 = r2Config()
  if (!r2) throw new Error('Add R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET under Environment variables first.')
  const dir = process.env.STORAGE_DIR?.trim()
  if (!dir) throw new Error('STORAGE_DIR is not set, so there is no photo folder to copy from.')

  const { db, pool } = createDb(url!, 1)
  let copied = 0
  let already = 0
  const missing: string[] = []
  try {
    let after = ''
    for (;;) {
      const rows = await db
        .select({ id: schema.reportMedia.id, key: schema.reportMedia.storageKey })
        .from(schema.reportMedia)
        .where(and(isNotNull(schema.reportMedia.storageKey), gt(schema.reportMedia.id, after)))
        .orderBy(asc(schema.reportMedia.id))
        .limit(200)
      if (!rows.length) break
      for (const row of rows) {
        const key = row.key!
        if (await r2Exists(r2, key)) {
          already++
          continue
        }
        let bytes: Buffer
        try {
          bytes = await readFile(path.join(path.resolve(dir), key))
        } catch {
          missing.push(key)
          continue
        }
        await r2Put(r2, key, bytes, 'image/jpeg')
        if (!(await r2Exists(r2, key))) throw new Error(`R2 did not keep ${key}. Nothing was deleted; run this again.`)
        copied++
        if (copied % 50 === 0) console.log(`… ${copied} copied so far`)
      }
      after = rows.at(-1)!.id
    }
  } finally {
    await pool.end()
  }
  console.log(`Copied ${copied} photo(s) to R2. ${already} were already there.`)
  if (missing.length) {
    console.log(`${missing.length} photo(s) were not in the folder (listed below). Their pages will show no picture:`)
    for (const k of missing.slice(0, 50)) console.log(`  ${k}`)
    process.exitCode = 1
  } else console.log('Every photo is now in R2. The photo folder was left as it is, as a backup.')
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exitCode = 1
})
