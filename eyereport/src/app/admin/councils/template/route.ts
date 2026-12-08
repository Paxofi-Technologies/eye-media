import { COUNCILS } from '@/lib/councils'
import { IMPORT_COLUMNS } from '@/lib/council-facts'
import { can } from '@/lib/rbac'
import { getCurrentStaff } from '@/lib/staff-auth'

export const dynamic = 'force-dynamic'

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** A CSV with one row per local government, the place filled in, for editors to complete and import (D41). */
export async function GET() {
  const me = await getCurrentStaff()
  if (!me || me.mustChangePassword || !can(me.role, 'directory.edit')) return new Response('Not found', { status: 404 })
  const lines = [IMPORT_COLUMNS.join(','), ...COUNCILS.map((c) => [c.state, c.name, '', '', '', '', '', ''].map(cell).join(','))]
  return new Response(`﻿${lines.join('\r\n')}\r\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="eyereport-council-figures-template.csv"',
      'Cache-Control': 'no-store',
    },
  })
}
