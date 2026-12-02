import { describe, expect, it, vi } from 'vitest'
import { CollectOffers } from '../src/application/collectOffers'
import { compareOffers } from '../src/application/compareOffers'
import type { OfferSource, StockCheck, StockChecker } from '../src/application/ports'
import { PHONE_MODELS } from '../src/domain/phone'
import { brandModels, modelsFor, recommendBestDeal, withBrands, type Preferences } from '../src/application/recommendBestDeal'
import { NOBODY, offer, snapshot } from './helpers'

const clock = { now: () => new Date('2026-11-30T12:00:00.000Z') }
const log = { info: vi.fn(), warn: vi.fn() }
const source = (id: string, fetch: OfferSource['fetch']): OfferSource => ({ id, name: id, fetch })

describe('CollectOffers', () => {
  it('never publishes two offers with the same id', async () => {
    const warn = vi.fn()
    const collect = new CollectOffers(
      [
        source('a', async () => ({
          offers: [offer({ id: 'dup', retailer: 'ao.com', price: 469 }), offer({ id: 'dup', retailer: 'Boots Kitchen Appliances', price: 469 })],
          insights: [],
        })),
      ],
      clock,
      { info: vi.fn(), warn },
    )
    const ids = (await collect.execute(null)).offers.map((o) => o.id)
    expect(ids.sort()).toEqual(['dup', 'dup-2'])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Duplicate offer id dup'))
  })

  it('keeps the cheapest listing per shop, phone and condition and drops junk', async () => {
    const collect = new CollectOffers(
      [
        source('a', async () => ({
          offers: [
            offer({ id: '1', price: 520 }),
            offer({ id: '2', price: 499 }),
            offer({ id: '3', price: 499, condition: 'refurbished', retailer: 'Samsung' }),
            offer({ id: 'junk', price: 3 }),
          ],
          insights: [],
        })),
      ],
      clock,
      log,
    )
    const result = await collect.execute(null)
    expect(result.offers.map((o) => o.id).sort()).toEqual(['2', '3'])
    expect(result.sources[0]).toMatchObject({ ok: true, offerCount: 3, fetchedAt: '2026-11-30T12:00:00.000Z' })
  })

  it('prefers the listing with promotions when the same shop appears twice', async () => {
    const promo = { kind: 'payment' as const, label: 'PayPal', amount: 50 }
    const collect = new CollectOffers(
      [
        source('shop', async () => ({ offers: [offer({ id: 'direct', retailer: 'Samsung', price: 959, promotions: [promo] })], insights: [] })),
        source('agg', async () => ({ offers: [offer({ id: 'agg', retailer: 'Samsung', price: 949 })], insights: [] })),
      ],
      clock,
      log,
    )
    expect((await collect.execute(null)).offers.map((o) => o.id)).toEqual(['direct'])
  })

  it('keeps only official Samsung refurbs and drops third-party ones', async () => {
    const collect = new CollectOffers(
      [
        source('a', async () => ({
          offers: [
            offer({ id: 'bm', condition: 'refurbished', retailer: 'Back Market' }),
            offer({ id: 'renewed', condition: 'refurbished', retailer: 'Samsung', title: 'Galaxy S25 Certified Re-Newed' }),
            offer({ id: 'new', retailer: 'Argos' }),
          ],
          insights: [],
        })),
      ],
      clock,
      log,
    )
    expect((await collect.execute(null)).offers.map((o) => o.id).sort()).toEqual(['new', 'renewed'])
  })

  it('keeps only trusted shops and drops grey imports, even from trusted shops', async () => {
    const collect = new CollectOffers(
      [
        source('a', async () => ({
          offers: [
            offer({ id: 'argos', retailer: 'Argos' }),
            offer({ id: 'onbuy', retailer: 'OnBuy' }),
            offer({ id: 'ebay', retailer: 'eBay' }),
            offer({ id: 'eu', retailer: 'Currys', title: 'Samsung Galaxy S25 128GB Navy EU' }),
            offer({ id: 'china', retailer: 'Amazon.co.uk', title: 'Samsung Galaxy S25 128GB S9310 Navy' }),
          ],
          insights: [],
        })),
      ],
      clock,
      log,
    )
    expect((await collect.execute(null)).offers.map((o) => o.id)).toEqual(['argos'])
  })

  it('applies the shop rules to offers kept from a failing source too', async () => {
    const previous = snapshot([offer({ id: 'old-onbuy', source: 'a', retailer: 'OnBuy' }), offer({ id: 'old-argos', source: 'a', retailer: 'Argos', price: 510 })])
    const failing = new CollectOffers([source('a', async () => Promise.reject(new Error('timeout')))], clock, log)
    expect((await failing.execute(previous)).offers.map((o) => o.id)).toEqual(['old-argos'])
  })

  it('keeps previous data for a failing source', async () => {
    const previous = snapshot([offer({ id: 'old', source: 'b' })])
    const withStatus = { ...previous, sources: [{ id: 'b', name: 'b', ok: true, fetchedAt: '2026-11-29T00:00:00.000Z', offerCount: 1 }] }
    const collect = new CollectOffers(
      [
        source('a', async () => ({ offers: [offer({ id: 'new', source: 'a', retailer: 'Argos' })], insights: [] })),
        source('b', async () => {
          throw new Error('HTTP 503')
        }),
      ],
      clock,
      log,
    )
    const result = await collect.execute(withStatus)
    expect(result.offers.map((o) => o.id).sort()).toEqual(['new', 'old'])
    expect(result.sources[1]).toMatchObject({ ok: false, error: 'HTTP 503', fetchedAt: '2026-11-29T00:00:00.000Z' })
  })
})

