import type { Condition } from './offer'

/**
 * Every shop we keep is trusted, so the only risk left is condition: an official refurb has a
 * full 2-year warranty but is not sealed new, so £400 refurbished ranks like £412 new.
 */
const CONDITION_PREMIUM: Record<Condition, number> = { new: 0, refurbished: 0.03 }

export interface ScoreInput {
  readonly effective: number
  readonly condition: Condition
}

/** Lower is better. */
export function dealScore(input: ScoreInput): number {
  return Math.round(input.effective * (1 + CONDITION_PREMIUM[input.condition]) * 100) / 100
}

export type PriceVerdict = 'great' | 'fair' | 'high'

/** Compares today's price with the lowest new price seen recently. */
export function priceVerdict(current: number, lowestRecent: number): PriceVerdict {
  if (current <= lowestRecent * 1.03) return 'great'
  if (current <= lowestRecent * 1.12) return 'fair'
  return 'high'
}
