import type WebSocket from 'ws'

export function heartbeat(
  ws: Pick<WebSocket, 'on' | 'off' | 'ping' | 'terminate'>,
) {
  let expiry = setTimeout(() => ws.terminate(), 60000)
  const pong = () => {
    clearTimeout(expiry)
    expiry = setTimeout(() => ws.terminate(), 60000)
  }
  ws.on('pong', pong)
  const timer = setInterval(() => ws.ping(), 30000)
  return () => {
    clearTimeout(expiry)
    clearInterval(timer)
    ws.off('pong', pong)
  }
}
export function sendSeat(
  ws: Pick<WebSocket, 'bufferedAmount' | 'readyState' | 'send' | 'terminate'>,
  message: unknown,
) {
  if (ws.readyState !== 1) return
  if (ws.bufferedAmount > 256 * 1024) ws.terminate()
  else ws.send(JSON.stringify(message))
}
export function reconnectDelay(attempt: number, random = Math.random()) {
  return Math.min(5000, 300 * 2 ** Math.min(attempt, 5)) * (1 + random)
}
