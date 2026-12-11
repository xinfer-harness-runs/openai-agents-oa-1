import test from 'node:test'
import assert from 'node:assert/strict'
import { runtime } from './runtime.ts'

test('killing the server after a broadcast retains the accepted play and restarts the clock', async t=>{
  const app = await runtime(t)
  const table = await (await app.call('/test/tables',{seats:Array(4).fill('open'),firstLeader:0})).json()
  await app.call('/test/tables/'+table.tableId+'/start',{})
  const player = await app.peer(table.seatTokens[0])
  player.send({type:'play', cards:[player.state.hand[0]]})
  const accepted = await player.next()
  await app.stop('SIGKILL')
  await app.start()
  const restored = await app.peer(table.seatTokens[0])
  assert.deepEqual(restored.state.hand,accepted.hand)
  assert.deepEqual(restored.state.trick,accepted.trick)
  assert.equal(restored.state.turn,1)
  assert.ok(restored.state.deadline > Date.now()+28000)
  restored.ws.close()
})

test('last automatic pass remains visible on reconnect after a restart',async t=>{
  const app=await runtime(t)
  const game=await (await app.call('/test/tables',{seats:Array(4).fill('open'),firstLeader:0,clockSeconds:0.4})).json()
  await app.call('/test/tables/'+game.tableId+'/start',{})
  const leader=await app.peer(game.seatTokens[0])
  leader.send({type:'play',cards:[leader.state.hand[0]]})
  await leader.next()
  const expired=await leader.next()
  assert.deepEqual(expired.timeout,{seat:1,action:'pass'})
  await app.stop('SIGKILL');await app.start()
  const restored=await app.peer(game.seatTokens[0])
  assert.deepEqual(restored.state.timeout,expired.timeout)
  assert.equal(restored.state.turn,2)
  restored.ws.close()
})
