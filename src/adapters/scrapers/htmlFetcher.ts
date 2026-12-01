/** Downloads a page as text. Implemented in infrastructure (Node fetch with polite delays). */
export interface HtmlFetcher {
  get(url: string): Promise<string>
}
