import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { DealsSnapshot, PriceObservation } from '../src/application/ports'
import { recommendBestDeal } from '../src/application/recommendBestDeal'
import { offerForTrend, TrackPrices, trendsAt, withSharedHistory } from '../src/application/trackPrices'
import { PHONE_MODELS } from '../src/domain/phone'
import { atLowest, chartPoints, mergeDailyHistory, priceMoves, trendDirection } from '../src/domain/priceTrend'
import { SqlitePriceHistory } from '../src/infrastructure/storage/SqlitePriceHistory'
import { NOBODY, offer, snapshot } from './helpers'

const at = (day: string, time = '10:00') => `2026-${day}T${time}:00.000Z`
const check = (generatedAt: string, offers: ReturnType<typeof offer>[], sources: DealsSnapshot['sources'] = []): DealsSnapshot => ({
  ...snapshot(offers),
  generatedAt,
  sources,
})
const fe = { model: 's26-fe', storageGb: 128 } as const

describe('price trend direction', () => {
  it('ignores moves under £1', () => {
    expect(trendDirection(449, 469)).toBe('down')
    expect(trendDirection(489, 469)).toBe('up')
    expect(trendDirection(469.49, 469)).toBe('same')
    expect(trendDirection(469, null)).toBe('new')
  })
})

describe('trends from the history', () => {
  const seen = (day: string, price: number, time?: string, extra: Partial<PriceObservation> = {}): PriceObservation => ({
    at: at(day, time),
    model: 's26-fe',
    storageGb: 128,
    condition: 'new',
    retailer: 'Argos',
    price,
    inStock: true,
    stockKnown: true,
    ...extra,
  })
  const best = seen

  it('compares with the last check on an earlier day, not one an hour ago', () => {
    const [trend] = trendsAt(at('12-02', '18:00'), [best('11-30', 469), best('12-02', 459, '09:00'), best('12-02', 449, '18:00')])
    expect(trend).toMatchObject({ previous: { price: 469, at: at('11-30') }, direction: 'down', change: -20 })
  })

  it('charts one best price per day: the last check of the day, cheapest reliable shop, oldest first', () => {
    const [trend] = trendsAt(at('12-02', '18:00'), [
      best('11-30', 469),
      best('11-30', 459, '10:00', { retailer: 'Currys' }),
      best('11-30', 399, '10:00', { retailer: 'Amazon.co.uk', stockKnown: false }), // unconfirmed: not charted
      best('12-02', 459, '09:00'),
      best('12-02', 449, '18:00'),
    ])
    expect(trend.history).toEqual([
      { price: 459, at: at('11-30') },
      { price: 449, at: at('12-02', '18:00') },
    ])
  })

  it('falls back to an earlier check the same day when there is no earlier day', () => {
    const [trend] = trendsAt(at('12-01', '18:00'), [best('12-01', 459, '09:00'), best('12-01', 449, '18:00')])
    expect(trend).toMatchObject({ previous: { price: 459 }, direction: 'down' })
  })

  it('keeps the lowest price ever seen, and leaves out phones no longer on sale', () => {
    const trends = trendsAt(at('12-03'), [best('11-30', 429), best('12-01', 469), best('12-03', 489), { ...best('12-01', 999), model: 's26-ultra' as const }])
    expect(trends).toHaveLength(1)
    expect(trends[0]).toMatchObject({ lowest: { price: 429, at: at('11-30') }, direction: 'up', change: 20 })
  })

  it('does not call it a price rise when Amazon could not be checked this time', () => {
    const [trend] = trendsAt(at('12-01'), [
      seen('11-30', 748, undefined, { retailer: 'Amazon.co.uk' }),
      seen('11-30', 885, undefined, { retailer: 'Samsung' }),
      seen('12-01', 678, undefined, { retailer: 'Amazon.co.uk', stockKnown: false }),
      seen('12-01', 885, undefined, { retailer: 'Samsung' }),
    ])
    expect(trend).toMatchObject({ current: { price: 885 }, previous: { price: 885 }, direction: 'same' })
  })

  it('does not call it a price drop when only an unconfirmed Amazon price is lower', () => {
    const [trend] = trendsAt(at('12-01'), [seen('11-30', 399), seen('12-01', 399), seen('12-01', 349, undefined, { retailer: 'Amazon.co.uk', stockKnown: false })])
    expect(trend).toMatchObject({ current: { price: 399 }, direction: 'same' })
  })

  it('shows today\'s price without a comparison when no shop was seen reliably both times', () => {
    const [trend] = trendsAt(at('12-01'), [seen('11-30', 469, undefined, { retailer: 'ao.com', stockKnown: false }), seen('12-01', 459, undefined, { retailer: 'Argos' })])
    expect(trend).toMatchObject({ current: { price: 459 }, previous: null, direction: 'new' })
  })
})

