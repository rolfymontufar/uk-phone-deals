import type { Offer } from '../domain/offer'
import { phoneKey } from '../domain/phone'
import { mergeDailyHistory, trendDirection, type PricePoint, type PriceTrend } from '../domain/priceTrend'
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
    const trends = trendsAt(snapshot.generatedAt, await this.history.observations())
    return { ...snapshot, priceTrends: withSharedHistory(trends, previous, snapshot.generatedAt) }
  }
}

const trendKey = (t: PriceTrend) => `${phoneKey(t.phone)}|${t.condition}`

/**
 * Adds the days the previous deals.json charted but this machine's database never saw. The
 * GitHub run and a local run each keep their own database; deals.json travels between them
 * through git, so with this both charts end up with every day either of them checked.
 */
export function withSharedHistory(trends: readonly PriceTrend[], previous: DealsSnapshot | null, currentAt: string): PriceTrend[] {
  const from = new Date(new Date(currentAt).getTime() - HISTORY_DAYS * 86_400_000).toISOString()
  const before = new Map((previous?.priceTrends ?? []).map((t) => [trendKey(t), t.history ?? []]))
  return trends.map((t) => {
    // Today's point is always this run's own check.
    const shared = (before.get(trendKey(t)) ?? []).filter((p) => p.at >= from && p.at.slice(0, 10) < currentAt.slice(0, 10))
    if (shared.length === 0) return t
    const history = mergeDailyHistory(shared, t.history ?? [])
    const low = history.reduce((l, p) => (p.price < l.price ? p : l), t.lowest)
    return { ...t, history, lowest: low }
  })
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
      history: dailyBest(series, currentAt),
    })
  }
  return trends
}

/** How far back the price chart goes. */
const HISTORY_DAYS = 90

/** The best reliable price at the last check of each day, oldest first, up to the current check. */
function dailyBest(series: readonly PriceObservation[], currentAt: string): PricePoint[] {
  const from = new Date(new Date(currentAt).getTime() - HISTORY_DAYS * 86_400_000).toISOString()
  const checks = [...new Set(series.filter((o) => o.at >= from && o.at <= currentAt && reliable(o)).map((o) => o.at))].sort()
  const lastOfDay = new Map<string, string>()
  for (const at of checks) lastOfDay.set(day(at), at)
  return [...lastOfDay.values()].map((at) => cheapest(series.filter((o) => o.at === at))!)
}

/**
 * The offer behind a trend's current price, so a price change can link to the shop selling it.
 * Prefers the in-stock offer at exactly that price; falls back to the cheapest in-stock one.
 */
export function offerForTrend(offers: readonly Offer[], trend: PriceTrend): Offer | null {
  const same = offers.filter(
    (o) => o.inStock && o.condition === trend.condition && o.phone.model === trend.phone.model && o.phone.storageGb === trend.phone.storageGb,
  )
  if (same.length === 0) return null
  return same.find((o) => Math.abs(o.price - trend.current.price) < 0.01) ?? same.reduce((low, o) => (o.price < low.price ? o : low))
}
