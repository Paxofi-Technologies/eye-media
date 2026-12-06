/**
 * Phone numbers for EyeReport accounts (decision D25). Citizens sign in with their phone number, so every form of
 * the same number must turn into one stored value: Nigerian numbers become +234 followed by 10 digits
 * ("0803 123 4567", "2348031234567" and "+234 803 123 4567" are the same). A number from another country must be
 * written with + and its country code.
 */

const NG_MOBILE = /^[789][01]\d{8}$/

export function normalizePhone(input: string): string | null {
  const raw = input.trim()
  if (!raw || raw.length > 30) return null
  if (!/^\+?[\d\s().-]+$/.test(raw)) return null
  const plus = raw.startsWith('+')
  const digits = raw.replace(/\D/g, '')

  if (!plus && digits.length === 11 && digits.startsWith('0')) return ng(digits.slice(1))
  if (digits.startsWith('234')) {
    let rest = digits.slice(3)
    if (rest.length === 11 && rest.startsWith('0')) rest = rest.slice(1) // +234 0803…
    return ng(rest)
  }
  if (!plus && digits.length === 10) return ng(digits)
  // Other countries: + then 8 to 15 digits, not starting with 0.
  if (plus && /^[1-9]\d{7,14}$/.test(digits)) return `+${digits}`
  return null
}

const ng = (ten: string) => (NG_MOBILE.test(ten) ? `+234${ten}` : null)

/** For showing a number back to its owner: +234 803 123 4567. */
export function formatPhone(e164: string): string {
  const m = /^\+234(\d{3})(\d{3})(\d{4})$/.exec(e164)
  return m ? `+234 ${m[1]} ${m[2]} ${m[3]}` : e164
}
