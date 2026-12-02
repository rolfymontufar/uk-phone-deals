import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { CONDITION_LABEL, formatGBP } from '../../adapters/presenters/format'
import type { Offer } from '../../domain/offer'
import { phoneName } from '../../domain/phone'
import { chartPoints, type PricePoint, type PriceTrend } from '../../domain/priceTrend'

const longDay = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'long' })
const shortDay = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' })

interface Props {
  trend: PriceTrend
  offer: Offer | null
  onClose: () => void
}

/** A modal with how one phone's best store price moved day by day, and the way to its shop. */
export function PriceHistoryDialog({ trend, offer, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current
    if (el && !el.open) el.showModal()
  }, [])

  const points = chartPoints(trend)
  const condition = trend.condition === 'new' ? 'Nuevo' : CONDITION_LABEL[trend.condition]
  const first = points[0]
  const sinceFirst = trend.current.price - first.price

  return (
    <dialog
      ref={dialog}
      className="history-dialog"
      aria-labelledby="history-title"
      onClose={onClose}
      // A click on the backdrop lands on the dialog itself, outside its padded content.
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
    >
      <div className="history-body">
        <header className="history-head">
          <div>
            <h2 id="history-title">{phoneName(trend.phone)}</h2>
            <p>{condition}. Mejor precio en tienda de cada día.</p>
          </div>
          <button type="button" className="history-close" onClick={() => dialog.current?.close()} aria-label="Cerrar">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5 5l10 10M15 5 5 15" />
            </svg>
          </button>
        </header>

        <dl className="history-stats">
          <div>
            <dt>Ahora</dt>
            <dd>{formatGBP(trend.current.price)}</dd>
          </div>
          <div>
            <dt>Más bajo visto</dt>
            <dd>
              {formatGBP(trend.lowest.price)} <small>{shortDay.format(new Date(trend.lowest.at))}</small>
            </dd>
          </div>
          {points.length > 1 && (
            <div>
              <dt>Desde el {shortDay.format(new Date(first.at))}</dt>
              <dd className={sinceFirst < -0.5 ? 'is-down' : sinceFirst > 0.5 ? 'is-up' : undefined}>
                {Math.abs(sinceFirst) < 0.5 ? 'Igual' : `${sinceFirst < 0 ? '−' : '+'}${formatGBP(Math.round(Math.abs(sinceFirst)))}`}
              </dd>
            </div>
          )}
        </dl>

        {points.length > 1 ? (
          <PriceChart points={points} label={`Mejor precio del ${phoneName(trend.phone)} por día`} />
        ) : (
          <p className="history-empty">Solo hay un día guardado. La gráfica aparece en cuanto haya precios de otro día.</p>
        )}

        <details className="history-table">
          <summary>Ver los precios en tabla</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col" className="num">
                  Mejor precio
                </th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((p) => (
                <tr key={p.at}>
                  <td>{longDay.format(new Date(p.at))}</td>
                  <td className="num">{formatGBP(p.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>

        {offer && (
          <a className="button button-primary history-go" href={offer.url} target="_blank" rel="noreferrer">
            Ver la oferta en {offer.retailer}
          </a>
        )}
      </div>
    </dialog>
  )
}

const HEIGHT = 220
const PAD = { top: 28, right: 20, bottom: 30, left: 52 }

/** Round steps for the price axis: £10, £20, £25, £50, £100... */
function niceStep(range: number, ticks: number): number {
  const raw = range / ticks
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  return ([1, 2, 2.5, 5, 10].find((m) => m * magnitude >= raw) ?? 10) * magnitude
}

function PriceChart({ points, label }: { points: readonly PricePoint[]; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setWidth(el.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const prices = points.map((p) => p.price)
  const lo = Math.min(...prices)
  const hi = Math.max(...prices)
  // A flat price still gets some air above and below the line.
  const spread = Math.max(hi - lo, hi * 0.05, 20)
  const step = niceStep(spread, 4)
  const yMin = Math.max(0, Math.floor((lo - spread * 0.15) / step) * step)
  const yMax = Math.ceil((hi + spread * 0.15) / step) * step
  const yTicks: number[] = []
  for (let v = yMin; v <= yMax + 0.001; v += step) yTicks.push(v)

  const times = points.map((p) => new Date(p.at).getTime())
  const t0 = times[0]
  const t1 = times.at(-1)!
  const plotW = Math.max(0, width - PAD.left - PAD.right)
  const plotH = HEIGHT - PAD.top - PAD.bottom
  const x = (t: number) => PAD.left + (t1 > t0 ? ((t - t0) / (t1 - t0)) * plotW : plotW / 2)
  const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * plotH

  const xy = points.map((p, i) => [x(times[i]), y(p.price)] as const)
  const line = xy.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('')
  const area = `${line}L${xy.at(-1)![0].toFixed(1)},${PAD.top + plotH}L${xy[0][0].toFixed(1)},${PAD.top + plotH}Z`

  // Day labels: as many as fit without touching, always including the first and last day.
  const maxLabels = Math.max(2, Math.floor(plotW / 72))
  const every = Math.ceil(points.length / maxLabels)
  const xLabels = points.map((_, i) => i).filter((i) => i === points.length - 1 || (i % every === 0 && points.length - 1 - i >= every * 0.6))

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left + PAD.left
    let nearest = 0
    xy.forEach(([cx], i) => {
      if (Math.abs(cx - px) < Math.abs(xy[nearest][0] - px)) nearest = i
    })
    setActive(nearest)
  }

  const last = xy.length - 1
  const shown = active ?? null
  const tipLeft = shown !== null ? Math.min(Math.max(xy[shown][0], 70), width - 70) : 0
  // Near the top the tooltip would cover the figures above the chart, so it drops below the point.
  const tipBelow = shown !== null && xy[shown][1] < PAD.top + plotH / 2

  return (
    <div className="history-chart" ref={box}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} role="img" aria-label={label}>
          {yTicks.map((v) => (
            <g key={v}>
              <line className="chart-grid" x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
              <text className="chart-tick" x={PAD.left - 8} y={y(v)} textAnchor="end" dominantBaseline="middle">
                £{v.toLocaleString('en-GB')}
              </text>
            </g>
          ))}
          {xLabels.map((i) => (
            <text key={points[i].at} className="chart-tick" x={xy[i][0]} y={HEIGHT - 8} textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'}>
              {shortDay.format(new Date(points[i].at))}
            </text>
          ))}

          <path className="chart-area" d={area} />
          <path className="chart-line" d={line} />

          {shown !== null && <line className="chart-crosshair" x1={xy[shown][0]} x2={xy[shown][0]} y1={PAD.top} y2={PAD.top + plotH} />}
          {xy.map(([cx, cy], i) => (
            <circle key={points[i].at} className={`chart-dot${i === shown ? ' is-active' : ''}`} cx={cx} cy={cy} r={i === shown ? 5.5 : 4} />
          ))}

          {/* The one direct label: today's price at the end of the line. */}
          {shown === null && (
            <text className="chart-end-label" x={xy[last][0]} y={xy[last][1] - 12} textAnchor="end">
              {formatGBP(points[last].price)}
            </text>
          )}

          <rect
            className="chart-hit"
            x={PAD.left - 12}
            y={0}
            width={plotW + 24}
            height={HEIGHT}
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={() => setActive(null)}
          />
        </svg>
      )}
      {shown !== null && (
        <div className={`chart-tip${tipBelow ? ' is-below' : ''}`} style={{ left: tipLeft, top: xy[shown][1] }} aria-hidden="true">
          <span>{longDay.format(new Date(points[shown].at))}</span>
          <strong>{formatGBP(points[shown].price)}</strong>
          {shown > 0 && Math.abs(points[shown].price - points[shown - 1].price) >= 1 && (
            <small>
              {points[shown].price < points[shown - 1].price ? '−' : '+'}
              {formatGBP(Math.round(Math.abs(points[shown].price - points[shown - 1].price)))} sobre el día anterior
            </small>
          )}
        </div>
      )}
    </div>
  )
}
