import test from 'node:test'
import assert from 'node:assert/strict'
import { runtime } from './runtime.ts'

test('killing the server after a broadcast retains the accepted play and restarts the clock', async (t) => {
  const app = await runtime(t)
  const table = await (
    await app.call('/test/tables', {
      seats: Array(4).fill('open'),
      firstLeader: 0,
    })
  ).json()
  await app.call('/test/tables/' + table.tableId + '/start', {})
  const player = await app.peer(table.seatTokens[0])
  player.send({ type: 'play', cards: [player.state.hand[0]] })
  const accepted = await player.next()
  await app.stop('SIGKILL')
  await app.start()
  const restored = await app.peer(table.seatTokens[0])
  assert.deepEqual(restored.state.hand, accepted.hand)
  assert.deepEqual(restored.state.trick, accepted.trick)
  assert.equal(restored.state.turn, 1)
  assert.ok(restored.state.deadline > Date.now() + 28000)
  restored.ws.close()
})

test('last automatic pass remains visible on reconnect after a restart', async (t) => {
  const app = await runtime(t)
  const game = await (
    await app.call('/test/tables', {
      seats: Array(4).fill('open'),
      firstLeader: 0,
      clockSeconds: 0.4,
    })
  ).json()
  await app.call('/test/tables/' + game.tableId + '/start', {})
  const leader = await app.peer(game.seatTokens[0])
  leader.send({ type: 'play', cards: [leader.state.hand[0]] })
  await leader.next()
  const expired = await leader.next()
  assert.deepEqual(expired.timeout, { seat: 1, action: 'pass' })
  await app.stop('SIGKILL')
  await app.start()
  const restored = await app.peer(game.seatTokens[0])
  assert.deepEqual(restored.state.timeout, expired.timeout)
  assert.equal(restored.state.turn, 2)
  restored.ws.close()
})

test('health stays available with 503 while SIGTERM drains a pending commit', async (t) => {
  const app = await runtime(t)
  const { Client } = await import('pg')
  const db = new Client({ connectionString: app.databaseUrl })
  await db.connect()
  try {
    const game = await (
      await app.call('/test/tables', {
        seats: Array(4).fill('open'),
        firstLeader: 0,
      })
    ).json()
    await app.call('/test/tables/' + game.tableId + '/start', {})
    const leader = await app.peer(game.seatTokens[0])
    await db.query('BEGIN')
    await db.query('SELECT id FROM games WHERE id=$1 FOR UPDATE', [
      game.tableId,
    ])
    leader.send({ type: 'play', cards: [leader.state.hand[0]] })
    const delay = (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms))
    // Wait until the accepted command is blocked on our row lock.
    for (let i = 0; i < 100; i++) {
      const { rowCount } = await db.query(
        "SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE 'INSERT INTO games%'",
      )
      if (rowCount) break
      await db.query('SELECT pg_stat_clear_snapshot()')
      await delay(10)
    }
    const stopped = app.stop()
    await delay(450)
    assert.equal((await app.call('/health')).status, 503)
    await db.query('COMMIT')
    await stopped
    await app.start()
    const restored = await app.peer(game.seatTokens[0])
    assert.equal(restored.state.hand.length, 26)
    restored.ws.close()
  } finally {
    await db.end()
  }
})
