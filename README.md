# Móvil Deals UK

Compara precios de Samsung Galaxy S26 y S25 y Google Pixel 11 y 10 **libres** (nuevos, y reacondicionados oficiales de Samsung) en el Reino Unido y recomienda el mejor deal según tu presupuesto, prioridad, trade-in y PayPal.

## Uso

```bash
npm install
npm run scrape   # descarga precios reales (unos 45 s) y escribe public/data/deals.json
npm run dev      # abre la web
npm test         # tests de dominio, casos de uso y parsers (con fixtures reales)
npm run lint     # incluye la regla de dependencias entre capas
```

## Publicación

La web está en GitHub Pages: https://rolfymontufar.github.io/samsung-deals-uk/

`.github/workflows/deploy.yml` hace el scraping cada día a las 06:00 UTC, guarda el `deals.json` nuevo en el repo, construye la web y la publica. También publica en cada push a `main` (sin scraping) y se puede lanzar a mano desde la pestaña Actions. El historial de precios de esa ejecución diaria vive en la caché de Actions, no en el repo, y cada ejecución sube además una copia descargable (artifact `prices-db`, 90 días). Para traerlo a tu ordenador:

```bash
npm run history:pull   # descarga el último historial de GitHub y lo fusiona con data/prices.db
```

Solo añade las revisiones que no tengas, así que se puede ejecutar las veces que quieras.

## Fuentes

| Fuente | Qué aporta | Cómo se lee |
| --- | --- | --- |
| samsung.com/uk (páginas `/buy/`) | Precio oficial, descuento de temporada, PayPal, rango de trade-in | JSON `BC_GROUP` embebido en el HTML |
| store.google.com/gb (páginas `/config/`) | Precio oficial de cada Pixel por almacenamiento, stock, trade-in y foto | Microdatos schema.org (`AggregateOffer`) de la página |
| PriceSpy UK (`product.php?p=…`) | Precios de las tiendas de confianza (Amazon, Argos, Currys, John Lewis, Very, AO…) e historial de 90 días | Datos `offerRows` / `historyItems` del stream de Next.js |
| amazon.co.uk (`/dp/<ASIN>`) | Comprueba cada oferta de Amazon que PriceSpy da en stock: si se puede comprar, precio real, vendedor y versión de país (descarta importados y enlaces a otro móvil) | Caja de compra de la página del producto; nunca las rutas que `robots.txt` prohíbe |

El scraper respeta `robots.txt` (solo páginas de producto permitidas), hace una petición cada 3 s y no usa cuentas. Si una fuente falla, se conservan sus datos anteriores con su fecha. Se descartan contratos, listados de otro modelo y precios absurdos. Solo se guardan tiendas de confianza que venden ellas mismas con garantía en el Reino Unido (lista en `src/domain/retailers.ts`), nunca marketplaces (eBay, OnBuy) ni versiones importadas ("EU", "OEM", modelos chinos como S9310).

Para añadir un modelo: agrega su id de PriceSpy en `src/adapters/scrapers/pricespy/PriceSpySource.ts`.

## Historial de precios

Cada `npm run scrape` guarda los precios en `data/prices.db` (SQLite integrado en Node, sin dependencias; el archivo es local y git lo ignora). La web muestra en **Cambios de precio** qué móviles están más baratos o más caros que en tu revisión anterior de otro día (o de antes ese mismo día si es la primera), y la recomendación dice si su móvil ha bajado o subido.

Se compara el mejor precio en tienda de cada móvil, sin descuentos. Una tienda cuyo stock no se pudo comprobar en alguna de las dos revisiones (por ejemplo Amazon pidiendo captcha) queda fuera de esa comparación, para no inventar subidas ni bajadas. Consultas propias:

```bash
sqlite3 data/prices.db "SELECT c.at, p.retailer, p.price FROM prices p JOIN checks c ON c.id = p.check_id WHERE p.model = 's26-fe' AND p.in_stock = 1 ORDER BY c.at"
```

## Arquitectura

```
src/domain/          Reglas puras: precio efectivo, puntuación, validación de listados
src/application/     Casos de uso (CollectOffers, compareOffers, recommendBestDeal) y puertos
src/adapters/        Scrapers (PriceSpy, Samsung, Google Store, Amazon), lector HTTP del snapshot, formato para la UI
src/infrastructure/  Node: fetch educado, fichero JSON, CLI `scrape` (raíz de composición)
src/ui/              React (raíz de composición de la web)
```

Las dependencias solo apuntan hacia dentro; ESLint (`no-restricted-imports`) lo hace cumplir.
