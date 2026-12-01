import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AmazonStockChecker } from '../src/adapters/scrapers/amazon/AmazonStockChecker'
import { isUkVersion, parseAmazonPage } from '../src/adapters/scrapers/amazon/amazonPageParser'
import { GoogleStoreSource } from '../src/adapters/scrapers/google/GoogleStoreSource'
import { parseGoogleStorePage } from '../src/adapters/scrapers/google/googleStoreParser'
import { PriceSpySource } from '../src/adapters/scrapers/pricespy/PriceSpySource'
import { parsePriceSpyPage, readJsonAfterKey } from '../src/adapters/scrapers/pricespy/priceSpyParser'
import { shopUrl } from '../src/adapters/scrapers/pricespy/shopLinks'
import { parsePayPalOffer, parseSamsungPage } from '../src/adapters/scrapers/samsung/samsungParser'
import { SamsungRenewedSource } from '../src/adapters/scrapers/samsung/SamsungRenewedSource'
import { parseRenewedListing, parseRenewedProduct, siblingUrl } from '../src/adapters/scrapers/samsung/samsungRenewedParser'
import { offer } from './helpers'

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')

describe('PriceSpy parser (real page excerpt)', () => {
  const ctx = {
    phone: { model: 's25', storageGb: 128 } as const,
    productUrl: 'https://pricespy.co.uk/product.php?p=14386013',
    scrapedAt: '2026-11-30T12:00:00.000Z',
    sourceId: 'pricespy',
    historyDays: 90,
  }

  it('reads every offer row with shop, condition, price and stock', () => {
    const { offers } = parsePriceSpyPage(fixture('pricespy-s25-128.html'), ctx)
    expect(offers).toHaveLength(6)
    expect(offers[0]).toMatchObject({ retailer: 'Amazon.co.uk', condition: 'new', price: 479.89, inStock: true })
    expect(offers.find((o) => o.retailer === 'PRC Direct')?.inStock).toBe(false)
    expect(offers.find((o) => o.retailer === 'A1 Tech Deals' && o.condition === 'new')?.wasPrice).toBe(799)
  })

  it('gives every offer an id that is unique across shops', () => {
    const { offers } = parsePriceSpyPage(fixture('pricespy-s25-128.html'), ctx)
    expect(offers[0].id).toBe('pricespy-1751-B0DXFKBB3S')
    expect(new Set(offers.map((o) => o.id)).size).toBe(offers.length)
  })

  it('skips used phones (third-party refurbs are removed later by the domain rule)', () => {
    const { offers } = parsePriceSpyPage(fixture('pricespy-s25-128.html'), ctx)
    expect(offers.find((o) => o.retailer === 'CeX')).toBeUndefined() // "Used" listing
    expect(offers.filter((o) => o.condition === 'refurbished').map((o) => o.retailer)).toEqual(['A1 Tech Deals', 'A1 Tech Deals'])
  })

  it('derives the lowest price of the last 90 days from the history', () => {
    const { insight } = parsePriceSpyPage(fixture('pricespy-s25-128.html'), ctx)
    expect(insight).toMatchObject({ lowestRecent: 414.99, days: 90 })
  })

  it('handles brackets inside strings', () => {
    expect(readJsonAfterKey('{"a":["x]", {"b":"}"}],"c":1}', 'a')).toEqual(['x]', { b: '}' }])
  })

  it('fails loudly when the layout changes, and the source reports it', async () => {
    expect(() => parsePriceSpyPage('<html></html>', ctx)).toThrow(/No offers found/)
    const source = new PriceSpySource({ get: async () => '<html></html>' }, () => new Date(), [{ phone: ctx.phone, id: 1 }])
    await expect(source.fetch()).rejects.toThrow(/All PriceSpy pages failed/)
  })
})

