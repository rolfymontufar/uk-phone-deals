import type { Offer } from '../domain/offer'
import { phoneKey } from '../domain/phone'
import { trendDirection, type PricePoint, type PriceTrend } from '../domain/priceTrend'
import type { DealsSnapshot, PriceHistory, PriceObservation } from './ports'

/**
 * Saves every check in the price history and tells, for each phone on sale now, whether its
 * best store price went down or up since the user's previous check.
 *
 * "Previous" is the last check on an earlier day, so running the scraper twice in one day still
 * compares with yesterday (or whenever you last looked), not with an hour ago. With no earlier
 * day on record, the last earlier check is used.
 */
export class TrackPrices {
  constructor(private readonly history: PriceHistory) {}

  async execute(snapshot: DealsSnapshot, previous: DealsSnapshot | null): Promise<DealsSnapshot> {
    // First run with history: start from the snapshot already on disk instead of from nothing.
    if (previous && previous.generatedAt !== snapshot.generatedAt && !(await this.history.hasChecks())) {
      await this.history.record(previous.generatedAt, freshOffers(previous))
    }
    await this.history.record(snapshot.generatedAt, freshOffers(snapshot))
    return { ...snapshot, priceTrends: trendsAt(snapshot.generatedAt, await this.history.observations()) }
  }
}

/** Offers a source actually returned in this run; ones carried over after a failure keep their old dates. */
function freshOffers(snapshot: DealsSnapshot): Offer[] {
  const failed = new Set(snapshot.sources.filter((s) => !s.ok).map((s) => s.id))
  return snapshot.offers.filter((o) => !failed.has(o.source))
}

const day = (iso: string) => iso.slice(0, 10)

const reliable = (o: PriceObservation) => o.inStock && o.stockKnown

function cheapest(rows: readonly PriceObservation[]): PricePoint | null {
  const prices = rows.filter(reliable)
  if (prices.length === 0) return null
  const best = prices.reduce((low, o) => (o.price < low.price ? o : low))
  return { price: best.price, at: best.at }
}

/**
 * Compares like with like. A shop whose stock could not be confirmed in either of the two checks
 * (Amazon behind a robot check) is left out of both sides, so not seeing Amazon this time never
 * reads as a price rise, and an unconfirmed Amazon price never reads as a drop.
 */
export function trendsAt(currentAt: string, observations: readonly PriceObservation[]): PriceTrend[] {
  const byPhone = new Map<string, PriceObservation[]>()
  for (const o of observations) {
    const key = `${phoneKey(o)}|${o.condition}`
    byPhone.set(key, [...(byPhone.get(key) ?? []), o])
  }

  const trends: PriceTrend[] = []
  for (const series of byPhone.values()) {
    const now = series.filter((o) => o.at === currentAt)
    if (!now.some(reliable)) continue // not reliably on sale right now
    const earlierChecks = [...new Set(series.filter((o) => o.at < currentAt && reliable(o)).map((o) => o.at))].sort()
    const earlierDays = earlierChecks.filter((at) => day(at) < day(currentAt))
    const beforeAt = (earlierDays.length > 0 ? earlierDays : earlierChecks).at(-1) ?? null
    const before = beforeAt ? series.filter((o) => o.at === beforeAt) : []

    const unknownShops = new Set([...now, ...before].filter((o) => !o.stockKnown).map((o) => o.retailer))
    const comparable = (o: PriceObservation) => !unknownShops.has(o.retailer)
    const nowComparable = cheapest(now.filter(comparable))
    const beforeComparable = cheapest(before.filter(comparable))
    // Nothing comparable on one side: show today's best reliable price, without a comparison.
    const canCompare = nowComparable !== null && beforeComparable !== null
    const current = canCompare ? nowComparable : cheapest(now)!
    const previous = canCompare ? beforeComparable : null
    const lowest = series
      .filter(reliable)
      .reduce((low, o) => (o.price < low.price || (o.price === low.price && o.at > low.at) ? o : low))

    trends.push({
      phone: { model: now[0].model, storageGb: now[0].storageGb },
      condition: now[0].condition,
      current,
      previous,
      lowest: { price: lowest.price, at: lowest.at },
      direction: trendDirection(current.price, previous?.price ?? null),
      change: previous ? Math.round((current.price - previous.price) * 100) / 100 : 0,
    })
  }
  return trends
}
