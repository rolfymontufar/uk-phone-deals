import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { compareOffers, savedAmount, type CompareFilter, type CompareSort } from '../../application/compareOffers'
import type { DealsSnapshot } from '../../application/ports'
import { brandModels, modelsFor, withBrands, type Preferences } from '../../application/recommendBestDeal'
import { CONDITION_LABEL, dispatchText, formatGBP, savingText, VERDICT_LABEL } from '../../adapters/presenters/format'
import { CONDITIONS, type Condition } from '../../domain/offer'
import { BRANDS, MODEL_INFO, type Brand, type PhoneModel } from '../../domain/phone'
import { isAmazon } from '../../domain/retailers'

const PAGE = 25
/** The smallest size any tracked phone comes in: a minimum at this size filters nothing. */
const SMALLEST_STORAGE_GB = 128

const SORTS: readonly { id: CompareSort; label: string; hint: string }[] = [
  { id: 'effective', label: 'Más barato', hint: 'Precio final de menor a mayor.' },
  { id: 'priciest', label: 'Más caro', hint: 'Precio final de mayor a menor.' },
  { id: 'saving', label: 'Mayor descuento', hint: 'Lo que más baja sobre el precio de tienda.' },
  { id: 'score', label: 'Mejor valor', hint: 'Un reacondicionado cuenta un 3% más caro que uno nuevo.' },
]

interface Props {
  snapshot: DealsSnapshot
  /** Brand, models and condition are shared with the preferences form, so both always show the same choice. */
  prefs: Preferences
  onChange: (next: Preferences) => void
}

