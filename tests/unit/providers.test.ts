import test from 'node:test'
import assert from 'node:assert/strict'
import { modelPlayer } from '../../src/model.ts'
import { Table } from '../../src/table.ts'

test('Anthropic receives only the acting seat view and returns a seat message', async (t) => {
  const old = process.env.ANTHROPIC_API_KEY
  process.env.ANTHROPIC_API_KEY = 'test-only'
  t.after(() => {
    if (old === undefined) delete process.env.ANTHROPIC_API_KEY
    else process.env.ANTHROPIC_API_KEY = old
  })
  const table = new Table(
    { seats: Array(4).fill('open'), firstLeader: 0 },
    true,
  )
  t.after(() => table.close())
  await table.start()
  const state = table.snapshot(0),
    answer = JSON.stringify({ type: 'play', cards: [state.hand[0]] })
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, 'https://api.anthropic.com/v1/messages')
    assert.equal(opts.headers['x-api-key'], 'test-only')
    const request = JSON.parse(opts.body)
    assert.equal(request.model, 'test-model')
    const prompt = JSON.parse(request.messages[0].content)
    assert.deepEqual(prompt.state.hand, state.hand)
    assert.equal('hands' in prompt.state, false)
    assert.equal('tokens' in prompt.state, false)
    return Response.json({ content: [{ type: 'text', text: answer }] })
  })
  assert.equal(
    await modelPlayer('test-model')(state, new AbortController().signal),
    answer,
  )
})
