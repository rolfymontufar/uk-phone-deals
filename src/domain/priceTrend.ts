import type { Condition } from './offer'
import type { PhoneSpec } from './phone'

export interface PricePoint {
  readonly price: number
  readonly at: string
}

export type TrendDirection = 'down' | 'up' | 'same' | 'new'

/**
 * How the best in-stock store price of one phone (in one condition) moved between two checks.
 * Store price, before PayPal or trade-in, so the comparison does not depend on the buyer's choices.
 */
export interface PriceTrend {
  readonly phone: PhoneSpec
  readonly condition: Condition
  readonly current: PricePoint
  /** Best price at the last check on an earlier day (or the last earlier check); null the first time. */
  readonly previous: PricePoint | null
  /** Lowest best price seen in any check, including this one. */
  readonly lowest: PricePoint
  readonly direction: TrendDirection
  /** current minus previous, in pounds (negative = cheaper); 0 when there is nothing to compare. */
  readonly change: number
}

/** Moves under £1 are noise (99p endings, rounding), not a real price change. */
export function trendDirection(current: number, previous: number | null): TrendDirection {
  if (previous === null) return 'new'
  const diff = current - previous
  if (Math.abs(diff) < 1) return 'same'
  return diff < 0 ? 'down' : 'up'
}
