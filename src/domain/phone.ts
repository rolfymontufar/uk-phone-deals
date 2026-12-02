export const BRANDS = ['samsung', 'google'] as const
export type Brand = (typeof BRANDS)[number]

export const BRAND_NAME: Record<Brand, string> = { samsung: 'Samsung', google: 'Google Pixel' }

/**
 * The last two generations of each flagship line, plus the top Galaxy A of the year as the
 * mid-range pick, newest first. Foldables are left out.
 */
export const PHONE_MODELS = [
  's26-ultra',
  's26-plus',
  's26',
  's26-fe',
  's25-ultra',
  's25-plus',
  's25',
  's25-fe',
  'a57',
  'pixel-11-pro-xl',
  'pixel-11-pro',
  'pixel-11',
  'pixel-10-pro-xl',
  'pixel-10-pro',
  'pixel-10',
  'pixel-10a',
] as const

export type PhoneModel = (typeof PHONE_MODELS)[number]

export interface PhoneSpec {
  readonly model: PhoneModel
  readonly storageGb: number
}

interface ModelInfo {
  readonly brand: Brand
  readonly name: string
  /** Name without the line prefix, for compact chips and tabs ("S26 Ultra", "Pixel 11 Pro"). */
  readonly shortName: string
  /** Generation year, used to rank "newest": the Pixel 10a belongs to the 2025 generation. */
  readonly year: number
}

export const MODEL_INFO: Record<PhoneModel, ModelInfo> = {
  's26-ultra': { brand: 'samsung', name: 'Galaxy S26 Ultra', shortName: 'S26 Ultra', year: 2026 },
  's26-plus': { brand: 'samsung', name: 'Galaxy S26+', shortName: 'S26+', year: 2026 },
  's26': { brand: 'samsung', name: 'Galaxy S26', shortName: 'S26', year: 2026 },
  's26-fe': { brand: 'samsung', name: 'Galaxy S26 FE', shortName: 'S26 FE', year: 2026 },
  's25-ultra': { brand: 'samsung', name: 'Galaxy S25 Ultra', shortName: 'S25 Ultra', year: 2025 },
  's25-plus': { brand: 'samsung', name: 'Galaxy S25+', shortName: 'S25+', year: 2025 },
  's25': { brand: 'samsung', name: 'Galaxy S25', shortName: 'S25', year: 2025 },
  's25-fe': { brand: 'samsung', name: 'Galaxy S25 FE', shortName: 'S25 FE', year: 2025 },
  'a57': { brand: 'samsung', name: 'Galaxy A57', shortName: 'A57', year: 2026 },
  'pixel-11-pro-xl': { brand: 'google', name: 'Pixel 11 Pro XL', shortName: 'Pixel 11 Pro XL', year: 2026 },
  'pixel-11-pro': { brand: 'google', name: 'Pixel 11 Pro', shortName: 'Pixel 11 Pro', year: 2026 },
  'pixel-11': { brand: 'google', name: 'Pixel 11', shortName: 'Pixel 11', year: 2026 },
  'pixel-10-pro-xl': { brand: 'google', name: 'Pixel 10 Pro XL', shortName: 'Pixel 10 Pro XL', year: 2025 },
  'pixel-10-pro': { brand: 'google', name: 'Pixel 10 Pro', shortName: 'Pixel 10 Pro', year: 2025 },
  'pixel-10': { brand: 'google', name: 'Pixel 10', shortName: 'Pixel 10', year: 2025 },
  'pixel-10a': { brand: 'google', name: 'Pixel 10a', shortName: 'Pixel 10a', year: 2025 },
}

export const brandOf = (model: PhoneModel): Brand => MODEL_INFO[model].brand

export function phoneKey(phone: PhoneSpec): string {
  return `${phone.model}-${phone.storageGb}`
}

export function phoneName(phone: PhoneSpec): string {
  const storage = phone.storageGb >= 1024 ? `${phone.storageGb / 1024}TB` : `${phone.storageGb}GB`
  return `${MODEL_INFO[phone.model].name} ${storage}`
}

/**
 * Recognises a tracked model inside free text such as "Samsung Galaxy S26+ 5G 12GB RAM 256GB",
 * "Galaxy S25 FE", "Galaxy A57 5G", "Google Pixel 10 Pro XL 5G" or "Pixel 10a". Models we do not
 * follow (Galaxy S Edge, other Galaxy A, Pixel Fold) return null, and so does text naming no phone at all.
 */
export function parseModel(text: string): PhoneModel | null {
  if (/galaxy\s*a57\b/i.test(text)) return 'a57'
  const galaxy = /galaxy\s*s(25|26)\s*(\+|plus|ultra|fe|edge)?/i.exec(text)
  if (galaxy) {
    const variant = (galaxy[2] ?? '').toLowerCase()
    if (variant === 'edge') return null
    const suffix = variant === '+' || variant === 'plus' ? '-plus' : variant ? `-${variant}` : ''
    return `s${galaxy[1]}${suffix}` as PhoneModel
  }
  const pixel = /pixel\s*(10|11)\s*(a\b|pro\s*xl|pro\s*fold|pro|fold|xl)?/i.exec(text)
  if (pixel) {
    const variant = (pixel[2] ?? '').toLowerCase().replace(/\s+/g, ' ')
    if (variant.includes('fold') || variant === 'xl') return null
    const suffix = variant === 'a' ? 'a' : variant === 'pro xl' || variant === 'proxl' ? '-pro-xl' : variant === 'pro' ? '-pro' : ''
    return `pixel-${pixel[1]}${suffix}` as PhoneModel
  }
  return null
}

/** Picks the storage size, ignoring the RAM figure ("256GB | 12GB", "12GB RAM 256GB", "1TB"). */
export function parseStorageGb(text: string): number | null {
  if (/\b1\s*TB\b/i.test(text)) return 1024
  const sizes = [...text.matchAll(/(\d{2,3})\s*GB(?!\s*RAM)/gi)].map((m) => Number(m[1]))
  const storage = sizes.filter((gb) => gb >= 64)
  return storage.length > 0 ? Math.max(...storage) : null
}
