import type { BuyerContext } from '../domain/effectivePrice'
import type { Condition } from '../domain/offer'
import type { PhoneModel } from '../domain/phone'
import { toOfferView, type OfferView } from './offerView'
import type { DealsSnapshot } from './ports'

export interface CompareFilter {
  readonly models: readonly PhoneModel[]
  readonly storageGb: number | null
  /** The buyer's minimum storage; sizes below it never show. */
  readonly minStorageGb?: number
  readonly conditions: readonly Condition[]
  readonly inStockOnly: boolean
}

/**
 * effective: cheapest final price first. priciest: the reverse. saving: most money off the
 * shop's reference price (was-price when there is one). score: risk-adjusted price, best value first.
 */
export type CompareSort = 'effective' | 'priciest' | 'saving' | 'score'

/** Money off the shop's reference price once the buyer's promotions are applied. */
export function savedAmount(o: OfferView): number {
  return Math.max(0, (o.wasPrice ?? o.price) - o.effective)
}

const COMPARATORS: Record<CompareSort, (a: OfferView, b: OfferView) => number> = {
  effective: (a, b) => a.effective - b.effective,
  priciest: (a, b) => b.effective - a.effective,
  saving: (a, b) => savedAmount(b) - savedAmount(a) || a.effective - b.effective,
  score: (a, b) => a.score - b.score,
}

/** Lists offers matching the filter, cheapest first (by default) once the buyer's promotions are applied. */
export function compareOffers(
  snapshot: DealsSnapshot,
  filter: CompareFilter,
  buyer: BuyerContext,
  sort: CompareSort = 'effective',
): OfferView[] {
  return snapshot.offers
    .filter((o) => filter.models.length === 0 || filter.models.includes(o.phone.model))
    .filter((o) => filter.storageGb === null || o.phone.storageGb === filter.storageGb)
    .filter((o) => o.phone.storageGb >= (filter.minStorageGb ?? 0))
    .filter((o) => filter.conditions.length === 0 || filter.conditions.includes(o.condition))
    .filter((o) => !filter.inStockOnly || o.inStock)
    .map((o) => toOfferView(o, buyer, snapshot.insights))
    .sort(COMPARATORS[sort])
}
