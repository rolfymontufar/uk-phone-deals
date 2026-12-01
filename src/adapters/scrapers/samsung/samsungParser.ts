import type { Offer, ProductImage, Promotion } from '../../../domain/offer'
import { parseModel, parseStorageGb, phoneKey, type PhoneSpec } from '../../../domain/phone'

/**
 * Samsung UK "buy" pages embed the whole configurator as `var BC_GROUP = {...};`:
 * options (device, storage, colour), every SKU with price / promotionPrice / stock,
 * the trade-in range and the promo banners (PayPal discounts, cashback).
 */

interface OptionItem {
  itemId: string
  displayName: string
}
interface BuyingOption {
  typeCode: string
  displayName: string
  optionItems: OptionItem[]
}
interface GalleryItem {
  mediaType?: string
  mediumImage?: string
  mediumImageDesc?: string
  largeImage?: string
  largeImageDesc?: string
}
interface Product {
  modelCode: string
  optionGallery?: GalleryItem[]
  price?: string
  promotionPrice?: string
  stockLevelStatus?: string
  optionMappings: Array<{ typeCode: string; itemId: string }>
}
interface Banner {
  unfoldTitle?: string
  unfoldDescription?: string
}
interface BcGroup {
  buyingOptions: BuyingOption[]
  products: Record<string, Product>
  tradeInMinDiscountPrice?: string
  tradeInDiscountPrice?: string
  tradeinUse?: string
  banners?: Banner[]
}

export function extractBcGroup(html: string): BcGroup {
  const marker = 'var BC_GROUP = '
  const start = html.indexOf(marker)
  if (start < 0) throw new Error('BC_GROUP not found (page layout may have changed)')
  const lineEnd = html.indexOf('\n', start)
  const raw = html.slice(start + marker.length, lineEnd < 0 ? undefined : lineEnd).trim().replace(/;$/, '')
  return JSON.parse(raw) as BcGroup
}

/** Samsung serves protocol-relative image URLs ("//images.samsung.com/..."). */
export const absoluteUrl = (url: string) => (url.startsWith('//') ? `https:${url}` : url)

function galleryImage(product: Product, fallbackAlt: string): ProductImage | undefined {
  const item = product.optionGallery?.find((g) => (g.mediaType ?? 'IMAGE') === 'IMAGE' && (g.mediumImage || g.largeImage))
  const url = item?.mediumImage ?? item?.largeImage
  if (!url) return undefined
  return { url: absoluteUrl(url), alt: stripTags(item?.mediumImageDesc ?? item?.largeImageDesc ?? '') || fallbackAlt }
}

const stripTags = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

/** Finds "£50 off orders over £500 when you pay with PayPal" or "£100 off when you pay with PayPal". */
export function parsePayPalOffer(banners: readonly Banner[]): Promotion | null {
  for (const banner of banners) {
    const text = stripTags(`${banner.unfoldTitle ?? ''} ${banner.unfoldDescription ?? ''}`)
    const m = /£(\d+)\s+off\s+(?:orders\s+over\s+£(\d+)\s+)?when you pay with PayPal/i.exec(text)
    if (m) {
      return {
        kind: 'payment',
        label: 'Descuento pagando con PayPal',
        amount: Number(m[1]),
        minSpend: m[2] ? Number(m[2]) : undefined,
      }
    }
  }
  return null
}

export interface SamsungParseContext {
  readonly pageUrl: string
  readonly scrapedAt: string
  readonly sourceId: string
}

export function parseSamsungPage(html: string, ctx: SamsungParseContext): Offer[] {
  const group = extractBcGroup(html)
  const deviceOpt = group.buyingOptions.find((o) => o.displayName === 'Device')
  const storageOpt = group.buyingOptions.find((o) => o.displayName === 'Storage')
  if (!deviceOpt || !storageOpt) throw new Error('Device/Storage options missing on Samsung page')
  const label = (opt: BuyingOption, id: string | undefined) => opt.optionItems.find((i) => i.itemId === id)?.displayName ?? ''

  const promotions: Promotion[] = []
  const payPal = parsePayPalOffer(group.banners ?? [])
  if (payPal) promotions.push(payPal)
  const tradeMax = Number(group.tradeInDiscountPrice)
  if (group.tradeinUse !== 'N' && tradeMax > 0) {
    promotions.push({
      kind: 'trade-in',
      label: 'Trade-in Samsung',
      min: Number(group.tradeInMinDiscountPrice) || 0,
      max: tradeMax,
    })
  }

  const cheapest = new Map<string, Offer>()
  for (const product of Object.values(group.products)) {
    const price = Number(product.promotionPrice ?? product.price)
    if (!Number.isFinite(price) || price <= 0) continue // not sold direct any more
    const ids = Object.fromEntries(product.optionMappings.map((m) => [m.typeCode, m.itemId]))
    const deviceName = stripTags(label(deviceOpt, ids[deviceOpt.typeCode]))
    const model = parseModel(deviceName)
    const storageGb = parseStorageGb(label(storageOpt, ids[storageOpt.typeCode]))
    if (!model || !storageGb) continue
    const phone: PhoneSpec = { model, storageGb }
    const listPrice = Number(product.price)
    const offer: Offer = {
      id: `samsung-${product.modelCode}`,
      phone,
      retailer: 'Samsung',
      condition: 'new',
      price,
      wasPrice: listPrice > price ? listPrice : undefined,
      inStock: product.stockLevelStatus === 'inStock',
      url: ctx.pageUrl,
      title: `${deviceName} ${label(storageOpt, ids[storageOpt.typeCode])}`,
      source: ctx.sourceId,
      scrapedAt: ctx.scrapedAt,
      promotions,
      image: galleryImage(product, deviceName),
    }
    const key = phoneKey(phone)
    const current = cheapest.get(key)
    if (!current || (offer.inStock && !current.inStock) || (offer.inStock === current.inStock && offer.price < current.price)) {
      cheapest.set(key, offer)
    }
  }
  return [...cheapest.values()]
}
