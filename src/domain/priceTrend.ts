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

/** How long, in days, a drop keeps showing after the day it happened. */
export const RECENT_DROP_DAYS = 7

/** A drop on an earlier day that the price still holds today. */
export interface RecentDrop {
  /** Best price the day before the drop. */
  readonly from: number
  /** The first check at the lower price. */
  readonly at: string
  /** Today's price minus `from`, in pounds (negative). */
  readonly change: number
}

const DAY_MS = 86_400_000
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / DAY_MS)

/**
 * A price that went down on an earlier day and has stayed there since, so a drop is not
 * forgotten the day after it happened. Only for phones that did not move since the previous
 * check: today's moves are already in the down and up lists. Looks at the last move in the
 * daily history: a later rise, or a drop older than `days`, means nothing to show.
 */
export function recentDrop(trend: PriceTrend, days = RECENT_DROP_DAYS): RecentDrop | null {
  if (trend.direction !== 'same') return null
  const points = chartPoints(trend)
  for (let i = points.length - 1; i > 0; i--) {
    const move = trendDirection(points[i].price, points[i - 1].price)
    if (move === 'same') continue
    const dropped = move === 'down' && daysBetween(points[i].at, trend.current.at) <= days
    // Moves under £1 a day are noise, but they must not add up to a different price.
    const held = trendDirection(trend.current.price, points[i].price) === 'same'
    if (!dropped || !held) return null
    const from = points[i - 1].price
    return { from, at: points[i].at, change: Math.round((trend.current.price - from) * 100) / 100 }
  }
  return null
}
