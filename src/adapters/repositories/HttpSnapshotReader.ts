import type { DealsSnapshot, SnapshotReader } from '../../application/ports'

/** Loads the snapshot the scraper published as a static file next to the web app. */
export class HttpSnapshotReader implements SnapshotReader {
  constructor(private readonly url: string) {}

  async read(): Promise<DealsSnapshot> {
    const response = await fetch(this.url, { cache: 'no-cache' })
    if (!response.ok) throw new Error(`Could not load deals (${response.status}). Run "npm run scrape" first.`)
    return (await response.json()) as DealsSnapshot
  }
}
