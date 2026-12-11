import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { emailEnabled, fail, human, normalize, sendMail } from './accounts.ts'
import { Database } from './db.ts'
import { Table, type Options } from './table.ts'

export const lobbySchema = `
  CREATE TABLE IF NOT EXISTS lobbies(id text PRIMARY KEY, owner text REFERENCES accounts, seats jsonb NOT NULL, match text);
  ALTER TABLE lobbies ADD COLUMN IF NOT EXISTS room_voice boolean NOT NULL DEFAULT false;
  CREATE TABLE IF NOT EXISTS invitations(lobby text REFERENCES lobbies, account text REFERENCES accounts,
    sent timestamptz DEFAULT now(), PRIMARY KEY(lobby,account));
  CREATE TABLE IF NOT EXISTS invitation_mail(sender text REFERENCES accounts,sent timestamptz DEFAULT now());
  ALTER TABLE games ADD COLUMN IF NOT EXISTS changes jsonb;
  CREATE UNIQUE INDEX IF NOT EXISTS match_id ON games((state->>'matchId'));
`
type Seat = {
  kind: 'user' | 'bot' | 'model'
  userId: string | null
  name?: string
  token?: string
}
const player = (user: { id: string; name: string }): Seat => ({
  kind: 'user',
  userId: user.id,
  name: user.name,
  token: randomUUID(),
})
export function membership(seats: Options['seats']) {
  return seats.map((s) =>
    typeof s === 'object'
      ? { kind: 'user', userId: s.userId }
      : { kind: s === 'open' ? 'user' : s, userId: null },
  )
}
export async function settle(c: PoolClient, table: Table) {
  const members = membership(table.constructorState().options.seats)
  if (!members.every((m) => m.userId)) return
  const claim = await c.query(
    "UPDATE games SET changes='[]' WHERE id=$1 AND changes IS NULL",
    [table.id],
  )
  if (!claim.rowCount) return
  const { rows } = await c.query(
    'SELECT id,rating FROM accounts WHERE id=ANY($1) ORDER BY id FOR UPDATE',
    [members.map((m) => m.userId)],
  )
  const ratings = members.map(
    (m) => rows.find((u) => u.id === m.userId).rating as number,
  )
  const winner = table.game.winner!,
    loser = 1 - winner
  const difference =
    (ratings[loser] +
      ratings[loser + 2] -
      ratings[winner] -
      ratings[winner + 2]) /
    2
  const delta = Math.round(32 * (1 - 1 / (1 + 10 ** (difference / 400))))
  const changes = members.map(({ userId }, i) => ({
    userId,
    before: ratings[i],
    after: ratings[i] + (i % 2 === winner ? delta : -delta),
  }))
  for (const { after, userId } of changes)
    await c.query('UPDATE accounts SET rating=$1 WHERE id=$2', [after, userId])
  await c.query('UPDATE games SET changes=$2 WHERE id=$1', [
    table.id,
    JSON.stringify(changes),
  ])
}
export async function lobbyRoute(
  db: Database,
  method: string,
  path: string,
  b: Record<string, any>,
  user: { id: string; name: string },
  origin: string,
) {
  if (path === '/api/tables' && method === 'POST') {
    if (b.private !== true || (b.roomVoice !== undefined && typeof b.roomVoice !== 'boolean')) fail(400)
    const tableId = randomUUID(),
      seat = player(user)
    await db.pool.query(
      'INSERT INTO lobbies(id,owner,seats,room_voice) VALUES($1,$2,$3,$4)',
      [tableId, user.id, JSON.stringify([seat, null, null, null]), b.roomVoice ?? true],
    )
    return { status: 201, data: { tableId, seat: 0, seatToken: seat.token } }
  }
  if (path === '/api/invitations' && method === 'GET') {
    const { rows } = await db.pool.query(
      `SELECT l.id AS "tableId",a.id AS "creatorId",a.name AS "creatorName" FROM invitations i
      JOIN lobbies l ON i.lobby=l.id JOIN accounts a ON l.owner=a.id WHERE i.account=$1 AND l.match IS NULL ORDER BY i.sent DESC`,
      [user.id],
    )
    return { status: 200, data: rows }
  }
  const match = path.match(/^\/api\/matches\/([^/]+)$/)
  if (match && method === 'GET') {
    const {
      rows: [row],
    } = await db.pool.query(
      "SELECT state,changes FROM games WHERE state->>'matchId'=$1",
      [match[1]],
    )
    if (!row) fail(404)
    const { state } = row,
      seats = membership(state.options.seats)
    return {
      status: 200,
      data: {
        tableId: state.id,
        matchId: state.matchId,
        seats,
        winner: state.game.winner,
        rated: seats.every((s) => s.userId),
        status: state.game.winner === null ? 'playing' : 'finished',
        ratingChanges: row.changes ?? [],
      },
    }
  }
  const route = path.match(
    /^\/api\/tables\/([^/]+)(?:\/(invite|join|start|seats\/([0-3])\/ai))?$/,
  )
  if (!route) fail(404)
  const [, id, action, index] = route
  if (action === 'invite' && emailEnabled()) await human(b.turnstileToken)
  let started: Table | undefined
  const data = await db.transaction(async (c) => {
    const {
      rows: [lobby],
    } = await c.query('SELECT * FROM lobbies WHERE id=$1 FOR UPDATE', [id])
    if (!lobby) fail(404)
    const seats: (Seat | null)[] = lobby.seats
    const mine = seats.findIndex((s) => s?.userId === user.id)
    if (
      (!action && method === 'GET') ||
      (action === 'join' && method === 'POST')
    ) {
      if (
        mine < 0 &&
        !(
          await c.query(
            'SELECT 1 FROM invitations WHERE lobby=$1 AND account=$2',
            [id, user.id],
          )
        ).rowCount
      )
        fail(403)
      if (!action)
        return {
          owner: lobby.owner === user.id,
          roomVoice: lobby.room_voice,
          seat: mine,
          seatToken: seats[mine]?.token,
          matchId: lobby.match,
          seats: seats.map((s) => s && { kind: s.kind, name: s.name }),
        }
      if (mine >= 0) return { seat: mine, seatToken: seats[mine]!.token }
      const seat = seats.indexOf(null)
      if (seat < 0 || lobby.match) fail(409)
      seats[seat] = player(user)
      await c.query('UPDATE lobbies SET seats=$2 WHERE id=$1', [
        id,
        JSON.stringify(seats),
      ])
      return { seat, seatToken: seats[seat]!.token }
    }
    if (method !== 'POST') fail(404)
    if (lobby.owner !== user.id) fail(403)
    if (lobby.match) fail(409)
    if (action === 'invite') {
      const email = normalize(b.email)
      if (emailEnabled()) {
        await c.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [
          user.id,
        ])
        const {
          rows: [{ count }],
        } = await c.query(
          "SELECT count(*) FROM invitation_mail WHERE sender=$1 AND sent>now()-interval '60 minutes'",
          [user.id],
        )
        if (Number(count) >= 16) fail(429)
      }
      const {
        rows: [guest],
      } = await c.query(
        'SELECT id FROM accounts WHERE email=$1 AND confirmed',
        [email],
      )
      if (!guest) fail(404)
      await c.query(
        'INSERT INTO invitations(lobby,account) VALUES($1,$2) ON CONFLICT(lobby,account) DO UPDATE SET sent=now()',
        [id, guest.id],
      )
      if (emailEnabled()) {
        await sendMail({
          to: email,
          subject: 'Guandan table invitation',
          text:
            user.name +
            ' invited you to play Guandan. ' +
            origin +
            '/tables/' +
            id,
        })
        await c.query('INSERT INTO invitation_mail(sender) VALUES($1)', [
          user.id,
        ])
      }
    } else if (index !== undefined) {
      if (!['bot', 'model'].includes(b.kind)) fail(400)
      if (seats[+index]) fail(409)
      seats[+index] = { kind: b.kind, userId: null }
      await c.query('UPDATE lobbies SET seats=$2 WHERE id=$1', [
        id,
        JSON.stringify(seats),
      ])
    } else if (action === 'start') {
      if (seats.includes(null)) fail(409)
      const table = new Table(
        {
          roomVoice: lobby.room_voice,
          seats: seats.map((s) =>
            s!.userId ? { userId: s!.userId } : (s!.kind as 'model' | 'bot'),
          ),
        },
        false,
        user.name,
      )
      table.id = id
      table.tokens = seats.map((s) => s!.token ?? null)
      await table.start()
      table.close() // Activate timers only after committing the match and lobby together.
      started = Table.restore(table.constructorState())
      await db.checkpoint(c, started)
      await c.query('UPDATE lobbies SET match=$2 WHERE id=$1', [
        id,
        started.matchId,
      ])
      return { matchId: started.matchId }
    } else fail(404)
    return {}
  })
  if (started) db.activate(started)
  return { status: 200, data }
}
