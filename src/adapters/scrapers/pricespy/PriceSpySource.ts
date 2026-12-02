import type { OfferSource, SourceResult } from '../../../application/ports'
import type { Offer, PriceInsight } from '../../../domain/offer'
import type { PhoneSpec } from '../../../domain/phone'
import type { HtmlFetcher } from '../htmlFetcher'
import { parsePriceSpyPage } from './priceSpyParser'

/** PriceSpy product ids for each phone we track (from pricespy.co.uk/product.php?p=<id>). */
export const PRICESPY_PRODUCTS: ReadonlyArray<{ phone: PhoneSpec; id: number }> = [
  { phone: { model: 's26-ultra', storageGb: 256 }, id: 15936856 },
  { phone: { model: 's26-ultra', storageGb: 512 }, id: 15936857 },
  { phone: { model: 's26-plus', storageGb: 256 }, id: 15936866 },
  { phone: { model: 's26', storageGb: 256 }, id: 15936867 },
  { phone: { model: 's26-fe', storageGb: 128 }, id: 17024130 },
  { phone: { model: 's25-ultra', storageGb: 256 }, id: 13866336 },
  { phone: { model: 's25-ultra', storageGb: 512 }, id: 13866328 },
  { phone: { model: 's25-plus', storageGb: 256 }, id: 14386067 },
  { phone: { model: 's25', storageGb: 128 }, id: 14386013 },
  { phone: { model: 's25', storageGb: 256 }, id: 14386066 },
  { phone: { model: 's25-fe', storageGb: 128 }, id: 15177851 },
  // The 6GB RAM 128GB page (16169311) has no shops; Samsung sells that one, PriceSpy's shops the 8GB.
  { phone: { model: 'a57', storageGb: 128 }, id: 16169312 },
  { phone: { model: 'a57', storageGb: 256 }, id: 16169313 },
  { phone: { model: 'pixel-11-pro-xl', storageGb: 256 }, id: 16929173 },
  { phone: { model: 'pixel-11-pro-xl', storageGb: 512 }, id: 16929172 },
  { phone: { model: 'pixel-11-pro', storageGb: 256 }, id: 16929158 },
  { phone: { model: 'pixel-11-pro', storageGb: 512 }, id: 16929159 },
  { phone: { model: 'pixel-11', storageGb: 256 }, id: 16929131 },
  { phone: { model: 'pixel-11', storageGb: 512 }, id: 16929132 },
  { phone: { model: 'pixel-10-pro-xl', storageGb: 256 }, id: 15031511 },
  { phone: { model: 'pixel-10-pro', storageGb: 128 }, id: 15031507 },
  { phone: { model: 'pixel-10', storageGb: 128 }, id: 15031543 },
  { phone: { model: 'pixel-10', storageGb: 256 }, id: 15031549 },
  { phone: { model: 'pixel-10a', storageGb: 128 }, id: 16169314 },
]

export class PriceSpySource implements OfferSource {
  readonly id = 'pricespy'
  readonly name = 'PriceSpy UK'

  constructor(
    private readonly fetcher: HtmlFetcher,
    private readonly now: () => Date,
    private readonly products = PRICESPY_PRODUCTS,
  ) {}

  async fetch(): Promise<SourceResult> {
    const offers: Offer[] = []
    const insights: PriceInsight[] = []
    const failures: string[] = []

    for (const { phone, id } of this.products) {
      const productUrl = `https://pricespy.co.uk/product.php?p=${id}`
      try {
        const html = await this.fetcher.get(productUrl)
        const parsed = parsePriceSpyPage(html, {
          phone,
          productUrl,
          scrapedAt: this.now().toISOString(),
          sourceId: this.id,
          historyDays: 90,
        })
        offers.push(...parsed.offers)
        if (parsed.insight) insights.push(parsed.insight)
      } catch (error) {
        failures.push(`${id}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    if (offers.length === 0) throw new Error(`All PriceSpy pages failed: ${failures.join('; ')}`)
    return { offers, insights }
  }
}
