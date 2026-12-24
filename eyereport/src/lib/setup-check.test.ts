import { describe, expect, it } from 'vitest'
import { databaseUrlProblem } from '../../scripts/migrate'
import { checkSetup } from './setup-check'

const good = {
  DATABASE_URL: 'mysql://u:p@localhost:3306/db',
  SITE_URL: 'https://reports.eyemedia.ng',
  IP_HASH_SECRET: 'a'.repeat(64),
  R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  R2_ACCESS_KEY_ID: 'r2id',
  R2_SECRET_ACCESS_KEY: 'r2secret',
  R2_BUCKET: 'eyereport-media',
  NODE_OPTIONS: '--v8-pool-size=2',
  TURNSTILE_SITE_KEY: '0x4AAAAAAAsitekey',
  TURNSTILE_SECRET_KEY: '0x4AAAAAAAsecretkeysecretkey',
  MUX_TOKEN_ID: 'tok',
  MUX_TOKEN_SECRET: 'sec',
  MUX_SIGNING_KEY_ID: 'kid',
  MUX_SIGNING_KEY_PRIVATE: 'LS0tLS1CRUdJTg==',
  MUX_WEBHOOK_SECRET: 'whs',
  EYE_REPORT_WEBHOOK_SECRET: 'e'.repeat(64),
  EYE_TV_URL: 'https://webtv.eyemedia.ng',
  SMTP_HOST: 'localhost',
  SMTP_TLS_SERVERNAME: 'das132.example.cloud',
  SMTP_PORT: '465',
  SMTP_USER: 'no-reply@eyemedia.ng',
  SMTP_PASS: 'p@ss#word',
  MAIL_FROM: 'EyeReport <no-reply@eyemedia.ng>',
  STORAGE_DIR: '/home/x/eyereport-storage',
}
const level = (env: Record<string, string | undefined>, name: string) => checkSetup(env as unknown as NodeJS.ProcessEnv, databaseUrlProblem).find((l) => l.name === name)