export function OfferTable({ snapshot, prefs, onChange }: Props) {
  const brand: Brand | 'all' = prefs.brands.length === 1 ? prefs.brands[0] : 'all'
  const shownModels = brandModels(prefs.brands)
  const models = useMemo(() => modelsFor(prefs), [prefs])
  const condition: Condition | 'all' | 'none' = prefs.conditions.length === 0 ? 'none' : prefs.conditions.length === 1 ? prefs.conditions[0] : 'all'
  const [storagePick, setStorage] = useState<number | null>(null)
  const [shown, setShown] = useState(PAGE)
  const [sort, setSort] = useState<CompareSort>('effective')

  const storages = useMemo(
    () =>
      [
        ...new Set(
          snapshot.offers
            .filter((o) => (models.length === 0 || models.includes(o.phone.model)) && o.phone.storageGb >= prefs.minStorageGb)
            .map((o) => o.phone.storageGb),
        ),
      ].sort((a, b) => a - b),
    [snapshot, models, prefs.minStorageGb],
  )
  // A size the current models don't come in, or now under the form's minimum, falls back to "any".
  const storage = storagePick !== null && storages.includes(storagePick) ? storagePick : null

  const filter: CompareFilter = {
    models,
    storageGb: storage,
    // The form's "Almacenamiento mínimo" is shared too; the select narrows to one exact size.
    minStorageGb: prefs.minStorageGb,
    conditions: prefs.conditions,
    inStockOnly: true,
  }
  // No condition or no model ticked matches nothing; compareOffers would read an empty list as "any".
  const rows = condition === 'none' || models.length === 0 ? [] : compareOffers(snapshot, filter, prefs, sort)
  const allTicked = models.length === shownModels.length
  const prices = rows.map((r) => r.effective)
  const low = prices.length ? Math.min(...prices) : 0
  const high = prices.length ? Math.max(...prices) : 0
  const position = (n: number) => (high > low ? (n - low) / (high - low) : 0)

  const update = (next: Preferences) => {
    onChange(next)
    setShown(PAGE)
  }
  const pickBrand = (next: Brand | 'all') => update(withBrands(prefs, next === 'all' ? [] : [next]))
  // Same ticks as the form: each tab toggles its model, "Todos" ticks them all, "Limpiar" none.
  const toggleModel = (m: PhoneModel | 'all') =>
    update({ ...prefs, models: m === 'all' ? shownModels : prefs.models.includes(m) ? prefs.models.filter((x) => x !== m) : [...prefs.models, m] })
  const pickCondition = (next: Condition | 'all') => update({ ...prefs, conditions: next === 'all' ? CONDITIONS : [next] })

  return (
    <section className="compare" aria-labelledby="compare-title">
      <div className="section-head">
        <h2 id="compare-title">Todas las ofertas</h2>
        <p className="section-lede">
          Precio final con los filtros y descuentos que marcaste arriba. Solo tiendas grandes que venden ellas mismas, con garantía en el Reino Unido, y móviles libres en stock: nada de marketplaces, importados ni contratos.
        </p>
      </div>

      <div className="compare-pickers">
        <fieldset className="brand-switch">
          <legend className="sr-only">Marca</legend>
          <div className="segmented">
            {(['all', ...BRANDS] as const).map((b) => (
              <label key={b}>
                <input type="radio" name="compare-brand" checked={brand === b} onChange={() => pickBrand(b)} />
                <span>{b === 'all' ? 'Todas' : b === 'samsung' ? 'Samsung' : 'Pixel'}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="model-tabs">
          <legend className="sr-only">Modelo</legend>
          <ScrollFade className="model-tabs-scroll" watch={brand}>
            {(['all', ...shownModels] as const).map((m) => (
              <label key={m}>
                <input
                  type="checkbox"
                  checked={m === 'all' ? allTicked : prefs.models.includes(m)}
                  onChange={() => toggleModel(m)}
                />
                <span>{m === 'all' ? 'Todos' : MODEL_INFO[m].shortName}</span>
              </label>
            ))}
          </ScrollFade>
        </fieldset>
        <button type="button" className="text-button model-clear" disabled={models.length === 0} onClick={() => update({ ...prefs, models: [] })}>
          Limpiar modelos
        </button>
      </div>

      <div className="filters">
        <label className="field">
          <span className="field-label">Almacenamiento</span>
          <select
            value={storage ?? ''}
            onChange={(e) => {
              setStorage(e.target.value ? Number(e.target.value) : null)
              setShown(PAGE)
            }}
          >
            <option value="">{prefs.minStorageGb > SMALLEST_STORAGE_GB ? `Desde ${prefs.minStorageGb} GB` : 'Cualquiera'}</option>
            {storages.map((gb) => (
              <option key={gb} value={gb}>
                {gb >= 1024 ? '1 TB' : `${gb} GB`}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Estado</span>
          <select value={condition} onChange={(e) => pickCondition(e.target.value as Condition | 'all')}>
            {condition === 'none' && (
              <option value="none" disabled>
                Ninguno
              </option>
            )}
            <option value="all">Todos</option>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {CONDITION_LABEL[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="field field-sort">
          <span className="field-label">Ordenar por</span>
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as CompareSort)
              setShown(PAGE)
            }}
            aria-describedby="sort-hint"
          >
            {SORTS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <p className="count" aria-live="polite">
          <strong>{rows.length}</strong> ofertas
          {rows.length > 1 && (
            <>
              {' '}
              de {formatGBP(low)} a {formatGBP(high)}
            </>
          )}
        </p>
      </div>
      <p id="sort-hint" className="sort-hint">
        Ordenado por {SORTS.find((o) => o.id === sort)!.label.toLowerCase()}: {SORTS.find((o) => o.id === sort)!.hint.replace(/^./, (c) => c.toLowerCase())}
      </p>

      {rows.length === 0 ? (
        <p className="empty">
          {models.length === 0 ? 'No hay ningún modelo marcado. Marca alguno o pulsa "Todos".' : 'No hay ofertas en stock con estos filtros. Prueba con otro almacenamiento o estado.'}
        </p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Móvil</th>
                <th scope="col">Tienda</th>
                <th scope="col">Estado</th>
                <th scope="col" className="num">
                  Precio
                </th>
                <th scope="col" className="num" aria-sort={sort === 'effective' ? 'ascending' : sort === 'priciest' ? 'descending' : undefined}>
                  Precio final
                  {(sort === 'effective' || sort === 'priciest') && (
                    <span className="sort-arrow" aria-hidden="true">
                      {sort === 'effective' ? '↑' : '↓'}
                    </span>
                  )}
                </th>
                <th scope="col">
                  <span className="sr-only">Enlace</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, shown).map((o, i) => (
                <tr key={o.id} className={i === 0 ? 'is-top' : undefined}>
                  <td data-label="Móvil" className="cell-phone">
                    <strong>{o.phoneName}</strong>
                    <small className="listing-title">{o.title}</small>
                  </td>
                  <td data-label="Tienda" className="cell-shop">
                    {o.retailer}
                    {o.seller && <small>Vendido por {o.seller}</small>}
                    {o.slowDispatch && o.availabilityNote && <small className="shop-warning">{dispatchText(o.availabilityNote)}</small>}
                    {o.stockCheck !== 'confirmed' && isAmazon(o.retailer) && <small className="shop-warning">Stock sin comprobar</small>}
                  </td>
                  <td data-label="Estado" className="cell-cond">
                    <span className={`condition condition-${o.condition}`}>{CONDITION_LABEL[o.condition]}</span>
                  </td>
                  <td data-label="Precio en tienda" className={`num cell-price${o.price === o.effective && !o.wasPrice ? ' is-same' : ''}`}>
                    {formatGBP(o.price)}
                    {o.wasPrice && <s className="was">{formatGBP(o.wasPrice)}</s>}
                  </td>
                  <td data-label="Precio final" className="num final">
                    <strong>{formatGBP(o.effective)}</strong>
                    {sort === 'saving' && savedAmount(o) >= 1 && <span className="saved-pill">−{formatGBP(Math.round(savedAmount(o)))}</span>}
                    <span className="range" style={{ '--pos': position(o.effective) } as CSSProperties} aria-hidden="true">
                      <span />
                    </span>
                    {o.savings.length > 0 && <small className="saving">{o.savings.map((s) => s.label).join(', ')}</small>}
                    {!o.savings.length && savingText(o) && <small className="saving">{savingText(o)}</small>}
                    {o.verdict && <small className={`verdict verdict-${o.verdict}`}>{VERDICT_LABEL[o.verdict]}</small>}
                  </td>
                  <td className="cell-link">
                    <a href={o.url} target="_blank" rel="noreferrer" className="row-link">
                      Ir a la tienda
                      <span className="sr-only">
                        : {o.retailer}, {o.phoneName}
                      </span>
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rows.length > shown && (
        <button type="button" className="button button-secondary" onClick={() => setShown((n) => n + PAGE)}>
          Mostrar {Math.min(PAGE, rows.length - shown)} más
        </button>
      )}
    </section>
  )
}

/**
 * A pill-shaped horizontal scroller that fades the edge where more items hide, so a tab cut by
 * the edge reads as "scroll for more" rather than as a layout bug.
 */
function ScrollFade({ className, watch, children }: { className: string; watch: unknown; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: false, end: false })
  const measure = useCallback(() => {
    const el = ref.current
    if (!el) return
    const start = el.scrollLeft > 1
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }))
  }, [])
  useEffect(() => {
    measure()
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [measure, watch])

  return (
    <div className={className}>
      <div ref={ref} className="scroll-fade" data-more-start={edges.start || undefined} data-more-end={edges.end || undefined} onScroll={measure}>
        {children}
      </div>
    </div>
  )
}
