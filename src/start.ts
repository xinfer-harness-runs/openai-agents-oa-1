import { Database } from './db.ts'
import { createApp } from './server.ts'
if (!process.env.DATABASE_URL) throw Error('DATABASE_URL is required')
const db = await new Database().open()
const app = createApp(process.env.TEST_MODE === '1', db)
app.server.listen(Number(process.env.PORT ?? 3000))
process.once('SIGTERM', () => {
  app.drain()
  setTimeout(() => process.exit(1), 9000).unref()
  setTimeout(() => void app.close(), 300)
})
