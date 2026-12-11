import pg from 'pg'
import { MemoryStore, Table } from './table.ts'

export class Database extends MemoryStore {
  readonly pool = new pg.Pool({ connectionString:process.env.DATABASE_URL, max:10 })
  async open() {
    await this.pool.query('CREATE TABLE IF NOT EXISTS games(id text PRIMARY KEY, state jsonb NOT NULL)')
    const {rows} = await this.pool.query('SELECT state FROM games')
    for (const {state} of rows) {
      const table = Table.restore(state)
      this.attach(table)
      table.resume()
    }
    return this
  }
  private attach(table:Table) {
    super.add(table)
    table.save = async () => {
      // A failed commit must never expose an uncommitted game to another seat.
      try {
        await this.pool.query('INSERT INTO games VALUES ($1,$2) ON CONFLICT(id) DO UPDATE SET state=excluded.state',
          [table.id,table.constructorState()])
      } catch(error) {
        console.error('Game checkpoint failed', error)
        process.exit(1)
      }
    }
  }
  async add(table:Table) {
    this.attach(table)
    await table.save()
  }
  async close() {
    super.close()
    await Promise.all([...this.tables.values()].map(t=>t.drained()))
    await this.pool.end()
  }
}
