import type { Condition, Offer, PriceInsight } from '../../../domain/offer'
import { isContractListing, titleMatchesPhone, withoutOutliers } from '../../../domain/listing'
import type { PhoneSpec } from '../../../domain/phone'
import { shopUrl } from './shopLinks'

/**
 * PriceSpy is a Next.js app: the full offer list ("offerRows") and price history
 * ("historyItems") are streamed inside `self.__next_f.push([1,"..."])` script tags.
 * We decode those chunks and read the JSON directly, which is far sturdier than CSS selectors.
 */

interface RawOfferRow {
  id?: string
  shopId?: number
  shopOfferId: string
  clickoutUrl: string
  price: { amount: number; currency: string }
  originalPrice?: { amount: number } | string
  name: string
  condition: string
  stockStatus: string
  shop: { name: string }
}

interface RawHistoryItem {
  date: string
  price: number
  name: string
  shopName: string
}

export function decodeFlightData(html: string): string {
  const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)<\/script>/g)]
  return chunks.map((m) => JSON.parse(`"${m[1]}"`) as string).join('')
}

/** Reads the JSON value that starts right after `"key":` (first occurrence). */
export function readJsonAfterKey<T>(text: string, key: string): T | null {
  const marker = `"${key}":`
  const start = text.indexOf(marker)
  if (start < 0) return null
  const end = findValueEnd(text, start + marker.length)
  return JSON.parse(text.slice(start + marker.length, end)) as T
}

/** Scans one JSON array/object, honouring strings and escapes, and returns the index after it. */
function findValueEnd(text: string, from: number): number {
  let depth = 0
  let inString = false
  for (let i = from; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      if (ch === '\\') i++
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '[' || ch === '{') depth++
    else if (ch === ']' || ch === '}') {
      depth--
      if (depth === 0) return i + 1
    }
  }
  throw new Error('Unterminated JSON value in PriceSpy page')
}

/** Used listings are skipped here; third-party refurbs are dropped later by the domain rule. */
const CONDITION: Record<string, Condition> = { New: 'new', Refurbished: 'refurbished' }

export interface ParseContext {
  readonly phone: PhoneSpec
  readonly productUrl: string
  readonly scrapedAt: string
  readonly sourceId: string
  /** Only history newer than this many days counts as "recent". */
  readonly historyDays: number
}

export function parsePriceSpyPage(html: string, ctx: ParseContext): { offers: Offer[]; insight: PriceInsight | null } {
  const flight = decodeFlightData(html)
  const rows = readJsonAfterKey<RawOfferRow[]>(flight, 'offerRows')
  if (!rows) throw new Error(`No offers found on ${ctx.productUrl} (page layout may have changed)`)

  const offers = rows
    .filter((row) => row.price?.currency === 'GBP' && CONDITION[row.condition])
    .map((row): Offer => {
      // Refurb listings often quote the new RRP as "was"; only trust it for new phones.
      const was = typeof row.originalPrice === 'object' && row.condition === 'New' ? row.originalPrice.amount : undefined
      return {
        // shopOfferId is only unique per shop (ao.com and Boots Kitchen Appliances share AO's numbers);
        // PriceSpy's own row id is "<shopId>-<shopOfferId>".
        id: `pricespy-${row.id ?? `${row.shopId}-${row.shopOfferId}`}`,
        phone: ctx.phone,
        retailer: row.shop.name,
        condition: CONDITION[row.condition],
        price: row.price.amount,
        wasPrice: was && was > row.price.amount ? was : undefined,
        inStock: row.stockStatus === 'InStock',
        // Straight to the shop's product page; the PriceSpy page is only a last resort.
        url: shopUrl(row.shop.name, row.shopOfferId, row.clickoutUrl) ?? ctx.productUrl,
        title: row.name,
        source: ctx.sourceId,
        scrapedAt: ctx.scrapedAt,
        promotions: [],
      }
    })

  const history = readJsonAfterKey<RawHistoryItem[]>(flight, 'historyItems') ?? []
  const since = Date.parse(ctx.scrapedAt) - ctx.historyDays * 86_400_000
  const recent = withoutOutliers(
    history.filter(
    (h) =>
      Date.parse(h.date) >= since &&
      h.price > 0 &&
      titleMatchesPhone(h.name ?? '', ctx.phone) &&
      !isContractListing(h.name ?? '', h.shopName ?? ''),
    ),
    (h) => h.price,
  )
  const insight: PriceInsight | null =
    recent.length > 0
      ? {
          phone: ctx.phone,
          lowestRecent: Math.min(...recent.map((h) => h.price)) / 100,
          days: ctx.historyDays,
          source: ctx.sourceId,
        }
      : null

  return { offers, insight }
}
