import { describe, expect, it } from 'vitest'
import { effectivePrice } from '../src/domain/effectivePrice'
import { parseModel, parseStorageGb, phoneName } from '../src/domain/phone'
import { isAcceptedCondition, isContractListing, isImportedListing, titleMatchesPhone, withoutOutliers } from '../src/domain/listing'
import { isTrustedRetailer } from '../src/domain/retailers'
import { dealScore, priceVerdict } from '../src/domain/scoring'
import { NOBODY, offer } from './helpers'

describe('phone parsing', () => {
  it.each([
    ['Samsung Galaxy S26+ 5G 12GB RAM 256GB', 's26-plus'],
    ['Galaxy S26 Ultra', 's26-ultra'],
    ['Samsung Galaxy S25 FE 5G 8GB RAM 128GB', 's25-fe'],
    ['Samsung A576B/DS Galaxy A57 5G, Dual, 8/128 GB, Awesome Lilac', 'a57'],
    ['Samsung Galaxy A56 5G 128GB', null],
    ['Galaxy A37 5G 128GB | 6GB', null],
    ['Galaxy S25', 's25'],
    ['Galaxy S25 Edge', null],
    ['Galaxy A57', 'a57'],
    ['Google Pixel 11 Pro XL 5G 12GB RAM 256GB', 'pixel-11-pro-xl'],
    ['Pixel\u00a011\u00a0Pro 512\u00a0GB (unlocked)', 'pixel-11-pro'],
    ['Google Pixel 11 5G 12GB RAM 256GB', 'pixel-11'],
    ['Pixel 10 Pro 128 GB (unlocked)', 'pixel-10-pro'],
    ['Google Pixel 10a 5G 8GB RAM 128GB', 'pixel-10a'],
    ['Pixel 10 and case bundle', 'pixel-10'],
    ['Google Pixel 11 Pro Fold 5G 16GB RAM 256GB', null],
    ['Pixel 9 Pro', null],
  ])('%s -> %s', (text, model) => {
    expect(parseModel(text)).toBe(model)
  })

  it('reads storage and ignores RAM', () => {
    expect(parseStorageGb('Samsung Galaxy S25 5G 12GB RAM 128GB')).toBe(128)
    expect(parseStorageGb('256GB | 12GB')).toBe(256)
    expect(parseStorageGb('1TB | 16GB')).toBe(1024)
    expect(parseStorageGb('Galaxy S25')).toBeNull()
  })

  it('names phones', () => {
    expect(phoneName({ model: 's26-ultra', storageGb: 1024 })).toBe('Galaxy S26 Ultra 1TB')
    expect(phoneName({ model: 'pixel-10a', storageGb: 128 })).toBe('Pixel 10a 128GB')
  })
})

describe('effectivePrice', () => {
  const samsung = offer({
    price: 959,
    promotions: [
      { kind: 'payment', label: 'PayPal', amount: 50, minSpend: 500 },
      { kind: 'trade-in', label: 'Trade-in Samsung', min: 10, max: 548 },
      { kind: 'cashback', label: 'Cashback', amount: 100 },
    ],
  })

  it('ignores promotions the buyer does not use', () => {
    expect(effectivePrice(samsung, NOBODY)).toMatchObject({ upfront: 959, effective: 959, savings: [] })
  })

  it('stacks payment, trade-in and cashback', () => {
    const result = effectivePrice(samsung, { tradeInValue: 200, countCashback: true, usePaymentOffers: true })
    expect(result.upfront).toBe(709)
    expect(result.effective).toBe(609)
    expect(result.savings.map((s) => s.amount)).toEqual([50, 200, 100])
  })

  it('caps trade-in at the shop maximum and skips phones below the minimum', () => {
    expect(effectivePrice(samsung, { ...NOBODY, tradeInValue: 900 }).upfront).toBe(959 - 548)
    expect(effectivePrice(samsung, { ...NOBODY, tradeInValue: 5 }).upfront).toBe(959)
  })

  it('respects the payment minimum spend', () => {
    const cheap = offer({ price: 400, promotions: [{ kind: 'payment', label: 'PayPal', amount: 50, minSpend: 500 }] })
    expect(effectivePrice(cheap, { ...NOBODY, usePaymentOffers: true }).upfront).toBe(400)
  })
})

describe('scoring', () => {
  it('adds a small premium for an official refurb over sealed new', () => {
    expect(dealScore({ effective: 400, condition: 'new' })).toBe(400)
    expect(dealScore({ effective: 400, condition: 'refurbished' })).toBe(412)
  })

  it('judges price against the recent low', () => {
    expect(priceVerdict(415, 414.99)).toBe('great')
    expect(priceVerdict(450, 414.99)).toBe('fair')
    expect(priceVerdict(480, 414.99)).toBe('high')
  })
})

