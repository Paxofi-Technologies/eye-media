import { describe, expect, it } from 'vitest'
import { REPORT_STATUSES } from '@/db/schema'
import { availableActions, checkModeration, MODERATION_ACTIONS, RULES } from './moderation'
import { can } from './rbac'

const as = (role: 'admin' | 'editor' | 'moderator') => (p: Parameters<typeof can>[1]) => can(role, p)

describe('moderation rules', () => {
  it('only moves between real statuses', () => {
    for (const a of MODERATION_ACTIONS) {
      expect(REPORT_STATUSES).toContain(RULES[a].to)
      for (const f of RULES[a].from) expect(REPORT_STATUSES).toContain(f)
    }
  })

  it('lets a moderator review but not publish, forward or reopen', () => {
    expect(availableActions('submitted', as('moderator'))).toEqual(['start_review', 'request_info', 'approve', 'reject', 'duplicate', 'spam'])
    expect(availableActions('approved', as('moderator'))).toEqual(['reject'])
    expect(availableActions('published', as('moderator'))).toEqual([])
    expect(checkModeration('publish', 'approved', as('moderator'), {})).toEqual({ ok: false, error: 'forbidden' })
    expect(checkModeration('reopen', 'spam', as('moderator'), {})).toEqual({ ok: false, error: 'forbidden' })
  })

  it('lets an editor publish, forward, resolve and reopen', () => {
    expect(checkModeration('publish', 'approved', as('editor'), {})).toEqual({ ok: true, to: 'published' })
    expect(checkModeration('forward', 'published', as('editor'), { agency: 'LASTMA' })).toEqual({ ok: true, to: 'forwarded' })
    expect(checkModeration('resolve', 'forwarded', as('editor'), {})).toEqual({ ok: true, to: 'resolved' })
    expect(checkModeration('reopen', 'duplicate', as('editor'), {})).toEqual({ ok: true, to: 'under_review' })
  })

  it('refuses a move from the wrong status', () => {
    expect(checkModeration('publish', 'submitted', as('admin'), {})).toEqual({ ok: false, error: 'wrong_status' })
    expect(checkModeration('forward', 'approved', as('admin'), { agency: 'FRSC' })).toEqual({ ok: false, error: 'wrong_status' })
    expect(checkModeration('approve', 'published', as('admin'), {})).toEqual({ ok: false, error: 'wrong_status' })
  })

  it('requires what each action needs', () => {
    expect(checkModeration('request_info', 'submitted', as('moderator'), { message: '  ' })).toEqual({ ok: false, error: 'missing_message' })
    expect(checkModeration('reject', 'submitted', as('moderator'), {})).toEqual({ ok: false, error: 'missing_message' })
    expect(checkModeration('duplicate', 'submitted', as('moderator'), {})).toEqual({ ok: false, error: 'missing_duplicate' })
    expect(checkModeration('forward', 'published', as('editor'), {})).toEqual({ ok: false, error: 'missing_agency' })
  })

  it('keeps users and the log to the right roles', () => {
    expect(can('admin', 'users.manage')).toBe(true)
    expect(can('editor', 'users.manage')).toBe(false)
    expect(can('editor', 'audit.view')).toBe(true)
    expect(can('moderator', 'audit.view')).toBe(false)
    expect(can(null, 'queue.view')).toBe(false)
  })
})
