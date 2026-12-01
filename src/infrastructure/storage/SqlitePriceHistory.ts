import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { PriceHistory, PriceObservation } from '../../application/ports'
import type { Condition, Offer } from '../../domain/offer'
import type { PhoneModel } from '../../domain/phone'

/**
 * Local price history in a SQLite file (Node's built-in driver, no extra dependency).
 * One row per check and one per offer seen in it, so any later question can be answered from SQL.
 */
export class SqlitePriceHistory implements PriceHistory {
  private readonly db: DatabaseSync

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.db = new DatabaseSync(path)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS checks (
        id INTEGER PRIMARY KEY,
        at TEXT NOT NULL UNIQUE
      );
      CREATE TABLE IF NOT EXISTS prices (
        check_id INTEGER NOT NULL REFERENCES checks(id),
        offer_id TEXT NOT NULL,
        model TEXT NOT NULL,
        storage_gb INTEGER NOT NULL,
        condition TEXT NOT NULL,
        retailer TEXT NOT NULL,
        price REAL NOT NULL,
        in_stock INTEGER NOT NULL,
        stock_known INTEGER NOT NULL DEFAULT 1,
        PRIMARY KEY (check_id, offer_id)
      );
      CREATE INDEX IF NOT EXISTS prices_by_phone ON prices (model, storage_gb, condition);
    `)
    // Databases created before stock_known existed (1 Dec 2026) get the column; old rows count as known.
    const columns = this.db.prepare('PRAGMA table_info(prices)').all() as Array<{ name: string }>
    if (!columns.some((c) => c.name === 'stock_known')) this.db.exec('ALTER TABLE prices ADD COLUMN stock_known INTEGER NOT NULL DEFAULT 1')
  }

  async hasChecks(): Promise<boolean> {
    return this.db.prepare('SELECT 1 FROM checks LIMIT 1').get() !== undefined
  }

  async record(at: string, offers: readonly Offer[]): Promise<void> {
    const inserted = this.db.prepare('INSERT OR IGNORE INTO checks (at) VALUES (?)').run(at)
    if (inserted.changes === 0) return
    const checkId = Number(inserted.lastInsertRowid)
    const insert = this.db.prepare(
      'INSERT OR IGNORE INTO prices (check_id, offer_id, model, storage_gb, condition, retailer, price, in_stock, stock_known) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    this.db.exec('BEGIN')
    try {
      for (const o of offers) {
        insert.run(checkId, o.id, o.phone.model, o.phone.storageGb, o.condition, o.retailer, o.price, o.inStock ? 1 : 0, o.stockUnverified ? 0 : 1)
      }
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  async observations(): Promise<readonly PriceObservation[]> {
    const rows = this.db
      .prepare(
        `SELECT c.at, p.model, p.storage_gb, p.condition, p.retailer, p.price, p.in_stock, p.stock_known
         FROM prices p JOIN checks c ON c.id = p.check_id
         ORDER BY c.at, p.rowid`,
      )
      .all() as Array<{ at: string; model: string; storage_gb: number; condition: string; retailer: string; price: number; in_stock: number; stock_known: number }>
    return rows.map((r) => ({
      at: r.at,
      model: r.model as PhoneModel,
      storageGb: r.storage_gb,
      condition: r.condition as Condition,
      retailer: r.retailer,
      price: r.price,
      inStock: r.in_stock === 1,
      stockKnown: r.stock_known === 1,
    }))
  }

  /**
   * Copies into this history every check from another prices.db that this one does not have yet
   * (matched by timestamp), so histories from different machines can be joined. Returns the checks added.
   */
  mergeFrom(otherPath: string): number {
    this.db.prepare('ATTACH DATABASE ? AS other').run(otherPath)
    try {
      const otherColumns = this.db.prepare('PRAGMA other.table_info(prices)').all() as Array<{ name: string }>
      const stockKnown = otherColumns.some((c) => c.name === 'stock_known') ? 'stock_known' : '1'
      const missing = this.db
        .prepare('SELECT id, at FROM other.checks WHERE at NOT IN (SELECT at FROM main.checks) ORDER BY at')
        .all() as Array<{ id: number; at: string }>
      const addCheck = this.db.prepare('INSERT INTO main.checks (at) VALUES (?)')
      const copyPrices = this.db.prepare(
        `INSERT OR IGNORE INTO main.prices (check_id, offer_id, model, storage_gb, condition, retailer, price, in_stock, stock_known)
         SELECT ?, offer_id, model, storage_gb, condition, retailer, price, in_stock, ${stockKnown} FROM other.prices WHERE check_id = ?`,
      )
      this.db.exec('BEGIN')
      try {
        for (const check of missing) {
          const newId = Number(addCheck.run(check.at).lastInsertRowid)
          copyPrices.run(newId, check.id)
        }
        this.db.exec('COMMIT')
      } catch (error) {
        this.db.exec('ROLLBACK')
        throw error
      }
      return missing.length
    } finally {
      this.db.exec('DETACH DATABASE other')
    }
  }

  close(): void {
    this.db.close()
  }
}