describe('Samsung UK parser (real page excerpt)', () => {
  const offers = parseSamsungPage(fixture('samsung-s26.html'), {
    pageUrl: 'https://www.samsung.com/uk/smartphones/galaxy-s26/buy/',
    scrapedAt: '2026-11-30T12:00:00.000Z',
    sourceId: 'samsung-uk',
  })
  const byKey = Object.fromEntries(offers.map((o) => [`${o.phone.model}-${o.phone.storageGb}`, o]))

  it('returns one offer per model and storage with the promotional price', () => {
    expect(Object.keys(byKey).sort()).toEqual(['s26-256', 's26-512', 's26-fe-128', 's26-fe-256', 's26-fe-512', 's26-plus-256', 's26-plus-512'])
    expect(byKey['s26-256']).toMatchObject({ price: 959, retailer: 'Samsung', condition: 'new', inStock: true })
    expect(byKey['s26-plus-256']).toMatchObject({ price: 929, wasPrice: 1179 })
  })

  it('reads the PayPal discount and trade-in range', () => {
    expect(byKey['s26-256'].promotions).toEqual([
      { kind: 'payment', label: 'Descuento pagando con PayPal', amount: 50, minSpend: 500 },
      { kind: 'trade-in', label: 'Trade-in Samsung', min: 10, max: 548 },
    ])
  })

  it('takes the product photo from the configurator gallery as an absolute URL', () => {
    const withPhoto = parseSamsungPage(fixture('samsung-s26.html'), {
      pageUrl: 'https://www.samsung.com/uk/smartphones/galaxy-s26/buy/',
      scrapedAt: '2026-11-30T12:00:00.000Z',
      sourceId: 'samsung-uk',
    }).filter((o) => o.image)
    expect(withPhoto.length).toBeGreaterThan(0)
    expect(withPhoto[0].image!.url).toMatch(/^https:\/\/images\.samsung\.com\/.+\.jpg$/)
    expect(withPhoto[0].image!.alt).toContain('Galaxy S26')
  })

  it('parses both PayPal banner wordings', () => {
    expect(parsePayPalOffer([{ unfoldTitle: 'Black Friday Offer: £100 off when you pay with PayPal<sup>2</sup>' }])).toMatchObject({ amount: 100, minSpend: undefined })
  })
})

describe('Samsung Certified Re-Newed parser (real page excerpts)', () => {
  const ultraUrl = 'https://www.samsung.com/uk/smartphones/galaxy-s/galaxy-s26-ultra-black-256gb-certified-re-newed-sm5s948bzkdeub/'

  it('lists only Galaxy S25/S26 Re-Newed product pages', () => {
    expect(parseRenewedListing(fixture('samsung-renewed-listing.html'))).toEqual([
      ultraUrl,
      'https://www.samsung.com/uk/smartphones/galaxy-s/galaxy-s26-plus-black-256gb-certified-re-newed-sm5s947bzkdeub/',
      'https://www.samsung.com/uk/smartphones/galaxy-s/galaxy-s26-black-256gb-certified-re-newed-sm5s942bzkgeub/',
    ]) // the Z Fold7 is ignored
  })

  it('reads price, stock, storage and sibling SKUs', () => {
    const product = parseRenewedProduct(fixture('samsung-renewed-s26-ultra.html'), ultraUrl)
    expect(product).toMatchObject({ sku: 'SM5S948BZKDEUB', phone: { model: 's26-ultra', storageGb: 256 }, price: 1149, inStock: true })
    expect(new Set(product.siblings.map((s) => s.storageGb))).toEqual(new Set([256, 512, 1024]))
    expect(product.image).toEqual({
      url: expect.stringMatching(/^https:\/\/images\.samsung\.com\/.+sm5s948bzkdeub/),
      alt: 'Galaxy S26 Ultra Certified Re-Newed',
    })
  })

  it('builds sibling URLs from colour and storage', () => {
    const product = parseRenewedProduct(fixture('samsung-renewed-s26-ultra.html'), ultraUrl)
    const tb = product.siblings.find((s) => s.sku === 'SM5S948BZKHEUB')!
    expect(siblingUrl(product, tb)).toBe('https://www.samsung.com/uk/smartphones/galaxy-s/galaxy-s26-ultra-black-1tb-certified-re-newed-sm5s948bzkheub/')
    const violet = product.siblings.find((s) => s.sku === 'SM5S948BZVGEUB')!
    expect(siblingUrl(product, violet)).toContain('galaxy-s26-ultra-cobalt-violet-512gb-certified-re-newed-sm5s948bzvgeub/')
  })

  it('fetches one page per storage size and marks offers as official refurbs', async () => {
    const pages: Record<string, string> = {
      listing: '<a href="/uk/smartphones/galaxy-s/galaxy-s26-ultra-black-256gb-certified-re-newed-sm5s948bzkdeub/">x</a>',
      [ultraUrl]: fixture('samsung-renewed-s26-ultra.html'),
    }
    const requested: string[] = []
    const fetcher = {
      get: async (url: string) => {
        requested.push(url)
        if (pages[url]) return pages[url]
        throw new Error('HTTP 404')
      },
    }
    const result = await new SamsungRenewedSource(fetcher, () => new Date('2026-11-30T12:00:00Z'), 'listing').fetch()
    expect(result.offers).toHaveLength(1)
    expect(result.offers[0]).toMatchObject({ retailer: 'Samsung', condition: 'refurbished', price: 1149 })
    expect(result.offers[0].image?.url).toContain('images.samsung.com')
    // 512GB and 1TB were each tried in both colours after the first colour 404'd
    expect(requested).toHaveLength(2 + 4)
  })
})

