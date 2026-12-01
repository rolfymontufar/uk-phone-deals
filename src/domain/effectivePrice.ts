import type { Offer } from './offer'

export interface BuyerContext {
  /** Estimated trade-in value of the buyer's old phone in GBP, or null if they have nothing to trade. */
  readonly tradeInValue: number | null
  /** Whether to count cashback that must be claimed after purchase. */
  readonly countCashback: boolean
  /** Whether the buyer is happy to use payment-method offers (e.g. pay with PayPal). */
  readonly usePaymentOffers: boolean
}

export interface PriceLine {
  readonly label: string
  readonly amount: number
}

export interface EffectivePrice {
  readonly price: number
  /** What leaves the buyer's account at checkout. */
  readonly upfront: number
  /** Final cost once trade-in and cashback are counted. */
  readonly effective: number
  readonly savings: readonly PriceLine[]
}

const round = (n: number) => Math.round(n * 100) / 100

/**
 * Applies the promotions the buyer can actually use.
 * Trade-in credit is capped by what the shop pays (min..max): a buyer's phone worth £50
 * gets at most £50, and never more than the shop's maximum.
 */
export function effectivePrice(offer: Offer, buyer: BuyerContext): EffectivePrice {
  const savings: PriceLine[] = []
  let upfront = offer.price
  let afterPurchase = 0

  for (const promo of offer.promotions) {
    switch (promo.kind) {
      case 'payment':
        if (buyer.usePaymentOffers && offer.price >= (promo.minSpend ?? 0)) {
          upfront -= promo.amount
          savings.push({ label: promo.label, amount: promo.amount })
        }
        break
      case 'trade-in':
        if (buyer.tradeInValue !== null && buyer.tradeInValue >= promo.min) {
          const credit = Math.min(buyer.tradeInValue, promo.max)
          upfront -= credit
          savings.push({ label: promo.label, amount: credit })
        }
        break
      case 'cashback':
        if (buyer.countCashback) {
          afterPurchase += promo.amount
          savings.push({ label: promo.label, amount: promo.amount })
        }
        break
    }
  }

  upfront = Math.max(0, round(upfront))
  return {
    price: offer.price,
    upfront,
    effective: Math.max(0, round(upfront - afterPurchase)),
    savings,
  }
}
