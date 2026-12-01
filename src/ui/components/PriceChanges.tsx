import { CONDITION_LABEL, formatGBP, whenText } from '../../adapters/presenters/format'
import { phoneName } from '../../domain/phone'
import type { PriceTrend } from '../../domain/priceTrend'

/** What got cheaper or dearer since the previous check: the answer to "should I buy now?". */
export function PriceChanges({ trends }: { trends: readonly PriceTrend[] | undefined }) {
  const compared = (trends ?? []).filter((t) => t.previous !== null)
  const down = compared.filter((t) => t.direction === 'down').sort((a, b) => a.change - b.change)
  const up = compared.filter((t) => t.direction === 'up').sort((a, b) => b.change - a.change)
  const unchanged = compared.length - down.length - up.length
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
          <ChangeList title="Más baratos" trends={down} empty="Ninguno ha bajado." />
          <ChangeList title="Más caros" trends={up} empty="Ninguno ha subido." />
        </div>
      )}

      {since && unchanged > 0 && <p className="changes-note">{unchanged === 1 ? '1 móvil sigue igual.' : `${unchanged} móviles siguen igual.`}</p>}
    </section>
  )
}

function ChangeList({ title, trends, empty }: { title: string; trends: readonly PriceTrend[]; empty: string }) {
  return (
    <div className="changes-col">
      <h3>
        {title} <span className="changes-count">{trends.length}</span>
      </h3>
      {trends.length === 0 ? (
        <p className="changes-empty">{empty}</p>
      ) : (
        <ul>
          {trends.map((t) => (
            <li key={`${t.phone.model}-${t.phone.storageGb}-${t.condition}`} className={`change change-${t.direction}`}>
              <span className="change-phone">
                {phoneName(t.phone)}
                <small>
                  {t.condition === 'new' ? 'Nuevo' : CONDITION_LABEL[t.condition]}, antes {formatGBP(t.previous!.price)}
                  {t.direction === 'down' && t.current.price <= t.lowest.price && ', el más bajo que hemos visto'}
                </small>
              </span>
              <span className="change-price">
                <strong>{formatGBP(t.current.price)}</strong>
                <small>
                  {t.change < 0 ? '−' : '+'}
                  {formatGBP(Math.round(Math.abs(t.change)))}
                </small>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
