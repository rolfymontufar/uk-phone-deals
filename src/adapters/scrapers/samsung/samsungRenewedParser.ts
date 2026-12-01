import type { ProductImage } from '../../../domain/offer'
import { parseModel, parseStorageGb, type PhoneSpec } from '../../../domain/phone'
import { absoluteUrl } from './samsungParser'

/**
 * Samsung "Certified Re-Newed" phones: refurbished by Samsung itself with genuine parts and a
 * 2-year warranty. The listing page links one product page per model; each product page carries
 * its own price/stock (schema.org JSON-LD) and the list of sibling SKUs (storage, colour) in
 * the `BV-buyingOptionData` input. Sibling pages follow the same URL pattern.
 */

const ORIGIN = 'https://www.samsung.com'
const RENEWED_PATH = /\/uk\/smartphones\/galaxy-s\/galaxy-s2[56][a-z0-9-]*-certified-re-newed-sm5[a-z0-9]+\//g

export function parseRenewedListing(html: string): string[] {
  return [...new Set([...html.matchAll(RENEWED_PATH)].map((m) => ORIGIN + m[0]))]
}

export interface RenewedSibling {
  readonly sku: string
  readonly storageGb: number
  readonly colour: string
}

export interface RenewedProduct {
  readonly sku: string
  readonly phone: PhoneSpec
  readonly name: string
  readonly price: number
  readonly inStock: boolean
  readonly url: string
  readonly siblings: readonly RenewedSibling[]
  readonly image?: ProductImage
}

interface JsonLdProduct {
  '@type'?: string
  name?: string
  sku?: string
  image?: string | string[]
  offers?: { price?: string; availability?: string; priceCurrency?: string }
}

const decodeEntities = (s: string) => s.replace(/&#34;|&quot;/g, '"').replace(/&amp;/g, '&')

function readJsonLdProduct(html: string): JsonLdProduct | null {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const data = JSON.parse(m[1]) as JsonLdProduct
      if (data['@type'] === 'Product' && data.offers?.price) return data
    } catch {
      // other JSON-LD blocks may be malformed; ignore them
    }
  }
  return null
}

function readSiblings(html: string): RenewedSibling[] {
  const m = /id="BV-buyingOptionData"\s+value="([^"]*)"/.exec(html)
  if (!m) return []
  const data = JSON.parse(decodeEntities(m[1])) as Record<string, { Storage?: string; Colour?: string }>
  return Object.entries(data).flatMap(([sku, o]) => {
    const storageGb = parseStorageGb(o.Storage?.replace(/\s+/g, '') ?? '')
    return storageGb ? [{ sku, storageGb, colour: o.Colour ?? '' }] : []
  })
}

export function parseRenewedProduct(html: string, url: string): RenewedProduct {
  const product = readJsonLdProduct(html)
  if (!product?.sku || !product.name) throw new Error(`No Re-Newed product data on ${url}`)
  const model = parseModel(product.name)
  const siblings = readSiblings(html)
  const self = siblings.find((s) => s.sku === product.sku)
  const storageGb = self?.storageGb ?? parseStorageGb(url.replace(/-/g, ' '))
  if (!model || !storageGb) throw new Error(`Unrecognised Re-Newed model "${product.name}" on ${url}`)
  return {
    sku: product.sku,
    phone: { model, storageGb },
    name: product.name,
    price: Number(product.offers?.price),
    inStock: product.offers?.availability?.toLowerCase().includes('instock') ?? false,
    url,
    siblings,
    image: readImage(product),
  }
}

function readImage(product: JsonLdProduct): ProductImage | undefined {
  const url = Array.isArray(product.image) ? product.image[0] : product.image
  return url ? { url: absoluteUrl(url), alt: product.name ?? '' } : undefined
}

const slug = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '-')
const storageSlug = (gb: number) => (gb >= 1024 ? `${gb / 1024}tb` : `${gb}gb`)

/** Builds a sibling's page URL from the current one by swapping colour, storage and SKU. */
export function siblingUrl(current: RenewedProduct, sibling: RenewedSibling): string | null {
  const me = current.siblings.find((s) => s.sku === current.sku)
  if (!me) return null
  const tail = `-${slug(me.colour)}-${storageSlug(me.storageGb)}-certified-re-newed-${current.sku.toLowerCase()}/`
  if (!current.url.endsWith(tail)) return null
  const base = current.url.slice(0, -tail.length)
  return `${base}-${slug(sibling.colour)}-${storageSlug(sibling.storageGb)}-certified-re-newed-${sibling.sku.toLowerCase()}/`
}
