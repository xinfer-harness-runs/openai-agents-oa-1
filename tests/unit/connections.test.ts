import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { heartbeat, sendSeat, reconnectDelay } from '../../src/connections.ts'

test('pongs keep quiet seats alive, dead and backed-up readers disconnect', (t) => {
  t.mock.timers.enable({
    apis: ['Date', 'setInterval', 'setTimeout'],
    now: 1000,
  })
  class Peer extends EventEmitter {
    pings = 0
    terminated = 0
    bufferedAmount = 0
    sent = ''
    readyState = 1
    ping() {
      this.pings++
    }
    terminate() {
      this.terminated++
    }
    send(data: string) {
      this.sent = data
    }
  }
  const ws = new Peer(),
    stop = heartbeat(ws)
  t.mock.timers.tick(30000)
  assert.equal(ws.pings, 1)
  t.mock.timers.tick(20) // The pong arrives between heartbeat ticks.
  ws.emit('pong')
  t.mock.timers.tick(29980)
  t.mock.timers.tick(30000)
  assert.equal(ws.terminated, 0)
  t.mock.timers.tick(20)
  assert.equal(ws.terminated, 1)
  stop()
  sendSeat(ws, { type: 'state' })
  assert.equal(ws.sent, '{"type":"state"}')
  ws.bufferedAmount = 2000000
  sendSeat(ws, { type: 'error' })
  assert.equal(ws.terminated, 2)
})
test('reconnection delays increase with jitter and stay bounded', () => {
  assert.ok(reconnectDelay(0, 0.5) < reconnectDelay(1, 0.5))
  assert.ok(reconnectDelay(3, 0) < reconnectDelay(3, 1))
  assert.ok(reconnectDelay(100, 1) <= 10000)
})
