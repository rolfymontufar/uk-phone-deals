import type { OfferSource, SourceResult } from '../../../application/ports'
import type { Offer } from '../../../domain/offer'
import type { HtmlFetcher } from '../htmlFetcher'
import { parseSamsungPage } from './samsungParser'

/** Buy pages on samsung.com/uk. Each page holds several devices (e.g. S26, S26+ and S26 FE). */
export const SAMSUNG_PAGES = [
  'https://www.samsung.com/uk/smartphones/galaxy-s26/buy/',
  'https://www.samsung.com/uk/smartphones/galaxy-s26-ultra/buy/',
  'https://www.samsung.com/uk/smartphones/galaxy-s25/buy/',
  'https://www.samsung.com/uk/smartphones/galaxy-s25-ultra/buy/',
  'https://www.samsung.com/uk/smartphones/galaxy-a/galaxy-a57-5g/buy/',
]

export class SamsungUkSource implements OfferSource {
  readonly id = 'samsung-uk'
  readonly name = 'Samsung UK'

  constructor(
    private readonly fetcher: HtmlFetcher,
    private readonly now: () => Date,
    private readonly pages = SAMSUNG_PAGES,
  ) {}

  async fetch(): Promise<SourceResult> {
    const offers: Offer[] = []
    const failures: string[] = []
    for (const pageUrl of this.pages) {
      try {
        const html = await this.fetcher.get(pageUrl)
        offers.push(...parseSamsungPage(html, { pageUrl, scrapedAt: this.now().toISOString(), sourceId: this.id }))
      } catch (error) {
        failures.push(`${pageUrl}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    if (offers.length === 0) throw new Error(`No Samsung prices found: ${failures.join('; ') || 'no models on sale'}`)
    return { offers, insights: [] }
  }
}
