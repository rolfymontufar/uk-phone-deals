/** How UK buyers actually get the lowest price, from the research behind this tool (Nov 2026). */
const TIPS = [
  {
    title: 'Apila las ofertas de Samsung',
    body: 'En samsung.com/uk el precio de lista es alto, pero se suman descuento de temporada, trade-in (acepta móviles rotos), PayPal y a veces cashback. Mucha gente acaba pagando cientos menos.',
  },
  {
    title: 'Mira el modelo del año pasado',
    body: 'El S25 nuevo cuesta unas £480 en Amazon frente a las £799 que pedían Samsung y Argos en octubre. Para la mayoría, la diferencia con el S26 no compensa.',
  },
  {
    title: 'Reacondicionado oficial de Samsung',
    body: 'Samsung vende S26 "Certified Re-Newed" en su web: reparados por Samsung con piezas originales y 2 años de garantía, como los refurbished de Apple. Compáralos con el precio del nuevo en otras tiendas, que a veces sale más barato.',
  },
  {
    title: 'Mira también el Google Store',
    body: 'Google rebaja los Pixel en campañas como Black Friday y a veces suma un trade-in con bonus en el modelo más nuevo. Aun así, compara con Amazon y Argos, que a menudo los dejan más baratos que la propia Google.',
  },
  {
    title: 'Descuentos de empleado y estudiante',
    body: 'El programa EPP de Samsung (para empleados de empresas asociadas) y Student/Gocertify añaden descuento extra sobre el precio de Samsung. Pregunta en tu trabajo si tienes acceso.',
  },
  {
    title: 'Revisa el historial de precios',
    body: 'PriceSpy guarda el precio de cada tienda. Si hoy está muy por encima del mínimo de los últimos meses, suele merecer la pena esperar.',
  },
  {
    title: 'La comunidad avisa primero',
    body: 'En HotUKDeals la gente publica las combinaciones de códigos, cashback y trade-in en cuanto salen, con el cálculo del precio neto.',
  },
]

export function Tips() {
  return (
    <section className="tips" aria-labelledby="tips-title">
      <div className="section-head">
        <h2 id="tips-title">Cómo consigue la gente los mejores precios</h2>
        <p className="section-lede">Lo que hacen los compradores en el Reino Unido para pagar bastante menos que el precio de lista.</p>
      </div>
      <ul className="tips-list">
        {TIPS.map((tip) => (
          <li key={tip.title} className="tip">
            <h3>{tip.title}</h3>
            <p>{tip.body}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
