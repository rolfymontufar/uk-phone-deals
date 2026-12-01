import { useState, type CSSProperties } from 'react'
import type { Recommendation } from '../../application/recommendBestDeal'
import type { OfferView } from '../../application/offerView'
import { CONDITION_LABEL, formatGBP, trendText, VERDICT_LABEL } from '../../adapters/presenters/format'

function shopLinkText(offer: OfferView) {
  return `Comprar en ${offer.retailer}`
}

const pct = (n: number, of: number) => `${of > 0 ? Math.max(0, Math.min(100, (n / of) * 100)) : 0}%`

/**
 * The store price drawn as a bar that steps down with each discount the buyer can use,
 * ending at what the phone really costs. This is the product's whole idea, so it is the hero.
 */
function PriceWaterfall({ offer }: { offer: OfferView }) {
  const scale = offer.price
  let running = offer.price
  const steps = offer.savings.map((s) => {
    const end = running
    running -= s.amount
    return { ...s, start: Math.max(0, running), end }
  })

  return (
    <dl className="waterfall">
      <div className="wf-row wf-base">
        <dt>Precio en tienda</dt>
        <dd>
          <span className="wf-track">
            <span className="wf-bar" style={{ '--from': '0%', '--to': '100%' } as CSSProperties} />
          </span>
          <span className="wf-value">{formatGBP(offer.price)}</span>
        </dd>
      </div>
      {steps.map((s) => (
        <div key={s.label} className="wf-row wf-saving">
          <dt>{s.label}</dt>
          <dd>
            <span className="wf-track">
              <span className="wf-bar" style={{ '--from': pct(s.start, scale), '--to': pct(s.end, scale) } as CSSProperties} />
            </span>
            <span className="wf-value">−{formatGBP(s.amount)}</span>
          </dd>
        </div>
      ))}
      <div className="wf-row wf-total">
        <dt>Te cuesta</dt>
        <dd>
          <span className="wf-track">
            <span className="wf-bar" style={{ '--from': '0%', '--to': pct(offer.effective, scale) } as CSSProperties} />
          </span>
          <span className="wf-value">{formatGBP(offer.effective)}</span>
        </dd>
      </div>
    </dl>
  )
}

/** Samsung-hosted product shot; if it fails to load, the panel simply goes without. */
function PhonePhoto({ url, alt }: { url: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <figure className="deal-photo">
      <img src={url} alt={alt} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    </figure>
  )
}

/** Pounds big, pence small, like a shelf price, so the number that matters reads first. */
function PriceTag({ amount }: { amount: number }) {
  const [pounds, pence] = formatGBP(amount).split('.')
  return (
    <span className="deal-amount" aria-label={formatGBP(amount)}>
      <span aria-hidden="true">{pounds}</span>
      {pence && (
        <span className="deal-pence" aria-hidden="true">
          .{pence.padEnd(2, '0')}
        </span>
      )}
    </span>
  )
}

function altDelta(diff: number) {
  if (Math.abs(diff) < 0.5) return 'mismo precio'
  return diff > 0 ? `${formatGBP(Math.round(diff))} más` : `${formatGBP(Math.round(-diff))} menos`
}

/** The recommendation: phone, shop, real price, why, and two different fallbacks. */
export function DealTicket({ recommendation }: { recommendation: Recommendation }) {
  const { best, alternatives, reasons, image, trend } = recommendation
  const moved = trend ? trendText(trend) : null
  const saved = best.price - best.effective

  return (
    <article className="deal" aria-live="polite">
      <header className={`deal-head${image ? ' has-image' : ''}`}>
        <div>
          <p className="deal-kicker">Te recomendamos</p>
          <h2>{best.phoneName}</h2>
          <p className="deal-meta">
            {CONDITION_LABEL[best.condition]} en <strong>{best.retailer}</strong>
            {best.seller && <>, vendido por {best.seller}</>}
          </p>
        </div>
        {image && <PhonePhoto key={image.url} url={image.url} alt={image.alt} />}
      </header>

      <div className="deal-price">
        <PriceTag amount={best.effective} />
        <span className="deal-price-notes">
          {saved >= 1 && <span className="deal-saved">{formatGBP(Math.round(saved))} menos que en tienda</span>}
          {best.verdict && <span className={`verdict verdict-${best.verdict}`}>{VERDICT_LABEL[best.verdict]}</span>}
          {moved && trend && (
            <span className={`deal-trend trend-${trend.direction}`} title="Mejor precio en tienda de este móvil frente a tu revisión anterior">
              {moved}
            </span>
          )}
        </span>
      </div>

      {best.savings.length > 0 && <PriceWaterfall offer={best} />}

      {(best.upfront !== best.effective || best.lowestRecent !== null) && (
        <p className="deal-footnote">
          {best.upfront !== best.effective && <>Pagas {formatGBP(best.upfront)} al comprar; el resto vuelve después. </>}
          {best.lowestRecent !== null && <>Mínimo nuevo en 90 días: {formatGBP(best.lowestRecent)}.</>}
        </p>
      )}

      <ul className="reasons">
        {reasons.map((r) => (
          <li key={r.text} className={r.tone === 'caution' ? 'is-caution' : undefined}>
            {r.tone === 'caution' && <span className="sr-only">Atención: </span>}
            {r.text}
          </li>
        ))}
      </ul>

      <a className="button button-primary" href={best.url} target="_blank" rel="noreferrer">
        {shopLinkText(best)}
      </a>

      {alternatives.length > 0 && (
        <div className="alternatives">
          <h3>También te puede encajar</h3>
          <ul>
            {alternatives.map((a) => (
              <li key={a.id}>
                <a href={a.url} target="_blank" rel="noreferrer">
                  <span className="alt-name">
                    {a.phoneName}
                    <small>
                      {CONDITION_LABEL[a.condition]} en {a.retailer}
                    </small>
                  </span>
                  <span className="alt-price">
                    <strong>{formatGBP(a.effective)}</strong>
                    <small>{altDelta(a.effective - best.effective)}</small>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  )
}
