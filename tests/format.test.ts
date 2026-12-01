import { describe, expect, it } from 'vitest'
import { dispatchText, formatDay, formatGBP, trendText, whenText } from '../src/adapters/presenters/format'
import type { PriceTrend } from '../src/domain/priceTrend'

describe('formatGBP', () => {
  it('keeps whole pounds short and always shows both pence digits otherwise', () => {
    expect(formatGBP(520)).toBe('£520')
    expect(formatGBP(545.1)).toBe('£545.10')
    expect(formatGBP(479.89)).toBe('£479.89')
    expect(formatGBP(1199)).toBe('£1,199')
  })

  it('does not show stray pence from floating-point arithmetic', () => {
    expect(formatGBP(0.1 + 0.2 + 99.7)).toBe('£100')
  })
})

describe('dispatchText', () => {
  it('translates Amazon dispatch times and leaves other wording alone', () => {
    expect(dispatchText('Usually dispatched within 1 to 2 months')).toBe('Envío en 1 a 2 meses')
    expect(dispatchText('Usually dispatched within 2 to 3 weeks.')).toBe('Envío en 2 a 3 semanas')
    expect(dispatchText('Only 2 left in stock.')).toBe('Only 2 left in stock.')
  })
})

describe('price trends in words', () => {
  const trend = (change: number, direction: PriceTrend['direction'], previous = true): PriceTrend => ({
    phone: { model: 's26-fe', storageGb: 128 },
    condition: 'new',
    current: { price: 449, at: '2026-12-01T10:00:00.000Z' },
    previous: previous ? { price: 449 - change, at: '2026-11-30T10:00:00.000Z' } : null,
    lowest: { price: 449, at: '2026-12-01T10:00:00.000Z' },
    direction,
    change,
  })

  it('says how much and since when', () => {
    expect(formatDay('2026-11-30T10:00:00.000Z')).toBe('30 nov')
    expect(trendText(trend(-20, 'down'))).toBe('Bajó £20 desde el 30 nov')
    expect(trendText(trend(15.4, 'up'))).toBe('Subió £15 desde el 30 nov')
    expect(trendText(trend(0.5, 'same'))).toBe('Igual que el 30 nov')
    expect(trendText(trend(0, 'new', false))).toBeNull()
  })

  it('uses the time instead of the date when the previous check was the same day', () => {
    expect(whenText('2026-12-01T09:10:00', '2026-12-01T18:00:00')).toBe('las 09:10')
    expect(whenText('2026-11-30T09:10:00', '2026-12-01T18:00:00')).toBe('el 30 nov')
  })
})
