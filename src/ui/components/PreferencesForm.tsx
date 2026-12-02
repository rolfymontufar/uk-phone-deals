import { brandModels, withBrands, type Preferences, type Priority } from '../../application/recommendBestDeal'
import { CONDITION_LABEL } from '../../adapters/presenters/format'
import { CONDITIONS, type Condition } from '../../domain/offer'
import { BRAND_NAME, BRANDS, brandOf, MODEL_INFO, PHONE_MODELS, type Brand, type PhoneModel } from '../../domain/phone'

const PRIORITIES: Array<{ value: Priority; label: string; hint: string }> = [
  { value: 'cheapest', label: 'Pagar lo mínimo', hint: 'El precio final más bajo, con tus descuentos' },
  { value: 'latest', label: 'El más nuevo', hint: 'Prefiere los S26 y Pixel 11 si entran en tu presupuesto' },
  { value: 'best-camera', label: 'La mejor cámara', hint: 'Ultra y Pixel Pro primero, luego los modelos base, luego FE y 10a' },
]

const STORAGE = [128, 256, 512]

interface Props {
  value: Preferences
  onChange: (next: Preferences) => void
  tradeInMax: number | null
}

function toggle<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item]
}

export function PreferencesForm({ value, onChange, tradeInMax }: Props) {
  const set = <K extends keyof Preferences>(key: K, v: Preferences[K]) => onChange({ ...value, [key]: v })
  const numberOrNull = (raw: string) => (raw.trim() === '' ? null : Math.max(0, Number(raw)))
  const shownBrands: readonly Brand[] = value.brands.length > 0 ? value.brands : BRANDS
  // Both brands on is stored as [] ("no brand filter"); the last brand on cannot be switched off.
  const toggleBrand = (brand: Brand) => {
    const next = toggle(shownBrands, brand)
    if (next.length === 0) return
    onChange(withBrands(value, next.length === BRANDS.length ? [] : next))
  }

  return (
    <form className="prefs" onSubmit={(e) => e.preventDefault()} aria-label="Tus preferencias">
      <fieldset>
        <legend>¿Qué te importa más?</legend>
        <div className="priority">
          {PRIORITIES.map((p) => (
            <label key={p.value} className="priority-option">
              <input type="radio" name="priority" checked={value.priority === p.value} onChange={() => set('priority', p.value)} />
              <span className="priority-text">
                <strong>{p.label}</strong>
                <small>{p.hint}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="field-row">
        <label className="field">
          <span className="field-label">Presupuesto máximo</span>
          <span className="money-input">
            <span aria-hidden="true">£</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={10}
              placeholder="Sin límite"
              value={value.budget ?? ''}
              onChange={(e) => set('budget', numberOrNull(e.target.value))}
            />
          </span>
        </label>
        <fieldset className="field">
          <legend className="field-label">Almacenamiento mínimo</legend>
          <div className="segmented" role="radiogroup">
            {STORAGE.map((gb) => (
              <label key={gb}>
                <input type="radio" name="min-storage" checked={value.minStorageGb === gb} onChange={() => set('minStorageGb', gb)} />
                <span>{gb} GB</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <fieldset>
        <legend>Estado del móvil</legend>
        <div className="chips">
          {CONDITIONS.map((c: Condition) => (
            <label key={c} className="chip">
              <input type="checkbox" checked={value.conditions.includes(c)} onChange={() => set('conditions', toggle(value.conditions, c))} />
              <span>{CONDITION_LABEL[c]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>Marca</legend>
        <div className="chips">
          {BRANDS.map((b) => (
            <label key={b} className="chip">
              <input
                type="checkbox"
                checked={shownBrands.includes(b)}
                disabled={shownBrands.length === 1 && shownBrands[0] === b}
                title={shownBrands.length === 1 && shownBrands[0] === b ? 'Deja al menos una marca' : undefined}
                onChange={() => toggleBrand(b)}
              />
              <span>{BRAND_NAME[b]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="sr-only">Modelos</legend>
        {/* Visible title and actions in one row; the legend above names the group for screen readers. */}
        <div className="fieldset-head">
          <span className="fieldset-title" aria-hidden="true">
            Modelos
          </span>
          <ModelActions value={value} onChange={onChange} />
        </div>
        {shownBrands.map((b) => (
          <div key={b} className="chip-group">
            {shownBrands.length > 1 && <span className="chip-group-label">{BRAND_NAME[b]}</span>}
            <div className="chips">
              {PHONE_MODELS.filter((m) => brandOf(m) === b).map((m: PhoneModel) => (
                <label key={m} className="chip">
                  <input type="checkbox" checked={value.models.includes(m)} onChange={() => set('models', toggle(value.models, m))} />
                  <span>{MODEL_INFO[m].shortName}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>

      <fieldset>
        <legend>Descuentos que puedes usar</legend>
        <div className="switches">
          <label className="switch">
            <input type="checkbox" checked={value.usePaymentOffers} onChange={(e) => set('usePaymentOffers', e.target.checked)} />
            <span className="switch-track" aria-hidden="true" />
            <span className="switch-text">
              Puedo pagar con PayPal
              <small>Samsung suele restar entre £50 y £100</small>
            </span>
          </label>
          <label className="switch">
            <input type="checkbox" checked={value.tradeInValue !== null} onChange={(e) => set('tradeInValue', e.target.checked ? 150 : null)} />
            <span className="switch-track" aria-hidden="true" />
            <span className="switch-text">
              Tengo un móvil para entregar
              <small>Trade-in: Samsung y Google lo descuentan del precio</small>
            </span>
          </label>
          {value.tradeInValue !== null && (
            <label className="field nested">
              <span className="field-label">¿Cuánto te ofrecen por él?</span>
              <span className="money-input">
                <span aria-hidden="true">£</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={10}
                  value={value.tradeInValue}
                  onChange={(e) => set('tradeInValue', numberOrNull(e.target.value) ?? 0)}
                />
              </span>
              <small>
                Pide la cotización en{' '}
                <a href="https://www.samsung.com/uk/instant-trade-in/" target="_blank" rel="noreferrer">
                  samsung.com/uk
                </a>{' '}
                o en{' '}
                <a href="https://store.google.com/gb/magazine/trade_in" target="_blank" rel="noreferrer">
                  store.google.com
                </a>
                {tradeInMax ? ` (ahora pagan hasta £${tradeInMax})` : ''}. Cada marca solo lo descuenta al comprar uno de sus móviles. Compara con lo que te darían en CeX o Back Market.
              </small>
            </label>
          )}
        </div>
      </fieldset>
    </form>
  )
}

/** "Todos" ticks every model of the chosen brands, "Limpiar" unticks them all. Shared with the offers table. */
function ModelActions({ value, onChange }: { value: Pick<Preferences, 'brands' | 'models'>; onChange: (next: Preferences) => void }) {
  const all = brandModels(value.brands)
  const ticked = all.filter((m) => value.models.includes(m)).length
  return (
    <span className="model-actions">
      <button type="button" className="text-button" disabled={ticked === all.length} onClick={() => onChange({ ...(value as Preferences), models: all })}>
        Todos
      </button>
      <button type="button" className="text-button" disabled={ticked === 0} onClick={() => onChange({ ...(value as Preferences), models: [] })}>
        Limpiar
      </button>
    </span>
  )
}
