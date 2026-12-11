import { runtime } from './runtime.ts'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import WebSocket from 'ws'
import { createApp } from '../../src/server.ts'
import { MemoryStore, type Snapshot } from '../../src/table.ts'
import { deck } from '../../src/rules/cards.ts'
async function server(t: any, testMode = true) {
  const store = new MemoryStore()
  const app = createApp(testMode, store)
  app.server.listen(0, '127.0.0.1')
  await once(app.server, 'listening')
  t.after(() => app.close())
  const base = 'http://127.0.0.1:' + app.server.address().port
  const post = (path: string, body = {}) =>
    fetch(base + path, { method: 'POST', body: JSON.stringify(body) })
  const create = async (opts = {}) =>
    (
      await post('/test/tables', {
        seats: Array(4).fill('open'),
        firstLeader: 0,
        ...opts,
      })
    ).json()
  async function connect(token: string) {
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws?token=' + token)
    const messages: any[] = [],
      waiters: ((s: any) => void)[] = []
    ws.on('message', (raw) => {
      const state = JSON.parse(raw.toString())
      const waiter = waiters.shift()
      if (waiter) waiter(state)
      else messages.push(state)
    })
    const next = () =>
      messages.length
        ? Promise.resolve(messages.shift())
        : new Promise<any>((resolve) => waiters.push(resolve))
    return { ws, next, send: (msg: any) => ws.send(JSON.stringify(msg)) }
  }
  return { base, post, create, connect, store }
}
test(
  'two live tables, private snapshots, validation order and reconnect',
  { timeout: 8000 },
  async (t) => {
    const { base, post, create, connect } = await server(t)
    assert.deepEqual(await (await fetch(base + '/health')).json(), { ok: true })
    const [a, b] = await Promise.all([create({ deck: deck() }), create()])
    const [p, q, r] = await Promise.all([
      connect(a.seatTokens[0]),
      connect(a.seatTokens[1]),
      connect(b.seatTokens[0]),
    ])
    for (const peer of [p, q, r])
      assert.equal((await peer.next()).phase, 'waiting')
    for (const tbl of [a, b])
      assert.equal(
        (await post('/test/tables/' + tbl.tableId + '/start')).status,
        200,
      )
    const s = await p.next()
    assert.equal(s.hand.length, 27)
    assert.equal((await r.next()).tableId, b.tableId)
    await q.next()
    p.ws.send('{')
    assert.equal((await p.next()).code, 'badMessage')
    q.send({ type: 'play', cards: ['?'] })
    assert.equal((await q.next()).code, 'notYourTurn')
    p.send({ type: 'play', cards: ['?'] })
    assert.equal((await p.next()).code, 'badCards')
    p.send({ type: 'pass' })
    assert.equal((await p.next()).code, 'illegal')
    p.send({ type: 'play', cards: [s.hand[0]] })
    assert.equal((await p.next()).turn, 1)
    const other = await q.next()
    assert.equal(other.cardsLeft[0], 26)
    assert.ok(!('hands' in other))
    p.ws.close()
    const re = await connect(a.seatTokens[0])
    assert.equal((await re.next()).hand.length, 26)
    const unknown = new WebSocket(base.replace('http', 'ws') + '/ws?token=bad')
    await once(unknown, 'close')
  },
)
test(
  'leader waits on expiry, follower automatically passes',
  { timeout: 5000 },
  async (t) => {
    const { post, create, connect } = await server(t)
    const a = await create({ clockSeconds: 0.12 })
    const p = await connect(a.seatTokens[0])
    await p.next()
    await post('/test/tables/' + a.tableId + '/start')
    const start = await p.next()
    assert.deepEqual((await p.next()).timeout, { seat: 0, action: 'wait' })
    p.send({ type: 'play', cards: [start.hand[0]] })
    assert.equal((await p.next()).timeout, null)
    assert.deepEqual((await p.next()).timeout, { seat: 1, action: 'pass' })
  },
)
test(
  'four bots play full match through successive requested deals',
  { timeout: 30000 },
  async (t) => {
    const { post, create, store } = await server(t)
    const a = await create({ seats: Array(4).fill('bot'), botDelayMs: 0 })
    assert.deepEqual(a.seatTokens, [null, null, null, null])
    const path = '/test/tables/' + a.tableId,
      table = store.get(a.tableId)!
    let winner: number | null = null
    for (let n = 0; n < 64 && winner === null; n++) {
      const cards = deck(),
        offset = n % cards.length
      assert.equal(
        (
          await post(path + '/deck', {
            deck: [...cards.slice(offset), ...cards.slice(0, offset)],
          })
        ).status,
        200,
      )
      assert.equal((await post(path + '/start')).status, 200)
      let unsubscribe: () => void = () => {}
      const end = await new Promise<Snapshot>((resolve) => {
        unsubscribe = table.subscribe(0, (s) => {
          if (s.phase === 'handOver' || s.phase === 'matchOver') resolve(s)
        })
      })
      unsubscribe()
      assert.equal(new Set(end.finished).size, 4)
      winner = end.winner
      if (winner !== null) {
        assert.equal(end.handLevel, 'A')
        assert.equal(end.phase, 'matchOver')
      }
    }
    assert.notEqual(winner, null)
    assert.equal((await post(path + '/start')).status, 409)
  },
)
test('public table starts with three bots and test paths require test mode', async (t) => {
  const { base, call, peer } = await runtime(t, { TEST_MODE: '0' })
  assert.equal((await call('/test/tables', {})).status, 404)
  const credentials = {
    email: randomUUID() + '@test.org',
    password: 'practice-test',
    displayName: 'Lin',
  }
  await call('/api/signup', credentials)
  const { token } = await (await call('/api/signin', credentials)).json()
  const a = await (await call('/api/practice', {}, token)).json()
  const p = await peer(a.seatToken)
  const s = p.state
  p.ws.close()
  assert.equal(s.names[0], 'Lin')
  assert.equal(s.phase, 'play')
  assert.equal(s.seat, 0)
  assert.equal((await fetch(base + '/missing')).status, 404)
})

test('a server with an isolated rules store also refuses guest creation', async (t) => {
  const { post } = await server(t)
  assert.equal((await post('/api/practice', {})).status, 401)
})