describe('CollectOffers stock checks', () => {
  const amazon = (id: string, overrides = {}) => offer({ id, retailer: 'Amazon.co.uk', url: `https://www.amazon.co.uk/dp/${id}`, ...overrides })
  const checker = (answers: Record<string, StockCheck | Error>): StockChecker => ({
    name: 'Amazon',
    appliesTo: (o) => o.retailer.startsWith('Amazon'),
    check: async (o) => {
      const answer = answers[o.id]
      if (answer instanceof Error) throw answer
      return answer
    },
  })
  const buyable = (extra: Partial<Extract<StockCheck, { status: 'buyable' }>> = {}): StockCheck => ({
    status: 'buyable',
    title: 'Samsung Galaxy S25 128GB Navy',
    price: 470,
    seller: 'Amazon',
    availability: 'In stock',
    ukVersion: true,
    ...extra,
  })
  const run = (offers: ReturnType<typeof offer>[], answers: Record<string, StockCheck | Error>) =>
    new CollectOffers([source('a', async () => ({ offers, insights: [] }))], clock, log, [checker(answers)]).execute(null)

  it('marks sold-out pages out of stock and lets another colour in stock take its place', async () => {
    const result = await run([amazon('GRAPHITE', { price: 469 }), amazon('NAVY', { price: 479 })], {
      GRAPHITE: { status: 'not-buyable' },
      NAVY: buyable({ price: 479 }),
    })
    const inStock = result.offers.filter((o) => o.inStock)
    expect(inStock.map((o) => o.id)).toEqual(['NAVY'])
    expect(result.offers.find((o) => o.id === 'GRAPHITE')).toMatchObject({ inStock: false })
  })

  it('takes price, seller and delivery wording from the shop and stamps the check', async () => {
    const [checked] = (await run([amazon('A')], { A: buyable({ price: 520, seller: 'Click & Get UK', availability: 'Usually dispatched within 1 to 2 months' }) })).offers
    expect(checked).toMatchObject({ price: 520, seller: 'Click & Get UK', availabilityNote: 'Usually dispatched within 1 to 2 months', checkedAt: '2026-11-30T12:00:00.000Z' })
  })

  it('drops links that lead to another phone or to an imported version', async () => {
    const result = await run([amazon('ULTRA', { phone: { model: 's26-ultra', storageGb: 256 }, title: 'Samsung Galaxy S26 Ultra 256GB' }), amazon('EU')], {
      ULTRA: buyable({ title: 'Samsung Galaxy S26 AI Phone, 256 GB Storage, Black (UK Version)' }),
      EU: buyable({ ukVersion: false }),
    })
    expect(result.offers).toEqual([])
  })

  it('keeps an offer it could not check, without a check stamp', async () => {
    const [kept] = (await run([amazon('A')], { A: new Error('Amazon asked for a robot check') })).offers
    expect(kept).toMatchObject({ id: 'A', inStock: true, stockUnverified: true })
    expect(kept.checkedAt).toBeUndefined()
  })
})

