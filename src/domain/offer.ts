import type { PhoneSpec } from './phone'

/**
 * new: brand-new, from any shop.
 * refurbished: refurbished by the manufacturer itself (Samsung Certified Re-Newed), never third parties.
 * Second-hand and third-party refurbs are deliberately out of scope.
 */
export type Condition = 'new' | 'refurbished'

export const CONDITIONS: readonly Condition[] = ['new', 'refurbished']

/**
 * Extra savings a shop advertises on top of its price.
 * - payment: instant discount for paying with a given method (e.g. PayPal), optional minimum spend.
 * - cashback: money claimed back after purchase (takes weeks).
 * - trade-in: credit for an old phone, between min and max depending on the device.
 */
export type Promotion =
  | { readonly kind: 'payment'; readonly label: string; readonly amount: number; readonly minSpend?: number }
  | { readonly kind: 'cashback'; readonly label: string; readonly amount: number }
  | { readonly kind: 'trade-in'; readonly label: string; readonly min: number; readonly max: number }

/** A product photo the shop publishes, with its own description for screen readers. */
export interface ProductImage {
  readonly url: string
  readonly alt: string
}

export interface Offer {
  readonly id: string
  readonly phone: PhoneSpec
  readonly retailer: string
  readonly condition: Condition
  /** Price in GBP charged at checkout before promotions. */
  readonly price: number
  /** Previous / list price in GBP when the shop shows one. */
  readonly wasPrice?: number
  readonly inStock: boolean
  readonly url: string
  readonly title: string
  readonly source: string
  readonly scrapedAt: string
  readonly promotions: readonly Promotion[]
  /** Product photo when the source publishes one (Samsung pages do; most shops via PriceSpy don't). */
  readonly image?: ProductImage
  /** Who actually sells it inside the shop, when the shop says (Amazon marketplace sellers). */
  readonly seller?: string
  /** When stock, price and seller were confirmed on the shop's own product page. */
  readonly checkedAt?: string
  /**
   * The shop's page should have confirmed this offer but could not be read (e.g. a robot check),
   * so "in stock" is only the feed's word. Such offers rank last and never set a price trend.
   */
  readonly stockUnverified?: boolean
  /** The shop's own wording when it is not plain "In stock", e.g. "Usually dispatched within 1 to 2 months". */
  readonly availabilityNote?: string
}

/** True when the shop says it will take weeks or months to dispatch. */
export function isSlowDispatch(offer: Pick<Offer, 'availabilityNote'>): boolean {
  return /\b(weeks?|months?)\b/i.test(offer.availabilityNote ?? '')
}

/** Lowest new price seen recently for one phone, used to judge whether "now" is a good time to buy. */
export interface PriceInsight {
  readonly phone: PhoneSpec
  readonly lowestRecent: number
  readonly days: number
  readonly source: string
}
