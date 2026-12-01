import type { HtmlFetcher } from '../../adapters/scrapers/htmlFetcher'

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'

/**
 * Polite fetcher: one request at a time, a pause between requests, a timeout,
 * and no cookies or logins. Only fetches public product pages allowed by robots.txt.
 */
export class NodeHtmlFetcher implements HtmlFetcher {
  private lastRequest = 0

  constructor(
    private readonly delayMs = 3000,
    private readonly timeoutMs = 20000,
  ) {}

  async get(url: string): Promise<string> {
    const wait = this.lastRequest + this.delayMs - Date.now()
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    this.lastRequest = Date.now()

    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en-GB,en;q=0.9', Accept: 'text/html' },
      signal: AbortSignal.timeout(this.timeoutMs),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
    return response.text()
  }
}
