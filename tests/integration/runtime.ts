import pg from 'pg'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import WebSocket from 'ws'

export async function runtime(
  t: { after: (cleanup: () => Promise<void>) => void },
  env: Record<string, string> = {},
) {
  const schema = 'test_' + randomUUID().replaceAll('-', '')
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  await client.query('CREATE SCHEMA ' + schema)
  const url = new URL(process.env.DATABASE_URL!)
  url.searchParams.set('options', '-c search_path=' + schema)
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const port = (probe.address() as { port: number }).port
  await new Promise<void>((resolve) => probe.close(() => resolve()))
  const base = 'http://127.0.0.1:' + port
  let child: ReturnType<typeof spawn>
  async function start() {
    child = spawn(process.execPath, ['--import', 'tsx', 'src/start.ts'], {
      env: {
        ...process.env,
        TEST_MODE: '1',
        AI_MODEL: 'fake',
        DATABASE_URL: url.href,
        PORT: String(port),
        ...env,
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    })
    for (let n = 0; n < 200; n++) {
      if (child.exitCode !== null) throw Error('Server exited during startup')
      if (
        await fetch(base + '/health').then(
          (r) => r.ok,
          () => false,
        )
      )
        return
      await delay(50)
    }
    throw Error('Server startup timed out')
  }
  async function stop(signal: NodeJS.Signals = 'SIGTERM') {
    if (!child || child.exitCode !== null || child.signalCode) return
    const done = once(child, 'exit')
    child.kill(signal)
    await done
  }
  t.after(async () => {
    await stop()
    await client.query('DROP SCHEMA ' + schema + ' CASCADE')
    await client.end()
  })
  await start()
  const call = (path: string, body?: unknown, token?: string) =>
    fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: token ? { authorization: 'Bearer ' + token } : {},
      body: JSON.stringify(body),
    })
  async function peer(token: string) {
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws?token=' + token)
    const next = () =>
      once(ws, 'message').then(([raw]) => JSON.parse(raw.toString()))
    const state = await Promise.race([
      next(),
      once(ws, 'close').then(() => {
        throw Error('Seat closed before state')
      }),
    ])
    return {
      ws,
      state,
      next,
      send: (move: unknown) => ws.send(JSON.stringify(move)),
    }
  }
  return { base, databaseUrl: url.href, start, stop, call, peer }
}
