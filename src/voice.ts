import { WebSocketServer, type WebSocket } from 'ws'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import type { Database } from './db.ts'
import { heartbeat } from './connections.ts'

/** Authenticate once at upgrade. Only the live sockets hold audio. */
export class VoiceRelay {
  private server = new WebSocketServer({ noServer: true, maxPayload: 240 })
  private rooms = new Map<string, Map<WebSocket, number>>()
  private closed = false

  async upgrade(db: Database | null, id: string, token: string | null,
    req: IncomingMessage, socket: Duplex, head: Buffer) {
    try {
      const result = db && token && await db.pool.query(
        'SELECT seats FROM lobbies WHERE id=$1 AND room_voice', [id],
      )
      const seats = result && result.rows[0]?.seats
      const seat = seats ? seats.findIndex((s: {kind: string; token?: string} | null) =>
        s?.kind === 'user' && s.token === token) : -1
      if (seat < 0 || this.closed) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
        return
      }
      this.server.handleUpgrade(req, socket, head, (ws) => this.join(id, seat, ws))
    } catch {
      socket.destroy()
    }
  }

  private join(id: string, seat: number, ws: WebSocket) {
    const room = this.rooms.get(id) ?? new Map<WebSocket, number>()
    this.rooms.set(id, room)
    room.set(ws, seat)
    const stop = heartbeat(ws)
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      stop()
      room.delete(ws)
      if (!room.size) this.rooms.delete(id)
    })
    ws.on('message', (data, binary) => {
      if (!binary || !Buffer.isBuffer(data) || !data.length) return ws.close(1003)
      const packet = Buffer.concat([Buffer.from([seat]), data])
      for (const [peer, other] of room) {
        if (other !== seat && peer.readyState === 1 && peer.bufferedAmount < 4096)
          peer.send(packet)
      }
    })
  }

  close() {
    this.closed = true
    for (const ws of this.server.clients) ws.terminate()
    this.server.close()
  }
}