describe('compareOffers', () => {
  const data = snapshot([
    offer({ id: 'samsung', retailer: 'Samsung', price: 600, promotions: [{ kind: 'trade-in', label: 'Trade-in Samsung', min: 10, max: 300 }] }),
    offer({ id: 'amazon', price: 480 }),
    offer({ id: 'refurb', price: 380, condition: 'refurbished', retailer: 'Back Market' }),
    offer({ id: 'oos', price: 300, inStock: false }),
    offer({ id: 's26', price: 700, phone: { model: 's26', storageGb: 256 } }),
  ])
  const all = { models: [], storageGb: null, conditions: [], inStockOnly: true } as const

  it('sorts by effective price and filters', () => {
    expect(compareOffers(data, all, NOBODY).map((o) => o.id)).toEqual(['refurb', 'amazon', 'samsung', 's26'])
    expect(compareOffers(data, { ...all, conditions: ['new'], models: ['s25'] }, NOBODY).map((o) => o.id)).toEqual(['amazon', 'samsung'])
  })

  it('leaves out sizes under the buyer\'s minimum storage', () => {
    expect(compareOffers(data, { ...all, minStorageGb: 256 }, NOBODY).map((o) => o.id)).toEqual(['s26'])
  })

  it('sorts by most expensive and by biggest saving', () => {
    expect(compareOffers(data, all, NOBODY, 'priciest').map((o) => o.id)).toEqual(['s26', 'samsung', 'amazon', 'refurb'])
    const ids = compareOffers(data, { ...all, conditions: ['new'] }, { ...NOBODY, tradeInValue: 250 }, 'saving').map((o) => o.id)
    expect(ids[0]).toBe('samsung')
  })

  it('re-ranks when the buyer has a phone to trade in', () => {
    const ids = compareOffers(data, { ...all, conditions: ['new'] }, { ...NOBODY, tradeInValue: 250 }).map((o) => o.id)
    expect(ids[0]).toBe('samsung')
  })
})

