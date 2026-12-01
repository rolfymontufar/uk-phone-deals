import type { Offer, ProductImage, Promotion } from '../../../domain/offer'
import { parseModel, parseStorageGb, phoneKey } from '../../../domain/phone'

/**
 * Google Store UK "config" pages (store.google.com/gb/config/<product>, allowed by robots.txt)
 * describe every SKU with schema.org microdata: one AggregateOffer per colour and storage, e.g.
 * "Pixel 11 Pro XL Obsidian (matte) 256GB (Unlocked)", its price and whether it is in stock.
 * One page can hold two models (Pro and Pro XL). Trade-in offers appear as promotion text.
 */

interface Sku {
  readonly description: string
  readonly price: number
  readonly inStock: boolean
}

const attr = (block: string, prop: string) => new RegExp(`itemprop="${prop}"[^>]*content="([^"]*)"`).exec(block)?.[1]

function readSkus(html: string): Sku[] {
  return [...html.matchAll(/<div itemprop="offers"[^>]*>([\s\S]*?)<\/div>/g)].flatMap(([, block]) => {
    const description = attr(block, 'description')?.replace(/\u00a0/g, ' ')
    const price = Number(attr(block, 'lowPrice'))
    if (!description || !Number.isFinite(price) || price <= 0) return []
    return [{ description, price, inStock: /schema\.org\/InStock/.test(block) }]
  })
}

/** "Get up to £610 back with eligible trade-in." The buyer's phone sets the real amount. */
export function parseTradeIn(html: string): Promotion | null {
  const m = /up to £(\d+) back with eligible trade-in/i.exec(html)
  return m ? { kind: 'trade-in', label: 'Trade-in Google', min: 0, max: Number(m[1]) } : null
}

function readImage(html: string): ProductImage | undefined {
  const url = /<meta itemprop="image" content="([^"]+)"/.exec(html)?.[1]
  if (!url) return undefined
  const name = /itemprop="name" content="(?:Buy )?([^"]*Pixel[^"]*)"/.exec(html)?.[1] ?? 'Google Pixel'
  return { url, alt: name }
}

export interface GoogleStoreContext {
  readonly pageUrl: string
  readonly scrapedAt: string
  readonly sourceId: string
}

export function parseGoogleStorePage(html: string, ctx: GoogleStoreContext): Offer[] {
  const skus = readSkus(html)
  if (skus.length === 0) throw new Error(`No Pixel prices on ${ctx.pageUrl} (page layout may have changed)`)
  const tradeIn = parseTradeIn(html)
  const image = readImage(html)

  const best = new Map<string, Offer>()
  for (const sku of skus) {
    const model = parseModel(sku.description)
    const storageGb = parseStorageGb(sku.description)
    if (!model || !storageGb) continue
    const phone = { model, storageGb }
    const offer: Offer = {
      id: `google-store-${phoneKey(phone)}`,
      phone,
      retailer: 'Google Store',
      condition: 'new',
      price: sku.price,
      inStock: sku.inStock,
      url: ctx.pageUrl,
      title: sku.description,
      source: ctx.sourceId,
      scrapedAt: ctx.scrapedAt,
      promotions: tradeIn ? [tradeIn] : [],
      image,
    }
    const current = best.get(phoneKey(phone))
    if (!current || (offer.inStock && !current.inStock) || (offer.inStock === current.inStock && offer.price < current.price)) {
      best.set(phoneKey(phone), offer)
    }
  }
  return [...best.values()]
}
