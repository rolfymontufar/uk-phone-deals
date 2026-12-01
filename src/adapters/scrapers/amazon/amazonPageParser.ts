/**
 * Reads the buy box of an amazon.co.uk product page (/dp/<ASIN>, allowed by robots.txt).
 * PriceSpy's Amazon stock flag lags behind, so this is the source of truth for:
 * whether the phone can be bought right now, at what price, from which seller, and
 * which country's version it is ("– Italy, Poland, ..." under the title means an import).
 */

export interface AmazonPage {
  /** Amazon answered with a robot check instead of the product page. */
  readonly blocked: boolean
  readonly title: string | null
  /** Country versions Amazon lists under the title, or null when it shows none. */
  readonly countryFormat: string | null
  /** True only when the page has a featured offer with an "Add to Basket" button. */
  readonly buyable: boolean
  readonly price: number | null
  readonly seller: string | null
  /** e.g. "In stock", "Only 4 left in stock.", "Usually dispatched within 1 to 2 months". */
  readonly availability: string | null
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&ndash;/g, '–')
    .replace(/&nbsp;/g, ' ')
const clean = (s: string) => decode(s.replace(/<[^>]+>/g, ' ')).replace(/[\u200b\s]+/g, ' ').trim()

function firstText(html: string, pattern: RegExp): string | null {
  const m = pattern.exec(html)
  const text = m ? clean(m[1]) : ''
  return text || null
}

export function parseAmazonPage(html: string): AmazonPage {
  const blocked = /validateCaptcha|Enter the characters you see below|api-services-support@amazon\.com/i.test(html)
  const outOfStock = /id="outOfStock"/.test(html) || /No featured offers available/i.test(html)
  const hasBuyBox = /id="add-to-cart-button"/.test(html)
  const price = Number(/customerVisiblePrice\]\[amount\]"[^>]*value="([\d.]+)"/.exec(html)?.[1] ?? NaN)
  const merchantBlock = /offer-display-feature-name="desktop-merchant-info"[\s\S]*?offer-display-feature-text-message[^>]*>([\s\S]*?)<\//.exec(html)
  const country = firstText(html, /id="countryFormatInformation"[^>]*>([\s\S]*?)<\/span>/)

  return {
    blocked,
    title: firstText(html, /id="productTitle"[^>]*>([\s\S]*?)<\/span>/),
    countryFormat: country ? country.replace(/^–\s*/, '') : null,
    buyable: !blocked && hasBuyBox && !outOfStock,
    price: Number.isFinite(price) && price > 0 ? price : null,
    seller: merchantBlock ? clean(merchantBlock[1]) || null : null,
    availability: firstText(html, /id="availability"[^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/),
  }
}

/** Amazon only lists the country versions it ships; a UK version always names the UK first or among them. */
export function isUkVersion(countryFormat: string | null): boolean {
  return countryFormat === null || /united kingdom|\buk\b|great britain/i.test(countryFormat)
}
