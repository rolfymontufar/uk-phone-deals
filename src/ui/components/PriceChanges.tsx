import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { offerForTrend } from '../../application/trackPrices'
import { CONDITION_LABEL, formatGBP, whenText } from '../../adapters/presenters/format'
import type { Offer } from '../../domain/offer'
import { phoneName } from '../../domain/phone'
import { recentDrop, RECENT_DROP_DAYS, type PriceTrend } from '../../domain/priceTrend'
import { PriceHistoryDialog } from './PriceHistoryDialog'

/** What got cheaper or dearer since the previous check: the answer to "should I buy now?". */
export function PriceChanges({ trends, offers }: { trends: readonly PriceTrend[] | undefined; offers: readonly Offer[] }) {
  const compared = (trends ?? []).filter((t) => t.previous !== null)
  const down = compared.filter((t) => t.direction === 'down').sort((a, b) => a.change - b.change).map(todaysMove)
  const up = compared.filter((t) => t.direction === 'up').sort((a, b) => b.change - a.change).map(todaysMove)
  const stillDown = compared
    .flatMap((t): ChangeRow[] => {
      const drop = recentDrop(t)
      return drop ? [{ trend: t, before: drop.from, change: drop.change, direction: 'down', droppedAt: drop.at }] : []
    })
    .sort((a, b) => a.change - b.change)
  const unchanged = compared.length - down.length - up.length - stillDown.length
  // With recent drops listed above, the rest are "more" that stay the same.
  const more = stillDown.length > 0 ? ' más' : ''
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

      {since && stillDown.length > 0 && (
        <div className="changes-recent">
          <ChangeList
            title="Bajaron estos días y siguen igual"
            hint={`Bajadas de los últimos ${RECENT_DROP_DAYS} días que hoy mantienen el precio.`}
            rows={stillDown}
            offers={offers}
            empty=""
          />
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

/** One line of a list: the price it moved from, by how much, and, for an earlier drop, when. */
interface ChangeRow {
  readonly trend: PriceTrend
  readonly before: number
  readonly change: number
  readonly direction: 'down' | 'up'
  /** Set for a drop on an earlier day that still holds. */
  readonly droppedAt?: string
}

const todaysMove = (t: PriceTrend): ChangeRow => ({ trend: t, before: t.previous!.price, change: t.change, direction: t.direction as 'down' | 'up' })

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
          {rows.map(({ trend: t, before, change, direction, droppedAt }) => {
            const offer = offerForTrend(offers, t)
            const body = (
              <>
                <span className="change-phone">
                  {phoneName(t.phone)}
                  <small>
                    {t.condition === 'new' ? 'Nuevo' : CONDITION_LABEL[t.condition]}
                    {offer && ` en ${offer.retailer}`}
                    {droppedAt ? `, bajó ${whenText(droppedAt, t.current.at)} desde ` : ', antes '}
                    {formatGBP(before)}
                    {direction === 'down' && t.current.price <= t.lowest.price && ', el más bajo que hemos visto'}
                  </small>
                </span>
                <span className="change-price">
                  <strong>{formatGBP(t.current.price)}</strong>
                  <small>
                    {change < 0 ? '−' : '+'}
                    {formatGBP(Math.round(Math.abs(change)))}
                  </small>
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
