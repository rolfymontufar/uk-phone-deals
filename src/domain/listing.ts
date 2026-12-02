import type { Condition } from './offer'
import { parseModel, parseStorageGb, type PhoneSpec } from './phone'

/** Mobile networks: their listings are airtime contracts, not one-off purchases. */
const NETWORKS = ['id mobile', 'vodafone', 'o2', 'three', 'ee', 'sky mobile', 'tesco mobile', 'virgin media', 'giffgaff', 'smarty', 'lebara', 'lyca']
const CONTRACT_WORDS = /pay monthly|contract|per month|\/mo\b|a month|monthly|upfront|airtime|\bplan\b|\btariff\b|\d+\s*months?\b(?!\s*(?:manufacturer\s*)?warranty)/i

/** We compare SIM-free phones only: network deals hide the real handset cost in the monthly bill. */
export function isContractListing(title: string, retailer: string): boolean {
  const shop = retailer.toLowerCase()
  return CONTRACT_WORDS.test(title) || NETWORKS.some((n) => shop === n || shop.startsWith(`${n} `))
}

/**
 * Price-comparison pages sometimes file the wrong phone under a product (an S26 under the
 * S26 Ultra, an S23 FE under the S25 FE). A title that names a different model, generation
 * or storage size is rejected; a title that names none of them is given the benefit of the doubt.
 */
export function titleMatchesPhone(title: string, phone: PhoneSpec): boolean {
  // "S25" or "A56": the number must match the phone's own (s25 -> 25, a57 -> 57).
  const generation = /\b[SA](\d{2})\b/i.exec(title.replace(/galaxy\s*/i, ''))
  if (generation && phone.model.slice(1, 3) !== generation[1]) return false
  const model = parseModel(title)
  if (model && model !== phone.model) return false
  if (!model && /\bedge\b/i.test(title)) return false
  const storage = parseStorageGb(title)
  return storage === null || storage === phone.storageGb
}

/**
 * Grey imports: phones made for another market (EU, Hong Kong, China, Japan) and resold here.
 * Samsung UK may refuse warranty repairs, Chinese models (SM-S9310, SM-S9420...) can lack Google
 * services, and plugs or 5G bands can differ. The UK/EU model ends in "B" (S931B) and passes.
 */
const IMPORT_WORDS = /\bEU\b|\bOEM\b|\bHK\b|hong\s*kong|\bchina\b|chinese|global\s+version|\bimport(?:ed)?\b|\bjapan(?:ese)?\b|\bS9\d{2}0\b/i

export function isImportedListing(title: string): boolean {
  return IMPORT_WORDS.test(title)
}

/**
 * Drops prices that are implausibly low for the phone (deposits, accessories, auction
 * starting bids): anything under half the median of the other prices.
 */
export function withoutOutliers<T>(items: readonly T[], price: (item: T) => number): T[] {
  if (items.length < 4) return [...items]
  const sorted = items.map(price).sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  return items.filter((item) => price(item) >= median * 0.5)
}

/**
 * Shops that only sell refurbished or second-hand stock. Price-comparison feeds sometimes tag
 * their phones as "New" (Mobile Direct's "Premium condition" phones, for example), so their
 * listings are never trusted as new.
 */
const REFURB_ONLY_SHOPS = ['mobile direct', 'back market', 'cex', 'musicmagpie', 'music magpie', 'envirofone', 'reboxed', 'the big phone store', 'giffgaff']

/** Words that give away a phone that is not factory-sealed new. */
const NOT_NEW_WORDS =
  /refurb|re-?newed|pre-?owned|\bused\b|open(?:ed)?[\s-]*box|ex[\s-]*display|\bgrade\s*[a-d]\b|\b(?:excellent|very good|pristine|premium) condition|battery health|\bBH\s*\d|cycle count|\bunlocked\s+[a-c]$/i

/**
 * new: must be genuinely new, from a shop that sells new stock, with nothing in the title
 * suggesting otherwise (open box, refurbished, battery health...).
 * refurbished: only when the manufacturer did the work (like Apple Certified Refurbished):
 * genuine parts and a full warranty. Third-party refurbishers are excluded.
 */
export function isAcceptedCondition(condition: Condition, retailer: string, title: string): boolean {
  const shop = retailer.trim().toLowerCase()
  if (condition === 'refurbished') return shop === 'samsung'
  return !REFURB_ONLY_SHOPS.some((r) => shop === r || shop.startsWith(`${r} `)) && !NOT_NEW_WORDS.test(title)
}
