import type { OfferView } from '../../application/offerView'
import type { Condition } from '../../domain/offer'
import type { PriceTrend } from '../../domain/priceTrend'
import type { PriceVerdict } from '../../domain/scoring'

const wholePounds = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 })
const withPence = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** "£520" for whole pounds, "£545.10" otherwise (never "£545.1"). */
export const formatGBP = (amount: number) => (Number.isInteger(Math.round(amount * 100) / 100) ? wholePounds : withPence).format(amount)

export const CONDITION_LABEL: Record<Condition, string> = {
  new: 'Nuevo',
  refurbished: 'Reacondicionado oficial',
}

export const VERDICT_LABEL: Record<PriceVerdict, string> = {
  great: 'Mínimo de 3 meses',
  fair: 'Precio razonable',
  high: 'Por encima de su mínimo',
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

export function ageInDays(iso: string, now = new Date()): number {
  return Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000)
}

/** "Ahorras £120 frente a £599" when the shop shows a previous price or promotions apply. */
export function savingText(offer: OfferView): string | null {
  const reference = offer.wasPrice ?? offer.price
  const saved = reference - offer.effective
  if (saved < 1) return null
  return `Ahorras ${formatGBP(Math.round(saved))} sobre ${formatGBP(reference)}`
}

/** "Usually dispatched within 1 to 2 months" -> "Envío en 1 a 2 meses"; other wording is shown as the shop wrote it. */
export function dispatchText(note: string): string {
  const m = /dispatched within\s+(.+?)\.?$/i.exec(note.trim())
  if (!m) return note
  const span = m[1].replace(/\bto\b/gi, 'a').replace(/\bmonths?\b/gi, (w) => (w.endsWith('s') ? 'meses' : 'mes')).replace(/\bweeks?\b/gi, (w) => (w.endsWith('s') ? 'semanas' : 'semana')).replace(/\bdays?\b/gi, (w) => (w.endsWith('s') ? 'días' : 'día'))
  return `Envío en ${span}`
}

const shortDay = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' })

/** "30 nov" */
export const formatDay = (iso: string) => shortDay.format(new Date(iso)).replace('.', '')

const timeOfDay = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' })
const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString()

/** "el 30 nov", or "las 14:29" when it was earlier the same day as `reference`. */
export function whenText(at: string, reference: string): string {
  return sameDay(at, reference) ? `las ${timeOfDay.format(new Date(at))}` : `el ${formatDay(at)}`
}

/** "Bajó £20 desde el 30 nov", "Subió £15 desde las 09:10", "Igual que el 30 nov"; null with nothing to compare. */
export function trendText(trend: PriceTrend): string | null {
  if (!trend.previous) return null
  const when = whenText(trend.previous.at, trend.current.at)
  if (trend.direction === 'same') return `Igual que ${when.startsWith('las') ? 'a ' : ''}${when}`
  const amount = formatGBP(Math.round(Math.abs(trend.change)))
  return trend.direction === 'down' ? `Bajó ${amount} desde ${when}` : `Subió ${amount} desde ${when}`
}