describe('recommendBestDeal', () => {
  const data = snapshot(
    [
      offer({ id: 'refurb', price: 315, condition: 'refurbished', retailer: 'Samsung' }),
      offer({ id: 'new', price: 320, retailer: 'Argos' }),
      offer({ id: 'ultra', price: 900, phone: { model: 's26-ultra', storageGb: 256 }, retailer: 'Currys' }),
      offer({ id: 's26', price: 650, phone: { model: 's26', storageGb: 256 }, retailer: 'Amazon.co.uk' }),
    ],
    [{ phone: { model: 's25', storageGb: 128 }, lowestRecent: 315, days: 90, source: 'test' }],
  )
  const prefs: Preferences = {
    ...NOBODY,
    budget: null,
    minStorageGb: 128,
    conditions: ['new', 'refurbished'],
    priority: 'cheapest',
    brands: [],
    models: PHONE_MODELS,
  }

  it('picks the best risk-adjusted deal and explains why', () => {
    const rec = recommendBestDeal(data, prefs)!
    expect(rec.best.id).toBe('new') // £320 new beats a £315 official refurb (+3% risk)
    expect(rec.alternatives.map((a) => a.id)).toEqual(['refurb', 's26'])
    expect(rec.reasons).toContainEqual({ text: 'El precio está en su mínimo de los últimos 3 meses.', tone: 'good' })
  })

  it('marks reasons that need checking as cautions', () => {
    const risky = snapshot([offer({ id: 'amazon', price: 300, retailer: 'Amazon.co.uk' })], [{ phone: { model: 's25', storageGb: 128 }, lowestRecent: 250, days: 90, source: 'test' }])
    const rec = recommendBestDeal(risky, { ...prefs, tradeInValue: 100 })!
    expect(rec.reasons.filter((r) => r.tone === 'caution').map((r) => r.text)).toEqual([
      'El precio está por encima de su mínimo reciente; podría bajar.',
      'No pudimos comprobar el stock en Amazon: revisa que se pueda comprar antes de decidir.',
      'Esta tienda no tiene trade-in: vende tu móvil actual por tu cuenta (CeX, Back Market, eBay).',
    ])
  })

  it('explains who sells it on Amazon and whether stock was confirmed', () => {
    const at = '2026-11-30T12:00:00.000Z'
    const sellerText = (o: Parameters<typeof offer>[0]) => recommendBestDeal(snapshot([offer({ retailer: 'Amazon.co.uk', ...o })]), prefs)!.reasons.map((r) => r.text)
    expect(sellerText({ checkedAt: at, seller: 'Amazon' })).toContain('Lo vende y envía Amazon. Stock comprobado en Amazon.')
    expect(sellerText({ checkedAt: at, seller: 'Click & Get UK' })).toContain(
      'Lo vende Click & Get UK dentro de Amazon, con la garantía A-to-z de Amazon. Stock comprobado en Amazon.',
    )
    expect(sellerText({})).toContain('No pudimos comprobar el stock en Amazon: revisa que se pueda comprar antes de decidir.')
  })

  it('only recommends stock it could not confirm when nothing confirmed is left', () => {
    const unsure = offer({ id: 'unsure', price: 440, retailer: 'Amazon.co.uk', stockUnverified: true })
    expect(recommendBestDeal(snapshot([unsure, offer({ id: 'sure', price: 470, retailer: 'Argos' })]), prefs)!.best.id).toBe('sure')
    const alone = recommendBestDeal(snapshot([unsure]), prefs)!
    expect(alone.best.id).toBe('unsure')
    expect(alone.reasons).toContainEqual({ text: 'No pudimos comprobar el stock en Amazon: revisa que se pueda comprar antes de decidir.', tone: 'caution' })
  })

  it('prefers a phone that ships now over a slightly cheaper one that ships in months', () => {
    const rec = recommendBestDeal(
      snapshot([
        offer({ id: 'later', price: 450, retailer: 'Amazon.co.uk', checkedAt: '2026-11-30', availabilityNote: 'Usually dispatched within 1 to 2 months' }),
        offer({ id: 'now', price: 470, retailer: 'Argos' }),
      ]),
      prefs,
    )!
    expect(rec.best.id).toBe('now')
    expect(rec.alternatives.map((a) => a.id)).toEqual(['later'])
  })

  it('limits the recommendation to the chosen brand', () => {
    const both = snapshot([offer({ id: 'galaxy', price: 400 }), offer({ id: 'pixel', price: 450, phone: { model: 'pixel-10a', storageGb: 128 }, title: 'Pixel 10a' })])
    expect(recommendBestDeal(both, prefs)!.best.id).toBe('galaxy')
    expect(recommendBestDeal(both, { ...prefs, brands: ['google'] })!.best.id).toBe('pixel')
  })

  it('compares brands on camera tiers', () => {
    const cams = snapshot([
      offer({ id: 's26', price: 600, phone: { model: 's26', storageGb: 256 } }),
      offer({ id: 'pro', price: 800, phone: { model: 'pixel-11-pro', storageGb: 256 }, title: 'Pixel 11 Pro' }),
    ])
    expect(recommendBestDeal(cams, { ...prefs, priority: 'best-camera' })!.best.id).toBe('pro')
  })

  it('finds nothing when the picked models do not belong to the chosen brand', () => {
    expect(modelsFor({ brands: ['google'], models: ['s25'] })).toEqual([])
    expect(recommendBestDeal(data, { ...prefs, brands: ['google'], models: ['s25'] })).toBeNull()
  })

  it('drops picked models of brands no longer chosen when the brand changes', () => {
    expect(withBrands({ brands: [], models: ['s25', 'pixel-10'] }, ['google'])).toEqual({ brands: ['google'], models: ['pixel-10'] })
  })

  it('ticks every model of a brand that comes back into view, keeping the picks already made', () => {
    const back = withBrands({ brands: ['google'], models: ['pixel-10'] }, [])
    expect(back.models).toEqual([...brandModels(['samsung']), 'pixel-10'])
  })

  it('never leaves nothing ticked after a brand switch', () => {
    expect(withBrands({ brands: [], models: ['a57'] }, ['google']).models).toEqual(brandModels(['google']))
  })

  it('matches nothing when no model is ticked', () => {
    expect(modelsFor({ brands: [], models: [] })).toEqual([])
    expect(recommendBestDeal(data, { ...prefs, models: [] })).toBeNull()
  })

  it('reassures when a high-street shop sells it directly', () => {
    const rec = recommendBestDeal(snapshot([offer({ retailer: 'Argos' })]), prefs)!
    expect(rec.reasons).toContainEqual({ text: 'Argos lo vende directamente, con garantía en el Reino Unido y devolución sencilla.', tone: 'good' })
  })

  it('lists alternatives cheapest first even when the ranking picked them in another order', () => {
    const shops = snapshot([
      offer({ id: 'best', price: 400, retailer: 'Argos' }),
      // ranked second (sealed new) but dearer than the official refurb ranked third (+3% premium)
      offer({ id: 'currys', price: 405, retailer: 'Currys' }),
      offer({ id: 'refurb', price: 395, retailer: 'Samsung', condition: 'refurbished' }),
    ])
    const rec = recommendBestDeal(shops, prefs)!
    expect(rec.alternatives.map((a) => a.id)).toEqual(['refurb', 'currys'])
  })

  it('shows a photo of the recommended phone, borrowing one from another offer of the same model', () => {
    const photo = { url: 'https://images.samsung.com/s25.jpg', alt: 'Galaxy S25' }
    const withPhoto = snapshot([offer({ id: 'cheap', price: 400 }), offer({ id: 'samsung', price: 700, retailer: 'Samsung', image: photo })])
    expect(recommendBestDeal(withPhoto, prefs)!.image).toEqual(photo)
    expect(recommendBestDeal(snapshot([offer()]), prefs)!.image).toBeNull()
  })

  it('honours priority and budget', () => {
    expect(recommendBestDeal(data, { ...prefs, priority: 'best-camera' })!.best.id).toBe('ultra')
    expect(recommendBestDeal(data, { ...prefs, priority: 'best-camera', budget: 700 })!.best.id).toBe('s26')
    expect(recommendBestDeal(data, { ...prefs, priority: 'latest', budget: 700 })!.best.id).toBe('s26')
    expect(recommendBestDeal(data, { ...prefs, budget: 100 })).toBeNull()
  })
})
