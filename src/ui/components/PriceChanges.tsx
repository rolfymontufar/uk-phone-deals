import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { offerForTrend } from '../../application/trackPrices'
import { CONDITION_LABEL, formatDay, formatGBP, whenText } from '../../adapters/presenters/format'
import type { Offer } from '../../domain/offer'
import { phoneName } from '../../domain/phone'
import { atLowest, priceMoves, type PriceTrend } from '../../domain/priceTrend'
import { PriceHistoryDialog } from './PriceHistoryDialog'

/** What got cheaper or dearer since the previous check: the answer to "should I buy now?". */
export function PriceChanges({ trends, offers }: { trends: readonly PriceTrend[] | undefined; offers: readonly Offer[] }) {
  const compared = (trends ?? []).filter((t) => t.previous !== null)
  const down = compared.filter((t) => t.direction === 'down').sort((a, b) => a.change - b.change).map(todaysMove)
  const up = compared.filter((t) => t.direction === 'up').sort((a, b) => b.change - a.change).map(todaysMove)
  const earlier = compared
    .flatMap((t): ChangeRow[] => {
      const moves = priceMoves(t)
      if (!moves) return []
      const times = [moves.downs > 0 && timesText(moves.downs, 'bajó'), moves.ups > 0 && timesText(moves.ups, 'subió')].filter(Boolean).join(' y ')
      const detail = `${times} desde el ${formatDay(moves.first.at)}, entonces ${formatGBP(moves.first.price)}`
      return [{ trend: t, detail, change: moves.change, direction: directionOf(moves.change) }]
    })
    .sort((a, b) => a.change - b.change)
  // Cheaper than at the start in one card; dearer, or back where it started, in the other.
  const earlierDown = earlier.filter((r) => r.direction === 'down')
  const earlierUp = earlier.filter((r) => r.direction !== 'down').sort((a, b) => b.change - a.change)
  const unchanged = compared.length - down.length - up.length - earlier.length
  // With earlier moves listed above, the rest are "more" that stay the same.
  const more = earlier.length > 0 ? ' más' : ''
  const firstDay = earlier.length > 0 ? formatDay(chartStart(earlier)) : ''
  const since = compared.map((t) => t.previous!.at).sort().at(-1)
  const now = compared[0]?.current.at ?? ''
  const sinceText = since ? whenText(since, now) : ''
  const ofSince = sinceText.startsWith('el ') ? `del ${sinceText.slice(3)}` : `de ${sinceText}`

  return (
    <section className="changes" aria-labelledby="changes-title">
      <div className="section-head">
        <h2 id="changes-title">Cambios de precio</h2>
        <p className="section-lede">
          {since
            ? `Mejor precio en tienda de cada móvil frente a tu revisión anterior, ${ofSince}. Solo se comparan tiendas que pudimos comprobar las dos veces.`
            : 'Cada vez que actualizas los precios se guardan en tu ordenador para poder compararlos.'}
        </p>
      </div>

      {!since ? (
        <p className="empty">Aún no hay con qué comparar. La próxima vez que ejecutes npm run scrape verás aquí qué ha bajado y qué ha subido.</p>
      ) : down.length === 0 && up.length === 0 ? (
        <p className="empty">Ningún móvil ha cambiado de precio desde {sinceText}.</p>
      ) : (
        <div className="changes-grid">
          <ChangeList title="Más baratos" rows={down} offers={offers} empty="Ninguno ha bajado." />
          <ChangeList title="Más caros" rows={up} offers={offers} empty="Ninguno ha subido." />
        </div>
      )}

      {since && earlier.length > 0 && (
        <div className="changes-recent">
          <h3 className="changes-recent-title">Cambios desde el {firstDay}</h3>
          <p className="changes-hint">
            Móviles que hoy no se han movido pero han bajado o subido algún día desde que guardamos precios, comparados con su primer precio. Pulsa uno para ver su gráfica.
          </p>
          <div className="changes-grid">
            <ChangeList title="Más baratos que al principio" rows={earlierDown} offers={offers} empty="Ninguno está más barato." />
            <ChangeList title="Más caros o igual que al principio" rows={earlierUp} offers={offers} empty="Ninguno está más caro." />
          </div>
        </div>
      )}

      {since && unchanged > 0 && (
        <p className="changes-note">
          {unchanged === 1 ? `1 móvil${more} sigue igual.` : `${unchanged} móviles${more} siguen igual.`}
        </p>
      )}
    </section>
  )
}

