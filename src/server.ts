import { VoiceRelay } from './voice.ts'
import { heartbeat, sendSeat } from './connections.ts'
import { lobbyRoute } from './lobby.ts'
import { Database } from './db.ts'
import {
  accountRoute,
  identity,
  emailEnabled,
  emails,
  siteKey,
  HttpError,
} from './accounts.ts'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { WebSocketServer } from 'ws'
import {
  MemoryStore,
  Table,
  validDeck,
  validOptions,
  type Store,
} from './table.ts'
export function createApp(
  testMode = process.env.TEST_MODE === '1',
  store: Store = new MemoryStore(),
) {
  const db = store instanceof Database ? store : null
  let draining = false
  const server = createServer(async (req, res) => {
    function json(code: number, body: unknown = {}) {
      res.writeHead(code, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    const path = new URL(req.url ?? '/', 'http://localhost').pathname
    try {
      if (draining) return json(503, { ok: false })
      if (path.startsWith('/test/') && !testMode) return json(404)
      if (req.method === 'GET') {
        if (path === '/api/config')
          return json(200, { email: emailEnabled(), siteKey: siteKey() })
        if (path === '/test/emails' && process.env.EMAIL_PROVIDER === 'test')
          return json(
            200,
            emails(
              new URL(req.url!, 'http://localhost').searchParams.get('to') ??
                '',
            ),
          )
        if (db && path.startsWith('/api/users/')) {
          await identity(db, req.headers.authorization)
          const { rows } = await db.pool.query(
            'SELECT id AS "userId",name AS "displayName",rating FROM accounts WHERE id=$1',
            [path.split('/').pop()],
          )
          return json(rows.length ? 200 : 404, rows[0])
        }
        if (db && path.startsWith('/api/')) {
          const result = await lobbyRoute(
            db,
            'GET',
            path,
            {},
            await identity(db, req.headers.authorization),
            '',
          )
          return json(result.status, result.data)
        }
        if (path === '/health') return json(200, { ok: true })
        const file =
          path === '/app.js'
            ? 'app.js'
            : path === '/app.css'
              ? 'app.css'
              : /^\/(?:about|signin|signup|forgot-password|(?:play|tables)\/[^/]+)?$/.test(
                    path,
                  )
                ? 'index.html'
                : null
        if (!file) return json(404)
        const data = await readFile('dist/' + file)
        res.writeHead(200, {
          'content-type':
            file === 'app.js'
              ? 'text/javascript'
              : file === 'app.css'
                ? 'text/css'
                : 'text/html; charset=utf-8',
        })
        return res.end(data)
      }
      if (req.method !== 'POST') return json(404)
      let text = ''
      for await (const chunk of req) {
        text += chunk
        if (text.length > 16384) return json(413)
      }
      const body = JSON.parse(text || '{}')
      if (
        db &&
        [
          '/api/signup',
          '/api/signin',
          '/api/signup/confirm',
          '/api/password/forgot',
          '/api/password/reset',
        ].includes(path)
      ) {
        const result = await accountRoute(db, path, body)
        return json(result.status, result.data)
      }
      if (path === '/api/practice') {
        if (!db) return json(401)
        const user = await identity(db, req.headers.authorization)
        const table = new Table(
          { seats: [{ userId: user.id }, 'bot', 'bot', 'bot'] },
          false,
          user.name,
        )
        await store.add(table)
        await table.start()
        return json(201, { tableId: table.id, seatToken: table.tokens[0] })
      }
      if (db && path.startsWith('/api/')) {
        const result = await lobbyRoute(
          db,
          'POST',
          path,
          body,
          await identity(db, req.headers.authorization),
          'http://' + req.headers.host,
        )
        return json(result.status, result.data)
      }
      if (path === '/test/tables') {
        if (!validOptions(body)) return json(400)
        const ids = body.seats
          .filter((s: unknown) => typeof s === 'object')
          .map((s: { userId: string }) => s.userId)
        if (
          ids.length &&
          (!db ||
            (
              await db.pool.query(
                'SELECT id FROM accounts WHERE id=ANY($1) AND confirmed',
                [ids],
              )
            ).rowCount !== ids.length)
        )
          return json(400)
        const table = new Table(body, true)
        await store.add(table)
        return json(201, {
          tableId: table.id,
          matchId: table.matchId,
          seatTokens: table.tokens,
        })
      }
      const route = path.match(/^\/test\/tables\/([^/]+)\/(start|deck)$/)
      const table = route && store.get(route[1])
      if (!route || !table) return json(404)
      if (route[2] === 'deck') {
        if (!validDeck(body.deck)) return json(400)
        await table.run(async () => {
          table.nextDeck = body.deck
          await table.save()
        })
      } else {
        if (!['waiting', 'handOver'].includes(table.game.phase))
          return json(409)
        await table.start()
      }
      json(200)
    } catch (error) {
      json(
        error instanceof HttpError
          ? error.status
          : error instanceof SyntaxError
            ? 400
            : 500,
      )
    }
  })
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 16384,
  })
  const voice = new VoiceRelay()
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    const url = new URL(req.url!, 'http://localhost')
    const room = url.pathname.match(/^\/voice\/([^/]+)$/)
    if (room && !draining)
      void voice.upgrade(db, room[1], url.searchParams.get('token'), req, socket, head)
    else if (url.pathname === '/ws')
      sockets.handleUpgrade(req, socket, head, (ws) => sockets.emit('connection', ws, req))
    else socket.destroy()
  })
  sockets.on('connection', (ws, req) => {
    const token = new URL(req.url!, 'http://localhost').searchParams.get(
      'token',
    )
    const seat = token && store.seat(token)
    if (!seat) return ws.close(1008, 'Unknown seat')
    if (draining) return ws.close(1012, 'Restarting')
    const stop = heartbeat(ws)
    let off: (() => void) | undefined
    void seat.table.run(async () => {
      if (ws.readyState === 1)
        off = seat.table.subscribe(seat.seat, (state) => sendSeat(ws, state))
    })
    ws.on('close', () => {
      stop()
      off?.()
    })
    ws.on('error', () => ws.terminate())
    ws.on('message', async (data) => {
      const code = await seat.table.receive(seat.seat, data.toString())
      if (code) sendSeat(ws, { type: 'error', code, message: code })
    })
  })
  return {
    server,
    drain() {
      draining = true
    },
    async close() {
      draining = true
      for (const ws of sockets.clients) ws.terminate()
      sockets.close()
      voice.close()
      await store.close()
      server.close()
      server.closeAllConnections()
    },
  }
}