describe('shop links', () => {
  it('builds direct product URLs for Amazon, eBay and Argos', () => {
    expect(shopUrl('Amazon.co.uk', 'B0DPR57RJ1', 'https://pricespy.co.uk/go-to-shop/1751/offer/B0DPR57RJ1')).toBe('https://www.amazon.co.uk/dp/B0DPR57RJ1')
    expect(shopUrl('eBay', 'v1|287435058564|0', undefined)).toBe('https://www.ebay.co.uk/itm/287435058564')
    expect(shopUrl('Argos', '7954568', undefined)).toBe('https://www.argos.co.uk/product/7954568')
  })

  it("falls back to the offer's own redirect to the shop for other shops", () => {
    const clickout = 'https://pricespy.co.uk/go-to-shop/15098/offer/10298963?client_id=1551'
    expect(shopUrl('Currys', '10298963', clickout)).toBe(clickout)
    expect(shopUrl('Currys', '10298963', undefined)).toBeNull()
  })

  it('links parsed offers to the shop, not to the PriceSpy product page', () => {
    const { offers } = parsePriceSpyPage(fixture('pricespy-s25-128.html'), {
      phone: { model: 's25', storageGb: 128 },
      productUrl: 'https://pricespy.co.uk/product.php?p=14386013',
      scrapedAt: '2026-11-30T12:00:00.000Z',
      sourceId: 'pricespy',
      historyDays: 90,
    })
    expect(offers[0].url).toBe('https://www.amazon.co.uk/dp/B0DXFKBB3S')
    expect(offers.every((o) => !o.url.includes('product.php'))).toBe(true)
  })
})