describe('checkSetup', () => {
  it('passes a correct setup and never echoes a value', () => {
    const lines = checkSetup(good as unknown as NodeJS.ProcessEnv, databaseUrlProblem)
    expect(lines.every((l) => l.level === 'ok')).toBe(true)
    const text = JSON.stringify(lines)
    expect(text).not.toContain('p@ss#word')
    expect(text).not.toContain('a'.repeat(64))
  })
  it('accepts an email service and flags a leftover SMTP_TLS_SERVERNAME', () => {
    const service = { ...good, SMTP_HOST: 'smtp-relay.brevo.com', SMTP_PORT: '587', SMTP_USER: '8a1b2c001@smtp-brevo.com', MAIL_FROM: 'EyeReport', MAIL_FROM_ADDRESS: 'no-reply@eyemedia.ng', SMTP_TLS_SERVERNAME: undefined }
    expect(checkSetup(service as unknown as NodeJS.ProcessEnv, databaseUrlProblem).every((l) => l.level === 'ok')).toBe(true)
    expect(level({ ...service, SMTP_TLS_SERVERNAME: 'das132.example.cloud' }, 'SMTP_TLS_SERVERNAME')?.level).toBe('error')
    expect(level({ ...service, MAIL_FROM_ADDRESS: undefined }, 'MAIL_FROM')?.level).toBe('error')
  })
  it("checks Brevo's web API settings instead of SMTP", () => {
    const api = { ...good, SMTP_HOST: undefined, SMTP_USER: undefined, SMTP_PASS: undefined, SMTP_TLS_SERVERNAME: undefined, MAIL_FROM: 'EyeReport', MAIL_FROM_ADDRESS: 'no-reply@eyemedia.ng', BREVO_API_KEY: 'xkeysib-abc123' }
    const lines = checkSetup(api as unknown as NodeJS.ProcessEnv, databaseUrlProblem)
    expect(lines.every((l) => l.level === 'ok')).toBe(true)
    expect(JSON.stringify(lines)).not.toContain('xkeysib-abc123')
    expect(level({ ...api, BREVO_API_KEY: 'xsmtpsib-abc' }, 'BREVO_API_KEY')?.level).toBe('error')
    expect(level({ ...api, MAIL_FROM_ADDRESS: undefined }, 'MAIL_FROM_ADDRESS')?.level).toBe('error')
  })
  it('switches between the web API and SMTP with MAIL_METHOD, keeping both saved', () => {
    const both = { ...good, MAIL_FROM: 'EyeReport', MAIL_FROM_ADDRESS: 'no-reply@eyemedia.ng', BREVO_API_KEY: 'xkeysib-abc123' }
    expect(level(both, 'BREVO_API_KEY')?.level).toBe('ok')
    expect(level({ ...both, MAIL_METHOD: 'smtp' }, 'SMTP_HOST')?.level).toBe('ok')
    expect(level({ ...both, MAIL_METHOD: 'smtp' }, 'BREVO_API_KEY')).toBeUndefined()
    expect(level({ ...both, MAIL_METHOD: 'api' }, 'SMTP_HOST')).toBeUndefined()
    expect(level({ ...both, MAIL_METHOD: 'api', BREVO_API_KEY: undefined }, 'BREVO_API_KEY')?.level).toBe('error')
    expect(level({ ...both, MAIL_METHOD: 'brevo' }, 'MAIL_METHOD')?.level).toBe('error')
  })
  it('finds the problems seen on cPanel', () => {
    expect(level({ ...good, IP_HASH_SECRET: undefined }, 'IP_HASH_SECRET')?.note).toContain('skipped')
    expect(level({ ...good, IP_HASH_SECRET: 'P9z"AU£' + 'x'.repeat(40) }, 'IP_HASH_SECRET')?.level).toBe('error')
    expect(level({ ...good, MAIL_FROM: 'EyeReport' }, 'MAIL_FROM')?.level).toBe('ok')
    expect(level({ ...good, MAIL_FROM: 'EyeReport', SMTP_USER: '' }, 'MAIL_FROM')?.level).toBe('error')
    expect(level({ ...good, SMTP_TLS_SERVERNAME: '' }, 'SMTP_TLS_SERVERNAME')?.level).toBe('error')
    expect(level({ ...good, SITE_URL: 'https://reports.eyemedia.ng/admin' }, 'SITE_URL')?.level).toBe('error')
  })
  it('checks the optional Mux video settings', () => {
    const none = { ...good, MUX_TOKEN_ID: undefined, MUX_TOKEN_SECRET: undefined, MUX_SIGNING_KEY_ID: undefined, MUX_SIGNING_KEY_PRIVATE: undefined }
    expect(level(none, 'MUX_TOKEN_ID')?.level).toBe('warn')
    expect(level({ ...good, MUX_SIGNING_KEY_PRIVATE: undefined }, 'MUX_SIGNING_KEY_PRIVATE')?.level).toBe('error')
    expect(level({ ...good, MUX_SIGNING_KEY_PRIVATE: 'not a key!' }, 'MUX_SIGNING_KEY_PRIVATE')?.level).toBe('error')
    expect(level({ ...good, MUX_WEBHOOK_SECRET: undefined }, 'MUX_WEBHOOK_SECRET')?.level).toBe('warn')
    expect(level({ ...good, MUX_VIDEO_QUALITY: 'best' }, 'MUX_VIDEO_QUALITY')?.level).toBe('error')
    expect(level({ ...good, MUX_API_BASE: 'http://localhost:1' }, 'MUX_API_BASE')?.level).toBe('error')
    expect(JSON.stringify(checkSetup(good as unknown as NodeJS.ProcessEnv, databaseUrlProblem))).not.toContain('LS0tLS1CRUdJTg==')
  })
  it('checks the Eye TV hand-off settings', () => {
    expect(level({ ...good, EYE_REPORT_WEBHOOK_SECRET: undefined }, 'EYE_REPORT_WEBHOOK_SECRET')?.level).toBe('warn')
    expect(level({ ...good, EYE_REPORT_WEBHOOK_SECRET: 'abc123' }, 'EYE_REPORT_WEBHOOK_SECRET')?.level).toBe('error')
    expect(level({ ...good, EYE_REPORT_WEBHOOK_SECRET: 'e'.repeat(50) + ' £' }, 'EYE_REPORT_WEBHOOK_SECRET')?.level).toBe('error')
    expect(level({ ...good, MUX_TOKEN_ID: undefined }, 'EYE_REPORT_WEBHOOK_SECRET')?.level).toBe('warn')
    expect(level(good, 'EYE_REPORT_WEBHOOK_SECRET')?.note).toContain('https://reports.eyemedia.ng/api/integrations/eye-tv')
    expect(level({ ...good, EYE_TV_URL: 'https://webtv.eyemedia.ng/tv' }, 'EYE_TV_URL')?.level).toBe('error')
    expect(level({ ...good, EYETV_JOB_INTERVAL_MS: '1000' }, 'EYETV_JOB_INTERVAL_MS')?.level).toBe('error')
    expect(level({ ...good, CLEANUP_JOB_INTERVAL_MS: '1000' }, 'CLEANUP_JOB_INTERVAL_MS')?.level).toBe('error')
    expect(JSON.stringify(checkSetup(good as unknown as NodeJS.ProcessEnv, databaseUrlProblem))).not.toContain('e'.repeat(64))
  })
  it('checks the R2 photo settings', () => {
    const none = { ...good, R2_ACCOUNT_ID: undefined, R2_ACCESS_KEY_ID: undefined, R2_SECRET_ACCESS_KEY: undefined, R2_BUCKET: undefined }
    expect(level(none, 'R2_BUCKET')?.level).toBe('warn')
    expect(level({ ...none, STORAGE_DIR: undefined }, 'STORAGE_DIR')?.level).toBe('warn')
    expect(level({ ...good, R2_SECRET_ACCESS_KEY: undefined }, 'R2_SECRET_ACCESS_KEY')?.level).toBe('error')
    expect(level({ ...good, R2_ACCOUNT_ID: 'me@example.com' }, 'R2_ACCOUNT_ID')?.level).toBe('error')
    expect(level({ ...good, R2_BUCKET: 'https://x.r2.dev/eyereport' }, 'R2_BUCKET')?.level).toBe('error')
    expect(level({ ...good, R2_ENDPOINT: 'http://localhost:1' }, 'R2_ENDPOINT')?.level).toBe('error')
    expect(JSON.stringify(checkSetup(good as unknown as NodeJS.ProcessEnv, databaseUrlProblem))).not.toContain('r2secret')
  })
  it('checks the Turnstile keys', () => {
    expect(level({ ...good, TURNSTILE_SITE_KEY: undefined, TURNSTILE_SECRET_KEY: undefined }, 'TURNSTILE_SITE_KEY')?.level).toBe('warn')
    expect(level({ ...good, TURNSTILE_SECRET_KEY: undefined }, 'TURNSTILE_SECRET_KEY')?.level).toBe('error')
    expect(level({ ...good, TURNSTILE_SITE_KEY: '1x00000000000000000000AA' }, 'TURNSTILE_SITE_KEY')?.level).toBe('warn')
    expect(level({ ...good, TURNSTILE_SITE_KEY: good.TURNSTILE_SECRET_KEY }, 'TURNSTILE_SITE_KEY')?.level).toBe('error')
    expect(level({ ...good, TURNSTILE_VERIFY_URL: 'http://localhost:1' }, 'TURNSTILE_VERIFY_URL')?.level).toBe('error')
    expect(JSON.stringify(checkSetup(good as unknown as NodeJS.ProcessEnv, databaseUrlProblem))).not.toContain('secretkeysecretkey')
  })
  it('asks for the thread cap', () => {
    expect(level({ ...good, NODE_OPTIONS: undefined }, 'NODE_OPTIONS')?.level).toBe('error')
    expect(level({ ...good, NODE_OPTIONS: '--max-old-space-size=512' }, 'NODE_OPTIONS')?.level).toBe('error')
    expect(level({ ...good, NODE_OPTIONS: '--max-old-space-size=512 --v8-pool-size=2' }, 'NODE_OPTIONS')?.level).toBe('ok')
    expect(level({ ...good, UV_THREADPOOL_SIZE: '64' }, 'UV_THREADPOOL_SIZE')?.level).toBe('warn')
  })
})
