import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { runtime } from './runtime.ts'

test('signup and signin bursts each complete within ten seconds', async (t) => {
  const app = await runtime(t)
  const users = Array.from({ length: 20 }, (_, i) => ({
    email: randomUUID() + '@test.org',
    displayName: 'Player ' + i,
    password: 'test-pass',
  }))
  for (const [path, status] of [
    ['signup', 201],
    ['signin', 200],
  ] as const) {
    const start = Date.now()
    const results = await Promise.all(
      users.map((u) => app.call('/api/' + path, u)),
    )
    assert.deepEqual(
      results.map((r) => r.status),
      users.map(() => status),
    )
    assert.ok(Date.now() - start < 10000)
  }
  assert.equal((await app.call('/api/practice', {})).status, 401)
  assert.equal((await app.call('/api/signup', users[0])).status, 409)
})
test('confirmation, expiry after five failures, reset and durable token revocation', async (t) => {
  const app = await runtime(t, { EMAIL_PROVIDER: 'test' })
  const user = {
    email: randomUUID() + '@test.org',
    password: 'password1',
    displayName: 'Robin',
  }
  const mail = async () =>
    (await (await app.call('/test/emails?to=' + user.email)).json())
      .at(-1)
      .text.match(/\b\d{6}\b/)[0]
  const post = (path: string, extra = {}) =>
    app.call('/api/' + path, { ...user, ...extra })
  assert.equal((await post('signup')).status, 201)
  assert.equal((await post('signin')).status, 403)
  const code = await mail()
  for (let i = 0; i < 4; i++)
    assert.equal(
      (await post('signup/confirm', { code: 'invalid' })).status,
      400,
    )
  await app.stop('SIGKILL')
  await app.start()
  assert.equal((await post('signup/confirm', { code: 'invalid' })).status, 400)
  assert.equal((await post('signup/confirm', { code })).status, 400)
  assert.equal((await post('signup')).status, 201)
  assert.equal(
    (await post('signup/confirm', { code: await mail() })).status,
    200,
  )
  const session = await (await post('signin')).json()
  assert.equal(
    (await app.call('/api/users/' + session.userId, undefined, session.token))
      .status,
    200,
  )
  await post('password/forgot')
  const reset = await mail()
  assert.equal(
    (await post('password/reset', { code: reset, password: 'password2' }))
      .status,
    200,
  )
  assert.equal(
    (await post('password/reset', { code: reset, password: 'password3' }))
      .status,
    400,
  )
  assert.equal((await post('signin')).status, 401)
  assert.equal((await post('signin', { password: 'password2' })).status, 200)
  assert.equal(
    (await app.call('/api/users/' + session.userId, undefined, session.token))
      .status,
    401,
  )
})
