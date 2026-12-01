/**
 * Composition root for the scraper: `npm run scrape`.
 * Fetches every source, merges with the previous snapshot for any source that fails,
 * and writes public/data/deals.json for the web app.
 */
import { fileURLToPath } from 'node:url'
import { CollectOffers } from '../../application/collectOffers'
import { TrackPrices } from '../../application/trackPrices'
import { AmazonStockChecker } from '../../adapters/scrapers/amazon/AmazonStockChecker'
import { GoogleStoreSource } from '../../adapters/scrapers/google/GoogleStoreSource'
import { PriceSpySource } from '../../adapters/scrapers/pricespy/PriceSpySource'
import { SamsungRenewedSource } from '../../adapters/scrapers/samsung/SamsungRenewedSource'
import { SamsungUkSource } from '../../adapters/scrapers/samsung/SamsungUkSource'
import { NodeHtmlFetcher } from '../http/NodeHtmlFetcher'
import { FileSnapshotStore } from '../storage/FileSnapshotStore'
import { SqlitePriceHistory } from '../storage/SqlitePriceHistory'

const outputPath = fileURLToPath(new URL('../../../public/data/deals.json', import.meta.url))
/** Price history stays on this machine: outside public/ and ignored by git. */
const historyPath = fileURLToPath(new URL('../../../data/prices.db', import.meta.url))

async function main() {
  const fetcher = new NodeHtmlFetcher()
  const now = () => new Date()
  const store = new FileSnapshotStore(outputPath)
  const previous = await store.read().catch(() => null)

  const collect = new CollectOffers(
    [new SamsungUkSource(fetcher, now), new SamsungRenewedSource(fetcher, now), new GoogleStoreSource(fetcher, now), new PriceSpySource(fetcher, now)],
    { now },
    {
      info: (m) => console.log(`✔ ${m}`),
      warn: (m) => console.warn(`⚠ ${m}`),
    },
    // PriceSpy's Amazon stock lags: confirm it on Amazon's own product page.
    [new AmazonStockChecker(fetcher)],
  )

  const collected = await collect.execute(previous)
  const history = new SqlitePriceHistory(historyPath)
  const snapshot = await new TrackPrices(history).execute(collected, previous)
  history.close()
  await store.write(snapshot)
  const moved = (snapshot.priceTrends ?? []).filter((t) => t.direction === 'down' || t.direction === 'up')
  console.log(`Price history: ${moved.length} phones changed price since the previous check (${historyPath})`)
  console.log(`Saved ${snapshot.offers.length} offers to ${outputPath}`)
  if (snapshot.sources.every((s) => !s.ok)) process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
