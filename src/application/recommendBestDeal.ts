import type { BuyerContext } from '../domain/effectivePrice'
import type { Condition, ProductImage } from '../domain/offer'
import { brandOf, MODEL_INFO, PHONE_MODELS, phoneKey, type Brand, type PhoneModel } from '../domain/phone'
import type { PriceTrend } from '../domain/priceTrend'
import { isAmazon } from '../domain/retailers'
import { compareOffers } from './compareOffers'
import type { OfferView } from './offerView'
import type { DealsSnapshot } from './ports'

export type Priority = 'cheapest' | 'latest' | 'best-camera'

export interface Preferences extends BuyerContext {
  readonly budget: number | null
  readonly minStorageGb: number
  readonly conditions: readonly Condition[]
  readonly priority: Priority
  /** Empty means both brands. */
  readonly brands: readonly Brand[]
  /** The ticked models, exactly: every model ticked is "all", none ticked matches nothing. */
  readonly models: readonly PhoneModel[]
}

/** Every model of the chosen brands (both brands when none is chosen), in display order. */
export function brandModels(brands: readonly Brand[]): PhoneModel[] {
  return PHONE_MODELS.filter((m) => brands.length === 0 || brands.includes(brandOf(m)))
}

/** The models a buyer is open to: their ticks, limited to the brands they chose. */
export function modelsFor(prefs: Pick<Preferences, 'brands' | 'models'>): PhoneModel[] {
  return prefs.models.filter((m) => prefs.brands.length === 0 || prefs.brands.includes(brandOf(m)))
}

/**
 * Changes the brands. Models of a brand dropped are unticked, so no hidden tick keeps filtering;
 * a brand that comes into view arrives with all its models ticked, as if seen for the first time.
 * A switch never leaves nothing ticked: picking a brand none of whose models were ticked ticks them all.
 */
export function withBrands<P extends Pick<Preferences, 'brands' | 'models'>>(prefs: P, brands: readonly Brand[]): P {
  const before = new Set(brandModels(prefs.brands))
  const after = brandModels(brands)
  const models = after.filter((m) => !before.has(m) || prefs.models.includes(m))
  return { ...prefs, brands, models: models.length > 0 ? models : after }
}

/** One line of "why this deal": reassurance, or something to check before paying. */
export interface Reason {
  readonly text: string
  readonly tone: 'good' | 'caution'
}

export interface Recommendation {
  readonly best: OfferView
  /** Up to two genuinely different fallbacks, cheapest first. */
  readonly alternatives: readonly OfferView[]
  readonly reasons: readonly Reason[]
  /** A photo of the recommended phone: the offer's own, else any photo of the same model. */
  readonly image: ProductImage | null
  /** How this phone's best store price moved since the previous check, when there is history. */
  readonly trend: PriceTrend | null
}

/**
 * Camera tiers by line and generation, not a lab test: each year's Ultra and Pixel Pro models
 * share the top of their generation, base models come next, then the FE and "a" lines.
 */
const CAMERA_RANK: Record<PhoneModel, number> = {
  's26-ultra': 0,
  'pixel-11-pro-xl': 0,
  'pixel-11-pro': 0,
  's25-ultra': 1,
  'pixel-10-pro-xl': 1,
  'pixel-10-pro': 1,
  's26-plus': 2,
  's26': 2,
  'pixel-11': 2,
  's25-plus': 3,
  's25': 3,
  'pixel-10': 3,
  's26-fe': 4,
  'pixel-10a': 4,
  's25-fe': 5,
  // No telephoto: a macro lens instead, so it sits below every FE and "a".
  'a57': 6,
}

/**
 * Picks the best deal for a buyer. "cheapest" ranks by risk-adjusted price; "latest" and
 * "best-camera" first narrow to the best phone the budget allows, then take its best deal.
 */
