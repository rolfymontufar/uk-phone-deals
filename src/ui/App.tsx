import { useMemo, useState } from 'react'
import { brandModels, modelsFor, recommendBestDeal, type Preferences } from '../application/recommendBestDeal'
import { PHONE_MODELS } from '../domain/phone'
import type { DealsSnapshot, SnapshotReader } from '../application/ports'
import { ageInDays, formatDate, formatGBP } from '../adapters/presenters/format'
import { DealTicket } from './components/DealTicket'
import { OfferTable } from './components/OfferTable'
import { PriceChanges } from './components/PriceChanges'
import { PreferencesForm } from './components/PreferencesForm'
import { Tips } from './components/Tips'
import { useSnapshot } from './useSnapshot'

const DEFAULT_PREFS: Preferences = {
  budget: null,
  minStorageGb: 128,
  conditions: ['new', 'refurbished'],
  priority: 'cheapest',
  brands: [],
  models: PHONE_MODELS,
  tradeInValue: null,
  countCashback: true,
  usePaymentOffers: true,
}

export function App({ reader }: { reader: SnapshotReader }) {
  const state = useSnapshot(reader)
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <p className="brand">
            <svg className="brand-mark" viewBox="0 0 20 28" aria-hidden="true">
              <rect x="1" y="1" width="18" height="26" rx="5" />
              <circle cx="6" cy="6" r="1.6" />
            </svg>
            Móvil Deals UK
          </p>
          {state.status === 'ready' && <Freshness generatedAt={state.snapshot.generatedAt} />}
        </div>
      </header>

      <main className="page">
        <div className="intro">
          <h1>¿Dónde sale más barato tu Samsung o tu Pixel?</h1>
          <p className="lede">
            Comparamos los Samsung Galaxy S26, S25 y A57 y los Google Pixel 11 y 10 libres en las webs de Samsung y Google y en las grandes tiendas
            británicas: Amazon, Argos, Currys, John Lewis, Very y AO. Dinos qué te importa y te decimos cuál comprar.
          </p>
        </div>

        {state.status === 'loading' && (
          <div className="advisor is-loading" role="status">
            <span className="sr-only">Cargando precios…</span>
            <div className="prefs skeleton" aria-hidden="true" />
            <div className="deal skeleton" aria-hidden="true" />
          </div>
        )}
        {state.status === 'error' && (
          <p className="status error" role="alert">
            No se pudieron cargar los precios: {state.message}. Ejecuta <code>npm run scrape</code> y recarga la página.
          </p>
        )}
        {state.status === 'ready' && <Deals snapshot={state.snapshot} />}
      </main>
    </>
  )
}

const shortDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function Freshness({ generatedAt }: { generatedAt: string }) {
  const stale = ageInDays(generatedAt) >= 3
  return (
    <p className={`freshness${stale ? ' is-stale' : ''}`}>
      <span className="freshness-dot" aria-hidden="true" />
      <span className="freshness-long">Precios del {formatDate(generatedAt)}</span>
      <span className="freshness-short" aria-hidden="true">
        {shortDate.format(new Date(generatedAt))}
      </span>
    </p>
  )
}

function Deals({ snapshot }: { snapshot: DealsSnapshot }) {
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFS)
  const recommendation = useMemo(() => recommendBestDeal(snapshot, prefs), [snapshot, prefs])
  const tradeInMax = useMemo(() => {
    const maxes = snapshot.offers.flatMap((o) => o.promotions.flatMap((p) => (p.kind === 'trade-in' ? [p.max] : [])))
    return maxes.length ? Math.max(...maxes) : null
  }, [snapshot])
  const stale = ageInDays(snapshot.generatedAt) >= 3

  return (
    <>
      <section className="advisor" aria-label="Recomendación">
        <PreferencesForm value={prefs} onChange={setPrefs} tradeInMax={tradeInMax} />
        <div className="advisor-result">
          {recommendation ? (
            <DealTicket recommendation={recommendation} />
          ) : (
            <NoMatch snapshot={snapshot} prefs={prefs} onChange={setPrefs} />
          )}
        </div>
      </section>

      <PriceChanges trends={snapshot.priceTrends} offers={snapshot.offers} />
      <OfferTable snapshot={snapshot} prefs={prefs} onChange={setPrefs} />
      <Tips />

      <footer className="sources">
        <p className={stale ? 'stale' : undefined}>
          Precios obtenidos el {formatDate(snapshot.generatedAt)}
          {stale && ' (hace varios días: ejecuta npm run scrape para actualizarlos)'}. Confirma siempre el precio en la tienda antes de pagar.
        </p>
        <ul>
          {snapshot.sources.map((s) => (
            <li key={s.id} className={s.ok ? undefined : 'stale'}>
              <strong>{s.name}</strong>{' '}
              {s.ok ? `${s.offerCount} ofertas` : `falló la última lectura (${s.error}); se muestran datos de ${s.fetchedAt ? formatDate(s.fetchedAt) : 'ninguna fecha'}`}
            </li>
          ))}
        </ul>
      </footer>
    </>
  )
}

/** When nothing fits, say what would fit and offer the one change that gets there. */
function NoMatch({ snapshot, prefs, onChange }: { snapshot: DealsSnapshot; prefs: Preferences; onChange: (next: Preferences) => void }) {
  const withoutBudget = prefs.budget !== null ? recommendBestDeal(snapshot, { ...prefs, budget: null }) : null
  const neededBudget = withoutBudget ? Math.ceil(withoutBudget.best.effective / 10) * 10 : null
  const picked = modelsFor(prefs).length
  const allModels = brandModels(prefs.brands)
  const relaxed =
    prefs.conditions.length === 0
      ? { ...prefs, conditions: ['new', 'refurbished'] as const }
      : picked < allModels.length
        ? { ...prefs, models: allModels }
        : null

  return (
    <div className="deal deal-empty" aria-live="polite">
      <h2>Nada encaja todavía</h2>
      {neededBudget !== null && withoutBudget ? (
        <>
          <p>
            Lo más barato con el resto de tus filtros es el {withoutBudget.best.phoneName} por {formatGBP(withoutBudget.best.effective)}.
          </p>
          <button type="button" className="button button-primary" onClick={() => onChange({ ...prefs, budget: neededBudget })}>
            Subir el presupuesto a {formatGBP(neededBudget)}
          </button>
        </>
      ) : relaxed ? (
        <>
          <p>
            {prefs.conditions.length === 0
              ? 'Marca al menos un estado del móvil.'
              : picked === 0
                ? 'No hay ningún modelo marcado.'
                : 'Ningún modelo marcado tiene ofertas con estos filtros.'}
          </p>
          <button type="button" className="button button-primary" onClick={() => onChange(relaxed)}>
            {prefs.conditions.length === 0 ? 'Ver nuevos y reacondicionados' : 'Ver todos los modelos'}
          </button>
        </>
      ) : (
        <p>Baja el almacenamiento mínimo o acepta reacondicionados para ver opciones.</p>
      )}
    </div>
  )
}
