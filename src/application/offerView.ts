import { effectivePrice, type BuyerContext, type PriceLine } from '../domain/effectivePrice'
import { isSlowDispatch, type Condition, type Offer, type PriceInsight, type ProductImage, type Promotion } from '../domain/offer'
import { phoneKey, phoneName, type PhoneModel } from '../domain/phone'
import { dealScore, priceVerdict, type PriceVerdict } from '../domain/scoring'

/** Plain data handed to the UI. Amounts are GBP numbers; formatting is the presenter's job. */
export interface OfferView {
  readonly id: string
  readonly phoneKey: string
  readonly model: PhoneModel
  readonly storageGb: number
  readonly phoneName: string
  readonly retailer: string
  readonly condition: Condition
  readonly inStock: boolean
  readonly url: string
  readonly title: string
  readonly price: number
  readonly wasPrice: number | null
  readonly upfront: number
  readonly effective: number
  readonly savings: readonly PriceLine[]
  /** Promotions the buyer did not qualify for, so the UI can hint at them. */
  readonly unusedPromotions: readonly Promotion[]
  readonly score: number
  readonly verdict: PriceVerdict | null
  readonly lowestRecent: number | null
  readonly scrapedAt: string
  readonly image: ProductImage | null
  /** Marketplace seller inside the shop (e.g. "Click & Get UK" on Amazon), or null when the shop sells it. */
  readonly seller: string | null
  /** confirmed: the shop's own page agreed at scrape time. unverified: that check failed. none: not checked (feed data). */
  readonly stockCheck: 'confirmed' | 'unverified' | 'none'
  readonly availabilityNote: string | null
  /** The shop needs weeks or months to dispatch it. */
  readonly slowDispatch: boolean
}

export function toOfferView(offer: Offer, buyer: BuyerContext, insights: readonly PriceInsight[]): OfferView {
  const price = effectivePrice(offer, buyer)
  const key = phoneKey(offer.phone)
  const insight = offer.condition === 'new' ? insights.find((i) => phoneKey(i.phone) === key) : undefined
  const used = new Set(price.savings.map((s) => s.label))
  return {
    id: offer.id,
    phoneKey: key,
    model: offer.phone.model,
    storageGb: offer.phone.storageGb,
    phoneName: phoneName(offer.phone),
    retailer: offer.retailer,
    condition: offer.condition,
    inStock: offer.inStock,
    url: offer.url,
    title: offer.title,
    price: offer.price,
    wasPrice: offer.wasPrice ?? null,
    upfront: price.upfront,
    effective: price.effective,
    savings: price.savings,
    unusedPromotions: offer.promotions.filter((p) => !used.has(p.label)),
    score: dealScore({ effective: price.effective, condition: offer.condition }),
    verdict: insight ? priceVerdict(offer.price, insight.lowestRecent) : null,
    lowestRecent: insight?.lowestRecent ?? null,
    scrapedAt: offer.scrapedAt,
    image: offer.image ?? null,
    seller: offer.seller && offer.seller.toLowerCase() !== offer.retailer.toLowerCase().split('.')[0] ? offer.seller : null,
    stockCheck: offer.checkedAt !== undefined ? 'confirmed' : offer.stockUnverified ? 'unverified' : 'none',
    availabilityNote: offer.availabilityNote ?? null,
    slowDispatch: isSlowDispatch(offer),
  }
}