describe('TrackPrices with the SQLite history', () => {
  it('starts from the snapshot on disk, saves each check once and reports the change', async () => {
    const history = new SqlitePriceHistory(':memory:')
    const track = new TrackPrices(history)
    const yesterday = check(at('11-30'), [offer({ id: 'ao', phone: fe, retailer: 'ao.com', price: 469 }), offer({ id: 'argos', phone: fe, retailer: 'Argos', price: 479 })])
    const today = check(at('12-01'), [offer({ id: 'ao', phone: fe, retailer: 'ao.com', price: 449 }), offer({ id: 'argos', phone: fe, retailer: 'Argos', price: 479 })])

    const result = await track.execute(today, yesterday)
    await track.execute(today, yesterday) // same check again: ignored, not doubled

    expect(result.priceTrends).toEqual([
      expect.objectContaining({ phone: fe, condition: 'new', current: { price: 449, at: at('12-01') }, previous: { price: 469, at: at('11-30') }, direction: 'down', change: -20 }),
    ])
    expect((await history.observations()).map((o) => `${o.retailer} ${o.price}`)).toEqual(['ao.com 469', 'Argos 479', 'ao.com 449', 'Argos 479'])
  })

  it('keeps stock status and whether it could be confirmed', async () => {
    const history = new SqlitePriceHistory(':memory:')
    await history.record(at('12-01'), [
      offer({ id: 'gone', phone: fe, price: 399, inStock: false }),
      offer({ id: 'unsure', phone: fe, retailer: 'Amazon.co.uk', price: 409, stockUnverified: true }),
      offer({ id: 'real', phone: fe, price: 449 }),
    ])
    expect((await history.observations()).map((o) => [o.price, o.inStock, o.stockKnown])).toEqual([
      [399, false, true],
      [409, true, false],
      [449, true, true],
    ])
    const [trend] = trendsAt(at('12-01'), await history.observations())
    expect(trend.current.price).toBe(449)
  })

  it('never turns an unconfirmed Amazon price into a price drop', async () => {
    const yesterday = check(at('11-30'), [offer({ id: 'argos', phone: fe, retailer: 'Argos', price: 469 })])
    const today = check(at('12-01'), [
      offer({ id: 'argos', phone: fe, retailer: 'Argos', price: 469 }),
      offer({ id: 'amazon', phone: fe, retailer: 'Amazon.co.uk', price: 399, stockUnverified: true }),
    ])
    const tracked = await new TrackPrices(new SqlitePriceHistory(':memory:')).execute(today, yesterday)
    expect(tracked.priceTrends).toEqual([expect.objectContaining({ current: { price: 469, at: at('12-01') }, direction: 'same' })])
  })

  it('does not record offers carried over from a source that failed this run', async () => {
    const history = new SqlitePriceHistory(':memory:')
    const today = check(
      at('12-01'),
      [offer({ id: 'fresh', phone: fe, source: 'pricespy', price: 459 }), offer({ id: 'stale', phone: fe, source: 'samsung-uk', price: 399 })],
      [
        { id: 'pricespy', name: 'PriceSpy', ok: true, fetchedAt: at('12-01'), offerCount: 1 },
        { id: 'samsung-uk', name: 'Samsung UK', ok: false, fetchedAt: at('11-20'), offerCount: 1, error: 'timeout' },
      ],
    )
    await new TrackPrices(history).execute(today, null)
    expect((await history.observations()).map((o) => o.price)).toEqual([459])
  })

  it('tells the recommendation how its phone moved', async () => {
    const yesterday = check(at('11-30'), [offer({ id: 'ao', phone: fe, retailer: 'ao.com', price: 469 })])
    const today = check(at('12-01'), [offer({ id: 'ao', phone: fe, retailer: 'ao.com', price: 449 })])
    const tracked = await new TrackPrices(new SqlitePriceHistory(':memory:')).execute(today, yesterday)
    const rec = recommendBestDeal(tracked, { ...NOBODY, budget: null, minStorageGb: 128, conditions: ['new'], priority: 'cheapest', brands: [], models: PHONE_MODELS })!
    expect(rec.trend).toMatchObject({ direction: 'down', change: -20 })
  })
})

