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
  /**
   * Best reliable price per day, oldest first, for the price chart: the last check of each day,
   * like "previous". Absent in snapshots made before the chart existed.
   */
  readonly history?: readonly PricePoint[]
}

/** Moves under £1 are noise (99p endings, rounding), not a real price change. */
export function trendDirection(current: number, previous: number | null): TrendDirection {
  if (previous === null) return 'new'
  const diff = current - previous
  if (Math.abs(diff) < 1) return 'same'
  return diff < 0 ? 'down' : 'up'
}

/**
 * The days to chart. Snapshots made before the chart existed carry no history, but they still
 * know the previous and current price, which is enough for a two-day line.
 */
export function chartPoints(trend: PriceTrend): readonly PricePoint[] {
  if (trend.history && trend.history.length > 1) return trend.history
  return trend.previous ? [trend.previous, trend.current] : [trend.current]
}

/**
 * Joins two daily price histories, oldest first. The same day in both keeps the later check,
 * which is the day's "last check" rule. Lets the GitHub and the local scraper share their days
 * through deals.json, each keeping its own database.
 */
export function mergeDailyHistory(a: readonly PricePoint[], b: readonly PricePoint[]): PricePoint[] {
  const byDay = new Map<string, PricePoint>()
  for (const p of [...a, ...b]) {
    const day = p.at.slice(0, 10)
    const kept = byDay.get(day)
    if (!kept || p.at > kept.at) byDay.set(day, p)
  }
  return [...byDay.values()].sort((x, y) => x.at.localeCompare(y.at))
}

/** How one phone's price moved over every day we have saved, for phones that did not move today. */
export interface PriceMoves {
  /** The first price we saved. */
  readonly first: PricePoint
  /** Today's price minus the first one, in pounds (negative = cheaper). */
  readonly change: number
  /** Days the price went down, and days it went up. */
  readonly downs: number
  readonly ups: number
}

/**
 * Every day-to-day move since we started saving prices, so a drop (or a drop and a rise) stays
 * visible with its chart after the day it happened. Only for phones that did not move since the
 * previous check: today's moves are already in the down and up lists. Null when it never moved.
 */
export function priceMoves(trend: PriceTrend): PriceMoves | null {
  if (trend.direction !== 'same') return null
  const points = chartPoints(trend)
  let downs = 0
  let ups = 0
  for (let i = 1; i < points.length; i++) {
    const move = trendDirection(points[i].price, points[i - 1].price)
    if (move === 'down') downs++
    if (move === 'up') ups++
  }
  if (downs + ups === 0) return null
  const first = points[0]
  return { first, change: Math.round((trend.current.price - first.price) * 100) / 100, downs, ups }
}

/** Whether today's price is the lowest we have seen, give or take pennies. */
export const atLowest = (trend: PriceTrend) => trend.current.price <= trend.lowest.price || trendDirection(trend.current.price, trend.lowest.price) === 'same'
