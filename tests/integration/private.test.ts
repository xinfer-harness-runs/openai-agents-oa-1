import WebSocket from 'ws'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { runtime } from './runtime.ts'
import { suggest } from '../../src/table.ts'

async function register(
  app: Awaited<ReturnType<typeof runtime>>,
  name: string,
  confirm = false,
) {
  const email = randomUUID() + '@example.org',
    credentials = { email, password: 'play-guandan', displayName: name }
  await app.call('/api/signup', credentials)
  if (confirm) {
    const [mail] = await (await app.call('/test/emails?to=' + email)).json()
    await app.call('/api/signup/confirm', {
      email,
      code: mail.text.match(/\d{6}/)[0],
    })
  }
  return {
    ...(await (await app.call('/api/signin', credentials)).json()),
    email,
  }
}
test('private seats, invitation limit and match membership survive restart', async (t) => {
  const app = await runtime(t, { EMAIL_PROVIDER: 'test' })
  const host = await register(app, 'Host', true),
    guest = await register(app, 'Guest', true)
  const table = await (
    await app.call('/api/tables', { private: true }, host.token)
  ).json()
  assert.ok(table.seatToken)
  const path = '/api/tables/' + table.tableId
  const post = (suffix: string, body = {}, token = host.token) =>
    app.call(path + suffix, body, token)
  assert.equal((await post('/join', {}, guest.token)).status, 403)
  assert.equal(
    (await post('/invite', { email: guest.email }, guest.token)).status,
    403,
  )
  for (let i = 0; i < 16; i++)
    assert.equal((await post('/invite', { email: guest.email })).status, 200)
  await app.stop('SIGKILL')
  await app.start()
  assert.equal((await post('/invite', { email: guest.email })).status, 429)
  const mail = await (await app.call('/test/emails?to=' + guest.email)).json()
  assert.equal(mail.length, 0) // test-provider mail is in memory
  const invites = () =>
    app.call('/api/invitations', undefined, guest.token).then((r) => r.json())
  assert.equal((await invites())[0].creatorName, 'Host')
  const joined = await (await post('/join', {}, guest.token)).json()
  assert.equal(joined.seat, 1)
  assert.deepEqual(await (await post('/join', {}, guest.token)).json(), joined)
  assert.equal((await post('/start')).status, 409)
  assert.equal((await post('/seats/2/ai', { kind: 'bot' })).status, 200)
  assert.equal((await post('/seats/3/ai', { kind: 'model' })).status, 200)
  const { matchId } = await (await post('/start')).json()
  const match = await (
    await app.call('/api/matches/' + matchId, undefined, host.token)
  ).json()
  assert.equal(match.rated, false)
  assert.deepEqual(
    match.seats.map((s: any) => s.kind),
    ['user', 'user', 'bot', 'model'],
  )
  assert.deepEqual(await invites(), [])
  const peer = await app.peer(joined.seatToken)
  assert.equal(peer.state.matchId, matchId)
  peer.ws.close()
})
test('a four-account match commits each Elo change with its final play', async (t) => {
  const app = await runtime(t)
  const users = await Promise.all(
    [0, 1, 2, 3].map((i) => register(app, 'Seat ' + i)),
  )
  const game = await (
    await app.call('/test/tables', {
      seats: users.map(({ userId }) => ({ userId })),
      levels: ['A', 'A'],
    })
  ).json()
  assert.ok(game.tableId)
  let state
  const players = await Promise.all(
    game.seatTokens.map((tok: string) => app.peer(tok)),
  )
  for (let hand = 0; hand < 12; hand++) {
    const start = players[0].next()
    await app.call('/test/tables/' + game.tableId + '/start', {})
    state = await start
    while (!['matchOver', 'handOver'].includes(state.phase)) {
      const seat = state.pending[0]
      const p = players[seat]
      // Reconnect for the current private hand of the pending seat.
      const active = await app.peer(game.seatTokens[seat])
      const next = p.next()
      active.send(suggest(active.state))
      state = await next
      active.ws.close()
      assert.equal(state.type, 'state')
    }
    if (state.phase === 'matchOver') break
  }
  assert.equal(state.phase, 'matchOver')
  await app.stop('SIGKILL')
  await app.start()
  const match = await (
    await app.call('/api/matches/' + game.matchId, undefined, users[0].token)
  ).json()
  assert.equal(match.status, 'finished')
  assert.equal(match.rated, true)
  assert.deepEqual(
    match.ratingChanges.map((c: any) => c.after).sort(),
    [1484, 1484, 1516, 1516],
  )
  for (const change of match.ratingChanges) {
    const user = await (
      await app.call('/api/users/' + change.userId, undefined, users[0].token)
    ).json()
    assert.equal(user.rating, change.after)
  }
})

test('private tables retain the creator’s voice choice after restart', async (t) => {
  const app = await runtime(t)
  const host = await register(app, 'Host')
  for (const setting of [undefined, false]) {
    const response = await app.call('/api/tables', { private: true, roomVoice: setting }, host.token)
    assert.equal(response.status, 201)
    const { tableId } = await response.json()
    await app.stop()
    await app.start()
    const lobby = await (await app.call('/api/tables/' + tableId, undefined, host.token)).json()
    assert.equal(lobby.roomVoice, setting ?? true)
  }
})

test('voice relay admits only room members and delivers binary audio to other seats', async (t) => {
  const app = await runtime(t)
  const host = await register(app, 'Host'), guest = await register(app, 'Guest')
  const create = async (roomVoice: boolean) =>
    (await app.call('/api/tables', { private: true, roomVoice }, host.token)).json()
  const room = await create(true), other = await create(true), quiet = await create(false)
  const path = '/api/tables/' + room.tableId
  await app.call(path + '/invite', { email: guest.email }, host.token)
  const joined = await (await app.call(path + '/join', {}, guest.token)).json()
  const connect = async (id: string, token: string) => {
    const ws = new WebSocket(app.base.replace('http', 'ws') + '/voice/' + id + '?token=' + token)
    await once(ws, 'open')
    return ws
  }
  await assert.rejects(connect(room.tableId, other.seatToken))
  await assert.rejects(connect(quiet.tableId, quiet.seatToken))
  const sockets = await Promise.all([connect(room.tableId, room.seatToken),
    connect(room.tableId, joined.seatToken), connect(other.tableId, other.seatToken)])
  try {
    const [a, b, outsider] = sockets
    let stray = 0
    for (const ws of [a, outsider]) ws.on('message', () => stray++)
    const receive = once(b, 'message', { signal: AbortSignal.timeout(2000) })
    a.send(Buffer.from([51, 52]))
    const [data, binary] = await receive
    assert.equal(binary, true)
    assert.deepEqual([...data], [0, 51, 52])
    await delay(40)
    assert.equal(stray, 0)
  } finally {
    sockets.forEach((ws) => ws.terminate())
  }
})