describe('merging price histories', () => {
  it('adds the checks the local history is missing, once', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'prices-'))
    try {
      const remotePath = join(dir, 'remote.db')
      const remote = new SqlitePriceHistory(remotePath)
      await remote.record(at('12-01'), [offer({ id: 'a', price: 500 })])
      await remote.record(at('12-02'), [offer({ id: 'a', price: 480 }), offer({ id: 'b', price: 600 })])
      remote.close()

      const local = new SqlitePriceHistory(join(dir, 'local.db'))
      await local.record(at('12-01'), [offer({ id: 'a', price: 500 })])
      await local.record(at('11-30'), [offer({ id: 'a', price: 510 })])

      expect(local.mergeFrom(remotePath)).toBe(1)
      expect(local.mergeFrom(remotePath)).toBe(0)
      const seen = await local.observations()
      expect(seen.map((o) => [o.at.slice(5, 10), o.price])).toEqual([
        ['11-30', 510],
        ['12-01', 500],
        ['12-02', 480],
        ['12-02', 600],
      ])
      local.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('offerForTrend', () => {
  const trend = {
    phone: { model: 's25', storageGb: 128 },
    condition: 'new',
    current: { price: 480, at: at('12-02') },
    previous: { price: 520, at: at('12-01') },
    lowest: { price: 480, at: at('12-02') },
    direction: 'down',
    change: -40,
  } as const

  it('links the in-stock offer at the trend price, not a cheaper one out of stock or of another size', () => {
    const offers = [
      offer({ id: 'gone', price: 450, inStock: false }),
      offer({ id: 'big', price: 400, phone: { model: 's25', storageGb: 256 } }),
      offer({ id: 'refurb', price: 380, condition: 'refurbished' }),
      offer({ id: 'pricier', price: 499 }),
      offer({ id: 'match', price: 480 }),
    ]
    expect(offerForTrend(offers, trend)?.id).toBe('match')
  })

  it('falls back to the cheapest in-stock offer, and to nothing when none is on sale', () => {
    expect(offerForTrend([offer({ id: 'a', price: 499 }), offer({ id: 'b', price: 489 })], trend)?.id).toBe('b')
    expect(offerForTrend([offer({ inStock: false })], trend)).toBeNull()
  })
})

describe('chartPoints', () => {
  const base = {
    phone: { model: 'pixel-10a', storageGb: 128 },
    condition: 'new',
    current: { price: 429, at: at('12-02') },
    previous: { price: 399, at: at('12-01') },
    lowest: { price: 399, at: at('12-01') },
    direction: 'up',
    change: 30,
  } as const

  it('draws the previous and current price when the snapshot has no history yet', () => {
    expect(chartPoints(base)).toEqual([base.previous, base.current])
    expect(chartPoints({ ...base, history: [base.current] })).toEqual([base.previous, base.current])
  })

  it('uses the daily history when there is one, and a single point for a phone seen once', () => {
    const history = [{ price: 450, at: at('11-30') }, base.previous, base.current]
    expect(chartPoints({ ...base, history })).toBe(history)
    expect(chartPoints({ ...base, previous: null, direction: 'new', change: 0 })).toEqual([base.current])
  })
})

describe('sharing chart days between the GitHub and the local scraper', () => {
  const p = (day: string, price: number, time?: string) => ({ price, at: at(day, time) })

  it('joins both histories by day, keeping the later check of a shared day', () => {
    const github = [p('11-28', 520, '06:00'), p('11-30', 500, '06:00')]
    const local = [p('11-30', 489, '18:00'), p('12-01', 479)]
    expect(mergeDailyHistory(github, local)).toEqual([p('11-28', 520, '06:00'), p('11-30', 489, '18:00'), p('12-01', 479)])
  })

  it('adds the days only the previous deals.json had, but never replaces this run\'s own today', () => {
    const now = at('12-02', '15:00')
    const [trend] = trendsAt(now, [
      { at: at('12-01'), model: 's25', storageGb: 128, condition: 'new', retailer: 'Argos', price: 520, inStock: true, stockKnown: true },
      { at: now, model: 's25', storageGb: 128, condition: 'new', retailer: 'Argos', price: 510, inStock: true, stockKnown: true },
    ])
    const previous = snapshot([])
    const fromGithub = { ...previous, priceTrends: [{ ...trend, history: [p('11-29', 480, '06:00'), p('12-02', 999, '06:00')] }] }
    const [merged] = withSharedHistory([trend], fromGithub, now)
    expect(merged.history).toEqual([p('11-29', 480, '06:00'), p('12-01', 520), { price: 510, at: now }])
    expect(merged.lowest).toEqual(p('11-29', 480, '06:00'))
    expect(withSharedHistory([trend], null, now)).toEqual([trend])
  })
})

describe('priceMoves', () => {
  const p = (day: string, price: number) => ({ price, at: at(day) })
  const holding = (history: { price: number; at: string }[]) => {
    const current = history.at(-1)!
    const previous = history.at(-2)!
    return {
      phone: { model: 'pixel-10', storageGb: 128 },
      condition: 'new',
      current,
      previous,
      lowest: history.reduce((l, x) => (x.price < l.price ? x : l)),
      direction: trendDirection(current.price, previous.price),
      change: current.price - previous.price,
      history,
    } as const
  }

  it('counts every drop and rise since the first saved day, and compares with the first price', () => {
    const trend = holding([p('11-20', 479), p('11-21', 399), p('12-01', 449), p('12-03', 429), p('12-04', 429)])
    expect(priceMoves(trend)).toEqual({ first: p('11-20', 479), change: -50, downs: 2, ups: 1 })
  })

  it('keeps a drop that came back up', () => {
    const trend = holding([p('12-01', 479), p('12-02', 399), p('12-03', 479), p('12-04', 479)])
    expect(priceMoves(trend)).toMatchObject({ change: 0, downs: 1, ups: 1 })
  })

  it('ignores pennies, and phones that never moved or moved today', () => {
    expect(priceMoves(holding([p('12-01', 399), p('12-02', 399.5), p('12-03', 399)]))).toBeNull()
    expect(priceMoves(holding([p('12-02', 479), p('12-03', 479), p('12-04', 399)]))).toBeNull()
  })

  it('knows when today is the lowest price seen, give or take pennies', () => {
    expect(atLowest(holding([p('12-01', 479), p('12-02', 399), p('12-03', 399.5), p('12-04', 399.5)]))).toBe(true)
    expect(atLowest(holding([p('12-01', 479), p('12-02', 399), p('12-03', 429), p('12-04', 429)]))).toBe(false)
  })
})
