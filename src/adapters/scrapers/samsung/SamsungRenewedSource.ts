import type { OfferSource, SourceResult } from '../../../application/ports'
import type { Offer } from '../../../domain/offer'
import { phoneName } from '../../../domain/phone'
import type { HtmlFetcher } from '../htmlFetcher'
import { parseRenewedListing, parseRenewedProduct, siblingUrl, type RenewedProduct } from './samsungRenewedParser'

export const RENEWED_LISTING_URL = 'https://www.samsung.com/uk/smartphones/all-smartphones/?certified-re-newed'

/**
 * Official Samsung refurbished phones. Colours cost the same, so we fetch one page per
 * storage size (trying another colour if a page is missing) to keep requests low.
 */
export class SamsungRenewedSource implements OfferSource {
  readonly id = 'samsung-renewed'
  readonly name = 'Samsung Certified Re-Newed'

  constructor(
    private readonly fetcher: HtmlFetcher,
    private readonly now: () => Date,
    private readonly listingUrl = RENEWED_LISTING_URL,
  ) {}

  async fetch(): Promise<SourceResult> {
    const productUrls = parseRenewedListing(await this.fetcher.get(this.listingUrl))
    if (productUrls.length === 0) throw new Error('No Galaxy S25/S26 Re-Newed phones listed')

    const products: RenewedProduct[] = []
    for (const url of productUrls) {
      const entry = await this.tryProduct(url)
      if (!entry) continue
      products.push(entry)
      const storages = [...new Set(entry.siblings.map((s) => s.storageGb))].filter((gb) => gb !== entry.phone.storageGb)
      for (const gb of storages) {
        for (const sibling of entry.siblings.filter((s) => s.storageGb === gb)) {
          const siblingPage = siblingUrl(entry, sibling)
          const found = siblingPage ? await this.tryProduct(siblingPage) : null
          if (found) {
            products.push(found)
            break
          }
        }
      }
    }

    if (products.length === 0) throw new Error('Could not read any Re-Newed product page')
    const scrapedAt = this.now().toISOString()
    return {
      offers: products.map(
        (p): Offer => ({
          id: `samsung-renewed-${p.sku}`,
          phone: p.phone,
          retailer: 'Samsung',
          condition: 'refurbished',
          price: p.price,
          inStock: p.inStock,
          url: p.url,
          title: `${phoneName(p.phone)} Certified Re-Newed`,
          source: this.id,
          scrapedAt,
          promotions: [],
          image: p.image,
        }),
      ),
      insights: [],
    }
  }

  private async tryProduct(url: string): Promise<RenewedProduct | null> {
    try {
      return parseRenewedProduct(await this.fetcher.get(url), url)
    } catch {
      return null
    }
  }
}