/** One line of a list: what the price did, and by how much. */
interface ChangeRow {
  readonly trend: PriceTrend
  /** After the shop: "antes £449", or the moves since we started. */
  readonly detail: string
  readonly change: number
  readonly direction: 'down' | 'up' | 'same'
}

const todaysMove = (t: PriceTrend): ChangeRow => ({
  trend: t,
  detail: `antes ${formatGBP(t.previous!.price)}`,
  change: t.change,
  direction: t.direction as 'down' | 'up',
})

/** Moves under £1 are noise, as in trendDirection. */
const directionOf = (change: number): ChangeRow['direction'] => (change <= -1 ? 'down' : change >= 1 ? 'up' : 'same')

/** "bajó 1 vez", "subió 3 veces". */
const timesText = (n: number, verb: string) => `${verb} ${n} ${n === 1 ? 'vez' : 'veces'}`

/** The earliest saved day among the rows, for the list title. */
const chartStart = (rows: readonly ChangeRow[]) => rows.map((r) => (r.trend.history?.[0] ?? r.trend.previous!).at).sort()[0]

/** "el más bajo que hemos visto", or how far today's price is above the lowest one. */
function lowestText(t: PriceTrend): string {
  if (atLowest(t)) return 'el más bajo que hemos visto'
  return `mínimo ${formatGBP(t.lowest.price)} el ${formatDay(t.lowest.at)}, hoy ${formatGBP(Math.round(t.current.price - t.lowest.price))} más`
}

/** Rows shown before the list scrolls. */
const VISIBLE_ROWS = 5

function ChangeList({ title, hint, rows, offers, empty }: { title: string; hint?: string; rows: readonly ChangeRow[]; offers: readonly Offer[]; empty: string }) {
  const list = useRef<HTMLUListElement>(null)
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined)
  const [edges, setEdges] = useState({ start: false, end: false })
  const [open, setOpen] = useState<PriceTrend | null>(null)

  const measureEdges = useCallback(() => {
    const el = list.current
    if (!el) return
    const start = el.scrollTop > 1
    const end = el.scrollTop + el.clientHeight < el.scrollHeight - 1
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }))
  }, [])

  // Rows wrap to different heights on small screens, so the cut-off is measured, not fixed in CSS.
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    const fit = () => {
      const cut = el.children[VISIBLE_ROWS] as HTMLElement | undefined
      setMaxHeight(cut ? cut.offsetTop - (el.children[0] as HTMLElement).offsetTop : undefined)
      measureEdges()
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    return () => observer.disconnect()
  }, [rows, measureEdges])

  return (
    <div className="changes-col">
      <h3>
        {title} <span className="changes-count">{rows.length}</span>
      </h3>
      {hint && <p className="changes-hint">{hint}</p>}
      {rows.length === 0 ? (
        <p className="changes-empty">{empty}</p>
      ) : (
        <ul
          ref={list}
          className={maxHeight !== undefined ? 'is-scrollable' : undefined}
          style={{ maxHeight }}
          onScroll={measureEdges}
          data-more-start={edges.start || undefined}
          data-more-end={edges.end || undefined}
          tabIndex={maxHeight !== undefined ? 0 : undefined}
          aria-label={maxHeight !== undefined ? `${title}: ${rows.length} móviles, desplázate para ver todos` : undefined}
        >
          {rows.map(({ trend: t, detail, change, direction }) => {
            const offer = offerForTrend(offers, t)
            const body = (
              <>
                <span className="change-phone">
                  {phoneName(t.phone)}
                  <small>
                    {t.condition === 'new' ? 'Nuevo' : CONDITION_LABEL[t.condition]}
                    {offer && ` en ${offer.retailer}`}
                    {`, ${detail}`}
                  </small>
                  <small>{lowestText(t)}</small>
                </span>
                <span className="change-price">
                  <strong>{formatGBP(t.current.price)}</strong>
                  <small>{direction === 'same' ? 'Igual' : `${change < 0 ? '−' : '+'}${formatGBP(Math.round(Math.abs(change)))}`}</small>
                </span>
                <svg className="change-go" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M3 16h14M4 12l4-4 3 3 5-6" />
                </svg>
              </>
            )
            return (
              <li key={`${t.phone.model}-${t.phone.storageGb}-${t.condition}`} className={`change change-${direction}`}>
                <button type="button" className="change-link" onClick={() => setOpen(t)} aria-haspopup="dialog" title="Ver cómo ha variado el precio">
                  {body}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {open && <PriceHistoryDialog trend={open} offer={offerForTrend(offers, open)} onClose={() => setOpen(null)} />}
    </div>
  )
}