export function recommendBestDeal(snapshot: DealsSnapshot, prefs: Preferences): Recommendation | null {
  // compareOffers reads an empty model list as "all", so an impossible pick must stop here.
  const models = modelsFor(prefs)
  if (models.length === 0) return null
  const candidates = compareOffers(
    snapshot,
    {
      models,
      storageGb: null,
      minStorageGb: prefs.minStorageGb,
      conditions: prefs.conditions,
      inStockOnly: true,
    },
    prefs,
    'score',
  )
    .filter((o) => prefs.budget === null || o.effective <= prefs.budget)

  if (candidates.length === 0) return null

  // Stock we could not confirm, or a phone that ships in weeks, only wins when nothing comparable is certain and ships now.
  const doubt = (o: OfferView) => Number(o.stockCheck === 'unverified') * 2 + Number(o.slowDispatch)
  const ranked = [...candidates].sort((a, b) => phoneRank(a, prefs.priority) - phoneRank(b, prefs.priority) || doubt(a) - doubt(b) || a.score - b.score)
  const [best, ...rest] = ranked
  const alternatives = pickAlternatives(best, rest)
  const trend = snapshot.priceTrends?.find((t) => phoneKey(t.phone) === best.phoneKey && t.condition === best.condition) ?? null
  return { best, alternatives, reasons: explain(best, candidates, prefs), image: best.image ?? modelImage(snapshot, best.model), trend }
}

function phoneRank(offer: OfferView, priority: Priority): number {
  if (priority === 'latest') return -MODEL_INFO[offer.model].year
  if (priority === 'best-camera') return CAMERA_RANK[offer.model]
  return 0
}

/**
 * Up to two alternatives from different shops or phones, so the list is genuinely different.
 * They are chosen by the same ranking as the winner but shown cheapest first, which is how people read a list of prices.
 */
function pickAlternatives(best: OfferView, rest: readonly OfferView[]): OfferView[] {
  const picked: OfferView[] = []
  for (const offer of rest) {
    const clash = [best, ...picked].some((p) => p.phoneKey === offer.phoneKey && p.retailer === offer.retailer)
    if (!clash) picked.push(offer)
    if (picked.length === 2) break
  }
  return picked.sort((a, b) => a.effective - b.effective)
}

function modelImage(snapshot: DealsSnapshot, model: PhoneModel): ProductImage | null {
  return snapshot.offers.find((o) => o.phone.model === model && o.image)?.image ?? null
}

function explain(best: OfferView, candidates: readonly OfferView[], prefs: Preferences): Reason[] {
  const reasons: Reason[] = []
  const good = (text: string) => reasons.push({ text, tone: 'good' })
  const caution = (text: string) => reasons.push({ text, tone: 'caution' })
  const samePhone = candidates.filter((c) => c.phoneKey === best.phoneKey)
  const prices = samePhone.map((c) => c.effective).sort((a, b) => a - b)
  const median = prices[Math.floor(prices.length / 2)]
  if (samePhone.length > 2 && median - best.effective >= 5) {
    good(`Cuesta £${Math.round(median - best.effective)} menos que la oferta típica de este móvil (mediana de ${samePhone.length} ofertas).`)
  }
  for (const line of best.savings) good(`Incluye ${line.label}: -£${Math.round(line.amount)}.`)
  if (best.verdict === 'great') good('El precio está en su mínimo de los últimos 3 meses.')
  if (best.verdict === 'high') caution('El precio está por encima de su mínimo reciente; podría bajar.')
  if (best.condition !== 'new') good('Es Certified Re-Newed: reacondicionado por Samsung con piezas originales y 2 años de garantía, como uno nuevo.')
  if (!isAmazon(best.retailer)) good(`${best.retailer} lo vende directamente, con garantía en el Reino Unido y devolución sencilla.`)
  else if (best.stockCheck !== 'confirmed') caution('No pudimos comprobar el stock en Amazon: revisa que se pueda comprar antes de decidir.')
  else if (best.seller) good(`Lo vende ${best.seller} dentro de Amazon, con la garantía A-to-z de Amazon. Stock comprobado en Amazon.`)
  else good('Lo vende y envía Amazon. Stock comprobado en Amazon.')
  if (best.slowDispatch && best.availabilityNote) caution(`${best.retailer} avisa: "${best.availabilityNote}".`)
  if (prefs.tradeInValue !== null && !best.savings.some((s) => s.label.toLowerCase().includes('trade'))) {
    caution('Esta tienda no tiene trade-in: vende tu móvil actual por tu cuenta (CeX, Back Market, eBay).')
  }
  return reasons
}
