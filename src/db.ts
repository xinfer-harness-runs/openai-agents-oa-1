import pg, { type PoolClient } from 'pg'
import { lobbySchema, settle } from './lobby.ts'
import { accountsSchema } from './accounts.ts'
import { MemoryStore, Table } from './table.ts'

export class Database extends MemoryStore {
  readonly pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
  })
  async transaction<T>(action: (client: PoolClient) => Promise<T>) {
    const c = await this.pool.connect()
    try {
      await c.query('BEGIN')
      const result = await action(c)
      await c.query('COMMIT')
      return result
    } catch (error) {
      await c.query('ROLLBACK')
      throw error
    } finally {
      c.release()
    }
  }
  async open() {
    await this.pool.query(accountsSchema)
    await this.pool.query(
      'CREATE TABLE IF NOT EXISTS games(id text PRIMARY KEY, state jsonb NOT NULL)',
    )
    await this.pool.query(lobbySchema)
    const { rows } = await this.pool.query('SELECT state FROM games')
    for (const { state } of rows) {
      const table = Table.restore(state)
      this.activate(table)
    }
    return this
  }
  activate(table: Table) {
    this.attach(table)
    table.resume()
  }
  async checkpoint(c: PoolClient, table: Table) {
    await c.query(
      'INSERT INTO games(id,state) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET state=excluded.state',
      [table.id, table.constructorState()],
    )
    if (table.game.winner !== null) await settle(c, table)
  }
  private attach(table: Table) {
    super.add(table)
    table.save = async () => {
      // A failed commit must never expose an uncommitted game to another seat.
      try {
        await this.transaction((c) => this.checkpoint(c, table))
      } catch (error) {
        console.error('Game checkpoint failed', error)
        process.exit(1)
      }
    }
  }
  async add(table: Table) {
    this.attach(table)
    await table.save()
  }
  async close() {
    super.close()
    await Promise.all([...this.tables.values()].map((t) => t.drained()))
    await this.pool.end()
  }
}
