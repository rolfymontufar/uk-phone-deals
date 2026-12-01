import type { StockCheck, StockChecker } from '../../../application/ports'
import type { Offer } from '../../../domain/offer'
import { isAmazon } from '../../../domain/retailers'
import type { HtmlFetcher } from '../htmlFetcher'
import { isUkVersion, parseAmazonPage } from './amazonPageParser'

const PRODUCT_PAGE = /^https:\/\/www\.amazon\.co\.uk\/dp\/[A-Z0-9]{10}$/

/**
 * Opens each Amazon product page PriceSpy reports in stock (one polite request each, no login)
 * and reports what the buy box really says. Only /dp/<ASIN> pages are read, never the
 * availability or offer-listing endpoints that robots.txt disallows.
 */
export class AmazonStockChecker implements StockChecker {
  readonly name = 'Amazon'

  constructor(private readonly fetcher: HtmlFetcher) {}

  appliesTo(offer: Offer): boolean {
    return isAmazon(offer.retailer) && PRODUCT_PAGE.test(offer.url)
  }

  async check(offer: Offer): Promise<StockCheck> {
    const page = parseAmazonPage(await this.fetcher.get(offer.url))
    if (page.blocked) return { status: 'unknown', reason: 'Amazon asked for a robot check' }
    if (!page.title) return { status: 'unknown', reason: 'no product on the page (layout may have changed)' }
    if (!page.buyable) return { status: 'not-buyable' }
    return {
      status: 'buyable',
      title: page.title,
      price: page.price,
      seller: page.seller,
      availability: page.availability,
      ukVersion: isUkVersion(page.countryFormat),
    }
  }
}