describe('Amazon product page (real page excerpts)', () => {
  it('sees a sold-out phone even when PriceSpy says in stock', () => {
    expect(parseAmazonPage(fixture('amazon-out-of-stock.html'))).toMatchObject({ blocked: false, buyable: false, price: null })
  })

  it('treats "No featured offers available" as not buyable', () => {
    expect(parseAmazonPage(fixture('amazon-no-buybox.html')).buyable).toBe(false)
  })

  it('reads price, seller, stock and the country version from the buy box', () => {
    expect(parseAmazonPage(fixture('amazon-third-party-uk.html'))).toMatchObject({
      buyable: true,
      price: 520,
      seller: 'Click & Get UK',
      availability: 'In stock',
      countryFormat: 'United Kingdom, G...',
    })
    expect(parseAmazonPage(fixture('amazon-sold-by-amazon.html'))).toMatchObject({
      seller: 'Amazon',
      price: 589,
      availability: 'Usually dispatched within 1 to 2 months',
    })
  })

  it('spots a version made for other countries', () => {
    const page = parseAmazonPage(fixture('amazon-eu-import.html'))
    expect(page).toMatchObject({ seller: 'FairTech', countryFormat: 'Italy, Poland, C...' })
    expect(isUkVersion(page.countryFormat)).toBe(false)
    expect(isUkVersion('United Kingdom, G...')).toBe(true)
    expect(isUkVersion(null)).toBe(true)
  })

  it('reports a robot check as unknown instead of out of stock', async () => {
    const checker = new AmazonStockChecker({ get: async () => '<form action="/errors/validateCaptcha">Enter the characters you see below</form>' })
    const amazon = offer({ retailer: 'Amazon.co.uk', url: 'https://www.amazon.co.uk/dp/B0DVC8TJQ1' })
    expect(checker.appliesTo(amazon)).toBe(true)
    expect(checker.appliesTo(offer({ retailer: 'Argos', url: 'https://www.argos.co.uk/product/1234567' }))).toBe(false)
    expect(await checker.check(amazon)).toEqual({ status: 'unknown', reason: 'Amazon asked for a robot check' })
  })

  it('passes the buy box on as a buyable check', async () => {
    const checker = new AmazonStockChecker({ get: async () => fixture('amazon-third-party-uk.html') })
    expect(await checker.check(offer({ retailer: 'Amazon.co.uk', url: 'https://www.amazon.co.uk/dp/B0DVC8TJQ1' }))).toMatchObject({
      status: 'buyable',
      price: 520,
      seller: 'Click & Get UK',
      ukVersion: true,
    })
  })
})

describe('Google Store UK (real page excerpts)', () => {
  const ctx = { pageUrl: 'https://store.google.com/gb/config/pixel_11_pro?hl=en-GB', scrapedAt: '2026-12-01T09:00:00.000Z', sourceId: 'google-store' }
  const byKey = (html: string) => Object.fromEntries(parseGoogleStorePage(html, ctx).map((o) => [`${o.phone.model}-${o.phone.storageGb}`, o]))

  it('splits one page into Pro and Pro XL, one offer per storage size', () => {
    const offers = byKey(fixture('google-store-pixel-11-pro.html'))
    expect(Object.keys(offers).sort()).toEqual([
      'pixel-11-pro-1024',
      'pixel-11-pro-256',
      'pixel-11-pro-512',
      'pixel-11-pro-xl-1024',
      'pixel-11-pro-xl-256',
      'pixel-11-pro-xl-512',
    ])
    expect(offers['pixel-11-pro-256']).toMatchObject({ retailer: 'Google Store', condition: 'new', price: 799, inStock: true })
    expect(offers['pixel-11-pro-xl-256']).toMatchObject({ price: 1079 })
  })

  it('prefers a colour in stock and reports the size as sold out only when every colour is', () => {
    const offers = byKey(fixture('google-store-pixel-11-pro.html'))
    expect(offers['pixel-11-pro-xl-512'].inStock).toBe(true) // one 512GB XL colour is sold out, others are not
    expect(offers['pixel-11-pro-1024'].inStock).toBe(false)
  })

  it('reads the trade-in offer and the product photo', () => {
    const [pixel11] = parseGoogleStorePage(fixture('google-store-pixel-11.html'), ctx)
    expect(pixel11.promotions).toEqual([{ kind: 'trade-in', label: 'Trade-in Google', min: 0, max: 610 }])
    expect(pixel11.image).toEqual({ url: expect.stringMatching(/^https:\/\/lh3\.googleusercontent\.com\//), alt: 'Google Pixel 11' })
    expect(byKey(fixture('google-store-pixel-11-pro.html'))['pixel-11-pro-256'].promotions).toEqual([])
  })

  it('fails loudly when the page has no prices', async () => {
    expect(() => parseGoogleStorePage('<html></html>', ctx)).toThrow(/No Pixel prices/)
    await expect(new GoogleStoreSource({ get: async () => '<html></html>' }, () => new Date(), ['x']).fetch()).rejects.toThrow(/No Google Store prices/)
  })
})
