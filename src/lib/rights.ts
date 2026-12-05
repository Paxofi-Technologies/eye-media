/** Why Eye Media may broadcast (and repeat) a video on the Eye TV channel. Pure, so forms and the server can share it. */
export const RIGHTS_BASES = ['original', 'contributor_agreement', 'licensed', 'other'] as const
export type RightsBasis = (typeof RIGHTS_BASES)[number]

export const RIGHTS_LABELS: Record<RightsBasis, string> = {
  original: 'Original Eye Media content',
  contributor_agreement: 'Contributor / reporter agreement (broadcast and repeat rights)',
  licensed: 'Licensed content (licence on file)',
  other: 'Other (explain in the notes)',
}
