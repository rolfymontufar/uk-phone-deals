import type { OfferSource, SourceResult } from '../../../application/ports'
import type { Offer } from '../../../domain/offer'
import type { HtmlFetcher } from '../htmlFetcher'
import { parseGoogleStorePage } from './googleStoreParser'

/** Config pages on store.google.com/gb. The Pro pages cover both Pro and Pro XL. */
export const GOOGLE_STORE_PAGES = [
  'https://store.google.com/gb/config/pixel_11?hl=en-GB',
  'https://store.google.com/gb/config/pixel_11_pro?hl=en-GB',
  'https://store.google.com/gb/config/pixel_10?hl=en-GB',
  'https://store.google.com/gb/config/pixel_10_pro?hl=en-GB',
  'https://store.google.com/gb/config/pixel_10a?hl=en-GB',
]

export class GoogleStoreSource implements OfferSource {
  readonly id = 'google-store'
  readonly name = 'Google Store UK'

  constructor(
    private readonly fetcher: HtmlFetcher,
    private readonly now: () => Date,
    private readonly pages = GOOGLE_STORE_PAGES,
  ) {}

  async fetch(): Promise<SourceResult> {
    const offers: Offer[] = []
    const failures: string[] = []
    for (const pageUrl of this.pages) {
      try {
        const html = await this.fetcher.get(pageUrl)
        offers.push(...parseGoogleStorePage(html, { pageUrl, scrapedAt: this.now().toISOString(), sourceId: this.id }))
      } catch (error) {
        failures.push(`${pageUrl}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    if (offers.length === 0) throw new Error(`No Google Store prices found: ${failures.join('; ') || 'no models on sale'}`)
    return { offers, insights: [] }
  }
}