describe('listing rules', () => {
  const ultra = { model: 's26-ultra', storageGb: 256 } as const
  it.each([
    ['Samsung Galaxy S26 Ultra 5G Dual SIM + eSIM 256GB (12GB RAM) S948B/DS White', true],
    ['SAMSUNG Galaxy S26 Ultra 5G - 256GB, Cobalt Violet - Pristine', true],
    ['Samsung Galaxy S26 256GB White, Unlocked C', false],
    ['Galaxy S26 Ultra 512GB - Black - Unlocked', false],
    ['Samsung Galaxy S23 Ultra 256GB', false],
    ['Samsung Galaxy Ultra - Unlocked', true],
  ])('%s matches S26 Ultra 256GB: %s', (title, expected) => {
    expect(titleMatchesPhone(title, ultra)).toBe(expected)
  })

  it.each([
    ['Samsung Galaxy A57 5G 8GB RAM 256GB - Awesome Navy', true],
    ['Samsung Galaxy A56 5G 256GB', false], // last year's model filed under the A57
    ['Samsung Galaxy S25 256GB', false],
    ['Samsung Galaxy A57 5G 128GB', false],
  ])('matches Galaxy A57 256GB titles: %s', (title, expected) => {
    expect(titleMatchesPhone(title, { model: 'a57', storageGb: 256 })).toBe(expected)
  })

  it('spots contract listings', () => {
    expect(isContractListing('Samsung Galaxy S26 Dual SIM (256GB Black) at £369 on Pay Monthly Unlimited (24 months)', 'ID Mobile')).toBe(true)
    expect(isContractListing('Samsung Galaxy S26 256GB', 'ID Mobile')).toBe(true)
    expect(isContractListing('Samsung Galaxy S26 256GB', 'Three Mobile')).toBe(true)
    expect(isContractListing('Samsung Galaxy S26 256GB Black Unlocked', 'Argos')).toBe(false)
  })
})

describe('withoutOutliers', () => {
  it('drops prices under half the median', () => {
    expect(withoutOutliers([8.85, 486, 509, 529, 580], (n) => n)).toEqual([486, 509, 529, 580])
    expect(withoutOutliers([8.85, 500], (n) => n)).toEqual([8.85, 500])
  })
})

describe('only genuinely new or official refurbished', () => {
  it.each([
    ['new', 'Amazon.co.uk', 'Samsung Galaxy S26 256GB Black', true],
    ['new', 'Mobile Direct', 'Samsung Galaxy S25 FE - Unlocked', false], // refurb-only shop tagged "New"
    ['new', 'Gadcet', 'Samsung Galaxy S26 5G 256GB Black – Unlocked AI Smartphone - New - Opened Box', false],
    ['new', 'eBay', 'Samsung Galaxy S25 FE 128GB Smartphone - Navy Blue - BH 99%  (B)', false],
    ['new', 'eBay', 'Samsung Galaxy S26 Ultra 512GB Sky Blue Unlocked Brand New Sealed Warranty', true],
    ['refurbished', 'Samsung', 'Galaxy S26 256GB Certified Re-Newed', true],
    ['refurbished', 'Back Market', 'Galaxy S25 128GB - Black - Unlocked', false],
  ] as const)('%s from %s "%s" -> %s', (condition, retailer, title, expected) => {
    expect(isAcceptedCondition(condition, retailer, title)).toBe(expected)
  })

  it('treats networks and monthly wording as contracts', () => {
    expect(isContractListing('Samsung Galaxy S26 256GB', 'EE')).toBe(true)
    expect(isContractListing('Galaxy S26 £30 a month, 24 months', 'Some Shop')).toBe(true)
    expect(isContractListing('SIM Free Samsung Galaxy S26 5G 256GB', 'Argos')).toBe(false)
    expect(isContractListing('Samsung Galaxy S26 256GB 1 Year Warranty', 'eBay')).toBe(false)
    expect(isContractListing('Samsung Galaxy S26 256GB 24 Months Warranty', 'Box.co.uk')).toBe(false)
  })
})

describe('trusted shops', () => {
  it.each(['Samsung', 'Google Store', 'Amazon.co.uk', 'Argos', 'Currys', 'John Lewis', 'Very', 'ao.com', 'Boots Kitchen Appliances', 'Box.co.uk', 'mobiles.co.uk'])(
    'trusts %s',
    (shop) => expect(isTrustedRetailer(shop)).toBe(true),
  )

  it.each(['OnBuy', 'eBay', 'A1 Tech Deals', 'BoxedTech', 'Harvey Norman', 'Debenhams', 'Joybuy', 'Mozillion', 'Everything Mobile'])(
    'leaves out %s',
    (shop) => expect(isTrustedRetailer(shop)).toBe(false),
  )
})

describe('grey imports', () => {
  it.each([
    'Samsung SM-S731 S25 FE 8 + 128GB 6.7 "5G Jet Black EU',
    'Samsung Galaxy S25 5G Dual SIM 256GB (12GB RAM) S9310 Navy',
    'Samsung Galaxy S26 5G Dual + eSIM 256GB (12GB RAM) S9420 Sky Blue',
    'SAMSUNG GALAXY S25 12+128GB DS 5G BLUE NAVY OEM',
    'Galaxy S26 Ultra 256GB Global Version',
    'Galaxy S25 128GB HK version',
  ])('rejects %s', (title) => expect(isImportedListing(title)).toBe(true))

  it.each([
    'Samsung Galaxy S25 Ultra S938B 256GB (12GB RAM) Gray',
    'Samsung Galaxy S26 FE 5G Dual SIM 128GB (8GB RAM) SM-S741B/DS - Pistachio',
    'Samsung Galaxy S25 128GB NAVY',
    'SIM Free Samsung Galaxy S25 FE 128GB AI Mobile Phone - Navy',
  ])('keeps %s', (title) => expect(isImportedListing(title)).toBe(false))
})
