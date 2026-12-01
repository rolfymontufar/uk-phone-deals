import type { DealsSnapshot } from '../src/application/ports'
import type { BuyerContext } from '../src/domain/effectivePrice'
import type { Offer } from '../src/domain/offer'

export const NOBODY: BuyerContext = { tradeInValue: null, countCashback: false, usePaymentOffers: false }

export function offer(overrides: Partial<Offer> = {}): Offer {
  return {
    id: 'o1',
    phone: { model: 's25', storageGb: 128 },
    retailer: 'Amazon.co.uk',
    condition: 'new',
    price: 500,
    inStock: true,
    url: 'https://example.com/p',
    title: 'Galaxy S25',
    source: 'test',
    scrapedAt: '2026-11-30T10:00:00.000Z',
    promotions: [],
    ...overrides,
  }
}

export function snapshot(offers: Offer[], insights: DealsSnapshot['insights'] = []): DealsSnapshot {
  return { generatedAt: '2026-11-30T10:00:00.000Z', sources: [], offers, insights }
}
