import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { compareOffers, savedAmount, type CompareFilter, type CompareSort } from '../../application/compareOffers'
import type { DealsSnapshot } from '../../application/ports'
import { CONDITION_LABEL, dispatchText, formatGBP, savingText, VERDICT_LABEL } from '../../adapters/presenters/format'
import type { BuyerContext } from '../../domain/effectivePrice'
import { CONDITIONS, type Condition } from '../../domain/offer'
import { BRANDS, brandOf, MODEL_INFO, PHONE_MODELS, type Brand, type PhoneModel } from '../../domain/phone'
import { isAmazon } from '../../domain/retailers'

const PAGE = 25

const SORTS: readonly { id: CompareSort; label: string; hint: string; icon: ReactNode }[] = [
  {
    id: 'effective',
    label: 'Más barato',
    hint: 'Precio final de menor a mayor',
    icon: <path d="M10 4v12m0 0-5-5m5 5 5-5" />,
  },
  {
    id: 'priciest',
    label: 'Más caro',
    hint: 'Precio final de mayor a menor',
    icon: <path d="M10 16V4m0 0L5 9m5-5 5 5" />,
  },
  {
    id: 'saving',
    label: 'Mayor descuento',
    hint: 'Lo que más baja sobre el precio de tienda',
    icon: (
      <>
        <path d="M3 10.5V4a1 1 0 0 1 1-1h6.5l6.5 6.5-7.5 7.5L3 10.5Z" />
        <circle cx="7" cy="7" r="1.3" />
      </>
    ),
  },
  {
    id: 'score',
    label: 'Mejor valor',
    hint: 'Precio final ajustado: un reacondicionado cuenta un 3% más caro que uno nuevo',
    icon: <path d="m10 2.8 2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7L10 2.8Z" />,
  },
]

export function OfferTable({ snapshot, buyer }: { snapshot: DealsSnapshot; buyer: BuyerContext }) {
  const [brand, setBrand] = useState<Brand | 'all'>('all')
  const [model, setModel] = useState<PhoneModel | 'all'>('all')
  const brandModels = useMemo(() => PHONE_MODELS.filter((m) => brand === 'all' || brandOf(m) === brand), [brand])
  const models = useMemo<PhoneModel[]>(() => (model === 'all' ? (brand === 'all' ? [] : brandModels) : [model]), [model, brand, brandModels])
  const [storage, setStorage] = useState<number | null>(null)
  const [condition, setCondition] = useState<Condition | 'all'>('all')
  const [shown, setShown] = useState(PAGE)
  const [sort, setSort] = useState<CompareSort>('effective')

  const storages = useMemo(
    () =>
      [...new Set(snapshot.offers.filter((o) => models.length === 0 || models.includes(o.phone.model)).map((o) => o.phone.storageGb))].sort(
        (a, b) => a - b,
      ),
    [snapshot, models],
  )

  const filter: CompareFilter = {
    models,
    storageGb: storage,
    conditions: condition === 'all' ? [] : [condition],
    inStockOnly: true,
  }
  const rows = compareOffers(snapshot, filter, buyer, sort)
  const prices = rows.map((r) => r.effective)
  const low = prices.length ? Math.min(...prices) : 0
  const high = prices.length ? Math.max(...prices) : 0
  const position = (n: number) => (high > low ? (n - low) / (high - low) : 0)

  const pickModel = (next: PhoneModel | 'all') => {
    setModel(next)
    setStorage(null)
    setShown(PAGE)
  }
  const pickBrand = (next: Brand | 'all') => {
    setBrand(next)
    pickModel('all')
  }

  return (
    <section className="compare" aria-labelledby="compare-title">
      <div className="section-head">
        <h2 id="compare-title">Todas las ofertas</h2>
        <p className="section-lede">
          Precio final con los descuentos que marcaste arriba. Solo tiendas grandes que venden ellas mismas, con garantía en el Reino Unido, y móviles libres en stock: nada de marketplaces, importados ni contratos.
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
          <div className="model-tabs-scroll">
            {(['all', ...brandModels] as const).map((m) => (
              <label key={m}>
                <input type="radio" name="compare-model" checked={model === m} onChange={() => pickModel(m)} />
                <span>{m === 'all' ? 'Todos' : MODEL_INFO[m].shortName}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="filters">
        <label className="field">
          <span className="field-label">Almacenamiento</span>
          <select value={storage ?? ''} onChange={(e) => setStorage(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Cualquiera</option>
            {storages.map((gb) => (
              <option key={gb} value={gb}>
                {gb >= 1024 ? '1 TB' : `${gb} GB`}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Estado</span>
          <select value={condition} onChange={(e) => setCondition(e.target.value as Condition | 'all')}>
            <option value="all">Todos</option>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {CONDITION_LABEL[c]}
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

      <fieldset className="sort-bar">
        <legend className="sort-label">Ordenar por</legend>
        <div className="sort-options">
          {SORTS.map((o) => (
            <label key={o.id} title={o.hint}>
              <input
                type="radio"
                name="compare-sort"
                checked={sort === o.id}
                onChange={() => {
                  setSort(o.id)
                  setShown(PAGE)
                }}
              />
              <span>
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  {o.icon}
                </svg>
                {o.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {rows.length === 0 ? (
        <p className="empty">No hay ofertas en stock con estos filtros. Prueba con otro almacenamiento o estado.</p>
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
