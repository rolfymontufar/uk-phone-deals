/**
 * Shops we trust with a £400 to £1,200 phone: the makers (Samsung, Google Store) and UK high-street or major online
 * retailers that sell the stock themselves, with UK warranty and easy returns.
 * Marketplaces (eBay, OnBuy), refurbishers and small sellers are deliberately left out.
 * Harvey Norman is out too: it has no UK stores, so its stock and returns go through Ireland.
 */
const TRUSTED = ['samsung', 'google', 'amazon', 'argos', 'currys', 'john lewis', 'very', 'ao.com', 'boots', 'box.co.uk', 'mobiles.co.uk']

/** Matches the shop's name or its domain ("Amazon.co.uk"), never a word inside another name. */
export function isTrustedRetailer(retailer: string): boolean {
  const name = retailer.trim().toLowerCase()
  return TRUSTED.some((t) => name === t || name.startsWith(`${t} `) || name.startsWith(`${t}.`))
}

/** Amazon listings can come from third-party sellers; the buyer should check who ships it. */
export function isAmazon(retailer: string): boolean {
  return retailer.trim().toLowerCase().startsWith('amazon')
}
