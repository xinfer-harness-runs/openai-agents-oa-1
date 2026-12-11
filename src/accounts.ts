import {
  randomBytes,
  randomInt,
  randomUUID,
  scrypt,
  timingSafeEqual,
  createHash,
} from 'node:crypto'
import { promisify } from 'node:util'
import type { PoolClient } from 'pg'
import nodemailer from 'nodemailer'
import type { Database } from './db.ts'

export class HttpError extends Error {
  constructor(readonly status: number) {
    super('Request failed')
  }
}
export function fail(status: number): never {
  throw new HttpError(status)
}
const derive = promisify(scrypt)
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
async function passwordHash(
  password: string,
  salt = randomBytes(16).toString('hex'),
) {
  const hash = (await derive(password, salt, 32)) as Buffer
  return salt + '.' + hash.toString('hex')
}
export const normalize = (email: unknown) =>
  typeof email === 'string' ? email.trim().toLowerCase() : ''
export const emailEnabled = () =>
  ['test', 'smtp'].includes(process.env.EMAIL_PROVIDER ?? '')
export const siteKey = () =>
  (process.env.TURNSTILE_SECRET_KEY && process.env.TURNSTILE_SITE_KEY) || ''
export async function human(token: unknown) {
  if (!siteKey()) return
  if (typeof token !== 'string' || !token) fail(403)
  const result = await fetch(
    'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    {
      method: 'POST',
      body: new URLSearchParams({
        secret: process.env.TURNSTILE_SECRET_KEY!,
        response: token,
      }),
      signal: AbortSignal.timeout(5000),
    },
  )
    .then((r) => r.json())
    .catch(() => null)
  if (result?.success !== true) fail(403)
}
type Mail = { to: string; subject: string; text: string }
const outbox: Mail[] = []
export const emails = (to: string) => outbox.filter((m) => m.to === to)
export async function sendMail(message: Mail) {
  if (process.env.EMAIL_PROVIDER === 'test') outbox.push(message)
  else
    await nodemailer
      .createTransport(process.env.SMTP_URL!)
      .sendMail({ ...message, from: process.env.EMAIL_FROM })
}
export const accountsSchema = `
  CREATE TABLE IF NOT EXISTS accounts(id text PRIMARY KEY, email text UNIQUE NOT NULL, name text NOT NULL,
    password text NOT NULL, confirmed boolean NOT NULL, rating integer NOT NULL DEFAULT 1500);
  CREATE TABLE IF NOT EXISTS sessions(secret text PRIMARY KEY, account text REFERENCES accounts);
  CREATE TABLE IF NOT EXISTS codes(account text REFERENCES accounts, purpose text, secret text, expires timestamptz,
    tries int NOT NULL DEFAULT 0, PRIMARY KEY(account,purpose));
`
async function issueCode(
  c: PoolClient,
  id: string,
  email: string,
  purpose: string,
) {
  const code = String(randomInt(1000000)).padStart(6, '0')
  await c.query(
    `INSERT INTO codes VALUES($1,$2,$3,now()+interval '10 minutes',0)
    ON CONFLICT(account,purpose) DO UPDATE SET secret=excluded.secret,expires=excluded.expires,tries=0`,
    [id, purpose, digest(code)],
  )
  await sendMail({
    to: email,
    subject: 'Guandan verification code',
    text: 'Your verification code is ' + code + '. It expires in ten minutes.',
  })
}
export async function identity(db: Database, auth?: string) {
  if (!auth?.startsWith('Bearer ')) fail(401)
  const { rows } = await db.pool.query(
    'SELECT a.id,a.name FROM accounts a JOIN sessions s ON a.id=s.account WHERE secret=$1',
    [digest(auth.slice(7))],
  )
  return rows[0] ?? fail(401)
}
export async function accountRoute(
  db: Database,
  path: string,
  b: Record<string, any>,
) {
  const email = normalize(b.email)
  const password = typeof b.password === 'string' ? b.password : ''
  if (['/api/signup', '/api/signin', '/api/password/forgot'].includes(path))
    await human(b.turnstileToken)
  if (path === '/api/signup') {
    if (
      !/^\S+@\S+\.\S+$/.test(email) ||
      password.length < 8 ||
      typeof b.displayName !== 'string' ||
      !b.displayName.trim()
    )
      fail(400)
    const encoded = await passwordHash(password)
    const id = await db.transaction(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO accounts(id,email,name,password,confirmed) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT(email) DO UPDATE SET name=excluded.name,password=excluded.password,confirmed=excluded.confirmed
        WHERE NOT accounts.confirmed RETURNING id`,
        [randomUUID(), email, b.displayName.trim(), encoded, !emailEnabled()],
      )
      if (!rows.length) fail(409)
      await c.query('DELETE FROM codes WHERE account=$1', [rows[0].id])
      if (emailEnabled()) await issueCode(c, rows[0].id, email, 'confirm')
      return rows[0].id
    })
    return { status: 201, data: { userId: id } }
  }
  if (path === '/api/signin') {
    const {
      rows: [user],
    } = await db.pool.query('SELECT * FROM accounts WHERE email=$1', [email])
    if (
      !user ||
      !timingSafeEqual(
        Buffer.from(user.password),
        Buffer.from(await passwordHash(password, user.password.split('.')[0])),
      )
    )
      fail(401)
    if (!user.confirmed) fail(403)
    const token = randomBytes(32).toString('hex')
    await db.transaction(async (c) => {
      const current = await c.query(
        'SELECT id FROM accounts WHERE id=$1 AND password=$2 FOR UPDATE',
        [user.id, user.password],
      )
      if (!current.rowCount) fail(401)
      await c.query('INSERT INTO sessions VALUES($1,$2)', [
        digest(token),
        user.id,
      ])
    })
    return { status: 200, data: { token, userId: user.id } }
  }
  if (!emailEnabled()) fail(404)
  if (path === '/api/password/reset' && password.length < 8) fail(400)
  const status = await db.transaction(async (c) => {
    const {
      rows: [u],
    } = await c.query(
      'SELECT id,confirmed FROM accounts WHERE email=$1 FOR UPDATE',
      [email],
    )
    if (path === '/api/password/forgot') {
      if (u?.confirmed) await issueCode(c, u.id, email, 'reset')
      return 200
    }
    const purpose = path === '/api/signup/confirm' ? 'confirm' : 'reset'
    if (!u) return 400
    const {
      rows: [code],
    } = await c.query(
      'SELECT secret FROM codes WHERE account=$1 AND purpose=$2 AND expires>now() AND tries<5',
      [u.id, purpose],
    )
    if (!code) return 400
    if (code.secret !== digest(String(b.code))) {
      await c.query(
        'UPDATE codes SET tries=tries+1 WHERE account=$1 AND purpose=$2',
        [u.id, purpose],
      )
      return 400
    }
    await c.query('DELETE FROM codes WHERE account=$1 AND purpose=$2', [
      u.id,
      purpose,
    ])
    if (purpose === 'confirm')
      await c.query('UPDATE accounts SET confirmed=true WHERE id=$1', [u.id])
    else {
      await c.query('UPDATE accounts SET password=$2 WHERE id=$1', [
        u.id,
        await passwordHash(password),
      ])
      await c.query('DELETE FROM sessions WHERE account=$1', [u.id])
    }
    return 200
  })
  return { status, data: {} }
}
