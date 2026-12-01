/**
 * Turns a PriceSpy offer into a link that opens the shop's own product page.
 *
 * For shops with a stable, public product-URL pattern we build the link straight from the
 * shop's product id (Amazon ASIN, eBay item number, Argos catalogue number). For the rest we
 * use the offer's own clickout link, which redirects the buyer's browser to that exact product
 * in the shop. Our scraper never follows those redirects itself (robots.txt disallows it).
 */
const DIRECT: Array<{ shop: RegExp; build: (offerId: string) => string | null }> = [
  { shop: /^amazon/i, build: (id) => (/^[A-Z0-9]{10}$/.test(id) ? `https://www.amazon.co.uk/dp/${id}` : null) },
  {
    shop: /^ebay$/i,
    build: (id) => {
      const item = /^v1\|(\d+)\|/.exec(id)?.[1] ?? (/^\d+$/.test(id) ? id : null)
      return item ? `https://www.ebay.co.uk/itm/${item}` : null
    },
  },
  { shop: /^argos$/i, build: (id) => (/^\d{7}$/.test(id) ? `https://www.argos.co.uk/product/${id}` : null) },
]

export function shopUrl(shopName: string, shopOfferId: string, clickoutUrl: string | undefined): string | null {
  const rule = DIRECT.find((r) => r.shop.test(shopName.trim()))
  const direct = rule?.build(shopOfferId.trim()) ?? null
  if (direct) return direct
  return clickoutUrl?.startsWith('https://') ? clickoutUrl : null
}
