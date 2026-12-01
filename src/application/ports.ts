import type { Condition, Offer, PriceInsight } from '../domain/offer'
import type { PhoneModel } from '../domain/phone'
import type { PriceTrend } from '../domain/priceTrend'

/** What a shop's own product page says about an offer a price-comparison feed reported in stock. */
export type StockCheck =
  | {
      readonly status: 'buyable'
      readonly title: string | null
      readonly price: number | null
      readonly seller: string | null
      readonly availability: string | null
      /** False when the shop says the phone is made for another country (a grey import). */
      readonly ukVersion: boolean
    }
  | { readonly status: 'not-buyable' }
  /** The page could not be read (robot check, timeout); the feed's data is kept as unverified. */
  | { readonly status: 'unknown'; readonly reason: string }

/** Confirms stock on the shop itself, for shops whose feed data goes stale (Amazon). */
export interface StockChecker {
  readonly name: string
  appliesTo(offer: Offer): boolean
  check(offer: Offer): Promise<StockCheck>
}

/** What one scraper returns. */
export interface SourceResult {
  readonly offers: readonly Offer[]
  readonly insights: readonly PriceInsight[]
}

/** A place we collect offers from (a shop or a price-comparison site). */
export interface OfferSource {
  readonly id: string
  readonly name: string
  fetch(): Promise<SourceResult>
}

export interface SourceStatus {
  readonly id: string
  readonly name: string
  readonly ok: boolean
  /** When the data for this source was actually fetched (older if the last run failed). */
  readonly fetchedAt: string | null
  readonly offerCount: number
  readonly error?: string
}

/** The data file shared between the scraper CLI and the web app. */
export interface DealsSnapshot {
  readonly generatedAt: string
  readonly sources: readonly SourceStatus[]
  readonly offers: readonly Offer[]
  readonly insights: readonly PriceInsight[]
  /** How each phone's best price moved since an earlier check (absent in snapshots made before price history existed). */
  readonly priceTrends?: readonly PriceTrend[]
}

/** One offer's price at one check, as the history keeps it. */
export interface PriceObservation {
  readonly at: string
  readonly model: PhoneModel
  readonly storageGb: number
  readonly condition: Condition
  readonly retailer: string
  readonly price: number
  readonly inStock: boolean
  /** False when the shop's page could not confirm the stock (see Offer.stockUnverified). */
  readonly stockKnown: boolean
}

/** Every price we have collected, kept across runs (a local database in the CLI). */
export interface PriceHistory {
  hasChecks(): Promise<boolean>
  /** Saves one check. Saving the same `at` twice is ignored. */
  record(at: string, offers: readonly Offer[]): Promise<void>
  observations(): Promise<readonly PriceObservation[]>
}

/** Loads the latest snapshot (over HTTP in the web app, from disk in the CLI). */
export interface SnapshotReader {
  read(): Promise<DealsSnapshot>
}

export interface Clock {
  now(): Date
}
