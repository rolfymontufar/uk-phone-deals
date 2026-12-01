import type { Offer, PriceInsight } from '../domain/offer'
import { isAcceptedCondition, isContractListing, isImportedListing, titleMatchesPhone, withoutOutliers } from '../domain/listing'
import { isTrustedRetailer } from '../domain/retailers'
import { phoneKey } from '../domain/phone'
import type { Clock, DealsSnapshot, OfferSource, SourceStatus, StockCheck, StockChecker } from './ports'

export interface CollectLog {
  info(message: string): void
  warn(message: string): void
}

/**
 * Runs every source in turn. A failing source never breaks the run: its offers from the
 * previous snapshot are kept (with their original dates) and the failure is reported.
 */
export class CollectOffers {
  constructor(
    private readonly sources: readonly OfferSource[],
    private readonly clock: Clock,
    private readonly log: CollectLog,
    private readonly checkers: readonly StockChecker[] = [],
  ) {}

  async execute(previous: DealsSnapshot | null): Promise<DealsSnapshot> {
    const statuses: SourceStatus[] = []
    const offers: Offer[] = []
    const insights: PriceInsight[] = []

    for (const source of this.sources) {
      try {
        const result = await source.fetch()
        const valid = result.offers.filter(isValidOffer)
        offers.push(...valid)
        insights.push(...result.insights)
        statuses.push({
          id: source.id,
          name: source.name,
          ok: true,
          fetchedAt: this.clock.now().toISOString(),
          offerCount: valid.length,
        })
        this.log.info(`${source.name}: ${valid.length} offers`)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        // Re-check old offers too, so a rule added since the last run still applies.
        const kept = previous?.offers.filter((o) => o.source === source.id).filter(isValidOffer) ?? []
        offers.push(...kept)
        insights.push(...(previous?.insights.filter((i) => i.source === source.id) ?? []))
        const before = previous?.sources.find((s) => s.id === source.id)
        statuses.push({
          id: source.id,
          name: source.name,
          ok: false,
          fetchedAt: before?.fetchedAt ?? null,
          offerCount: kept.length,
          error: message,
        })
        this.log.warn(`${source.name} failed (${message}); kept ${kept.length} previous offers`)
      }
    }

    return {
      generatedAt: this.clock.now().toISOString(),
      sources: statuses,
      // Check stock before picking one offer per shop, so a sold-out colour can give way to one in stock.
      offers: this.withUniqueIds(cheapestPerListing(await this.checkStock(dropPriceOutliers(offers)))),
      insights,
    }
  }

  /**
   * Asks the shop itself about offers a feed reported in stock. Sold out or no featured offer:
   * marked out of stock. A different phone or a grey import behind the link: dropped.
   * Unreadable page: kept as reported but flagged `stockUnverified`, so it ranks last and the UI says so.
   */
  private async checkStock(offers: readonly Offer[]): Promise<Offer[]> {
    const result: Offer[] = []
    for (const offer of offers) {
      const checker = offer.inStock ? this.checkers.find((c) => c.appliesTo(offer)) : undefined
      if (!checker) {
        result.push(offer)
        continue
      }
      const check = await checker.check(offer).catch((error: unknown): StockCheck => ({
        status: 'unknown',
        reason: error instanceof Error ? error.message : String(error),
      }))
      const label = `${checker.name} ${offer.title.slice(0, 40)}`
      if (check.status === 'unknown') {
        this.log.warn(`${label}: could not check stock (${check.reason}); kept unverified`)
        result.push({ ...offer, stockUnverified: true })
      } else if (check.status === 'not-buyable') {
        this.log.info(`${label}: not available to buy`)
        result.push({ ...offer, inStock: false, checkedAt: this.clock.now().toISOString() })
      } else if ((check.title && (!titleMatchesPhone(check.title, offer.phone) || isImportedListing(check.title))) || !check.ukVersion) {
        this.log.info(`${label}: dropped, the page sells ${check.ukVersion ? 'a different phone' : 'an imported version'}`)
      } else {
        result.push({
          ...offer,
          price: check.price ?? offer.price,
          seller: check.seller ?? undefined,
          availabilityNote: check.availability && !/^in stock\.?$/i.test(check.availability) ? check.availability : undefined,
          checkedAt: this.clock.now().toISOString(),
        })
      }
    }
    return result
  }

  /** The web app keys every row by offer id, so a clash would show the wrong rows; never let one through. */
  private withUniqueIds(offers: readonly Offer[]): Offer[] {
    const seen = new Map<string, number>()
    return offers.map((offer) => {
      const count = seen.get(offer.id) ?? 0
      seen.set(offer.id, count + 1)
      if (count === 0) return offer
      this.log.warn(`Duplicate offer id ${offer.id} (${offer.retailer}); renamed to ${offer.id}-${count + 1}`)
      return { ...offer, id: `${offer.id}-${count + 1}` }
    })
  }
}

/** A one-off, sealed (or Samsung-refurbished) UK phone from a shop we trust, at a sane price. */
function isValidOffer(offer: Offer): boolean {
  return (
    isTrustedRetailer(offer.retailer) &&
    !isImportedListing(offer.title) &&
    Number.isFinite(offer.price) &&
    offer.price > 50 &&
    offer.price < 3000 &&
    offer.url.startsWith('https://') &&
    titleMatchesPhone(offer.title, offer.phone) &&
    !isContractListing(offer.title, offer.retailer) &&
    isAcceptedCondition(offer.condition, offer.retailer, offer.title)
  )
}

function dropPriceOutliers(offers: readonly Offer[]): Offer[] {
  const byPhone = new Map<string, Offer[]>()
  for (const offer of offers) byPhone.set(phoneKey(offer.phone), [...(byPhone.get(phoneKey(offer.phone)) ?? []), offer])
  return [...byPhone.values()].flatMap((group) => withoutOutliers(group, (o) => o.price))
}

/**
 * Shops often list every colour separately, and the same shop can appear in two sources.
 * Keep one offer per shop, phone and condition: the one carrying promotions (richer data
 * straight from the shop), otherwise the cheapest.
 */
function cheapestPerListing(offers: readonly Offer[]): Offer[] {
  const best = new Map<string, Offer>()
  for (const offer of offers) {
    const key = [phoneKey(offer.phone), offer.retailer.toLowerCase(), offer.condition, offer.inStock].join('|')
    const current = best.get(key)
    if (!current || isBetter(offer, current)) best.set(key, offer)
  }
  return [...best.values()]
}

function isBetter(candidate: Offer, current: Offer): boolean {
  const candidatePromos = candidate.promotions.length > 0
  const currentPromos = current.promotions.length > 0
  if (candidatePromos !== currentPromos) return candidatePromos
  return candidate.price < current.price
}
