import { test, expect } from './fixture'
test('home opens a table and About explains both languages', async ({
  page,
}) => {
  await page.goto('/')
  await page
    .getByRole('link', { name: 'About', exact: true })
    .click({ timeout: 3000 })
  await expect(
    page.getByRole('heading', { name: 'About Guandan' }),
  ).toBeVisible()
  await page.getByRole('button', { name: '中文' }).click()
  await expect(
    page.getByRole('heading', { name: '规则', exact: true }),
  ).toBeVisible()
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await page.getByRole('button', { name: 'English' }).click()
  await page.getByRole('textbox', { name: 'Display name' }).fill('Robin')
  await page
    .getByRole('button', { name: 'Start a table with three bots' })
    .click()
  await expect(
    page.getByRole('region', { name: 'your hand' }).getByRole('button'),
  ).toHaveCount(27)
})
for (const width of [390, 1280])
  test(
    'play a whole hand with three bots at width ' + width,
    async ({ page, request }) => {
      const a = await (
        await request.post('/test/tables', {
          data: {
            seats: ['open', 'bot', 'bot', 'bot'],
            firstLeader: 0,
            botDelayMs: 10,
          },
        })
      ).json()
      await request.post('/test/tables/' + a.tableId + '/start')
      await page.setViewportSize({ width, height: width === 390 ? 844 : 720 })
      const socketEvent = page.waitForEvent('websocket')
      await page.goto('/play/' + a.tableId + '?token=' + a.seatTokens[0])
      const socket = await socketEvent
      const submit = async (name: string) => {
        const frame = socket.waitForEvent('framereceived')
        await button(name).click()
        await frame
      }
      const region = (name: string) =>
        page.getByRole('region', { name, exact: true })
      const box = async (name: string) => (await region(name).boundingBox())!
      const hand = region('your hand')
      await expect(hand.getByRole('button')).toHaveCount(27)
      const positions = await Promise.all(
        [
          'partner',
          'previous opponent',
          'next opponent',
          'you',
          'your hand',
        ].map(box),
      )
      const [top, left, right, bottom, h] = positions
      expect(top.y).toBeLessThan(left.y)
      expect(bottom.y).toBeGreaterThan(right.y)
      expect(left.x + left.width / 2).toBeLessThan(top.x + top.width / 2)
      expect(right.x + right.width / 2).toBeGreaterThan(
        bottom.x + bottom.width / 2,
      )
      if (width === 390) {
        expect(left.x).toBeLessThanOrEqual(12)
        expect(h.x).toBeLessThanOrEqual(12)
      }
      const button = (name: string) =>
        page.getByRole('button', { name, exact: true })
      await button('Hint').click()
      const selected = await hand.getByRole('button', { pressed: true }).count()
      expect(selected).toBeGreaterThan(0)
      await button('中文').click()
      await expect(
        region('我的手牌').getByRole('button', { pressed: true }),
      ).toHaveCount(selected)
      await button('English').click()
      await submit('Play')
      await expect.poll(() => hand.getByRole('button').count()).toBeLessThan(27)
      expect(await box('your hand')).toEqual(h)
      const status = page.getByRole('status', { name: 'turn', exact: true })
      for (let turn = 0; turn < 120; turn++) {
        await expect(status).toHaveText(/Your turn|Hand over/)
        if ((await status.innerText()) === 'Hand over') break
        await button('Hint').click()
        await submit((await button('Play').isEnabled()) ? 'Play' : 'Pass')
      }
      await expect(status).toHaveText('Hand over')
    },
  )
test('Chinese type is available on systems without CJK fonts', async ({
  page,
}) => {
  await page.goto('/about')
  await page.getByRole('button', { name: '中文' }).click()
  const count = await page.evaluate(
    async () =>
      (await document.fonts.load('16px "Table Chinese"', '掼蛋')).length,
  )
  expect(count).toBeGreaterThan(0)
})
test('leader hears the clock again and short-clock warnings remain visible to both seats', async ({
  page,
  context,
  request,
}) => {
  const a = await (
    await request.post('/test/tables', {
      data: { seats: Array(4).fill('open'), firstLeader: 0, clockSeconds: 0.6 },
    })
  ).json()
  const viewer = await context.newPage()
  await page.addInitScript(() => {
    const original = AudioContext.prototype.createOscillator
    ;(window as any).beeps = 0
    AudioContext.prototype.createOscillator = function () {
      ;(window as any).beeps++
      return original.call(this)
    }
  })
  const url = (s: number) => '/play/' + a.tableId + '?token=' + a.seatTokens[s]
  await Promise.all([page.goto(url(0)), viewer.goto(url(1))])
  await page.getByRole('region', { name: 'your hand' }).click()
  await request.post('/test/tables/' + a.tableId + '/start')
  await expect(viewer.getByRole('alert')).toContainText(
    'waiting for previous opponent',
  )
  await expect(page.getByRole('timer')).toHaveText('0')
  await expect
    .poll(() => page.evaluate(() => (window as any).beeps))
    .toBeGreaterThanOrEqual(2)
  await page.reload()
  await expect(page.getByRole('timer')).toHaveText('0')
  await page.getByRole('button', { name: 'Hint', exact: true }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('next opponent passed')
  await expect(alert).toContainText('partner passed')
  await expect(alert).toContainText('next opponent passed', { timeout: 250 })
})
test('ten-card bomb stays readable on phone and desktop, with fixed seat and control bounds', async ({
  page,
  request,
}) => {
  const { deck } = await import('../../src/rules/cards.ts')
  const full = deck(),
    bomb = full.filter((c) => c.startsWith('10') || c === '2H')
  const rest = full.filter((c) => !bomb.includes(c))
  const first = [...bomb, ...rest.splice(0, 17)]
  const cards = Array.from({ length: 108 }, (_, i) =>
    i % 4 === 0 ? first[i / 4] : rest.shift()!,
  )
  const a = await (
    await request.post('/test/tables', {
      data: { seats: Array(4).fill('open'), firstLeader: 0, deck: cards },
    })
  ).json()
  await request.post('/test/tables/' + a.tableId + '/start')
  await page.goto('/play/' + a.tableId + '?token=' + a.seatTokens[3])
  const next = page.getByRole('region', { name: 'next opponent' })
  const geometry = async () =>
    Promise.all(
      ['partner', 'you', 'next opponent', 'previous opponent', 'your hand']
        .map((name) =>
          page.getByRole('region', { name, exact: true }).boundingBox(),
        )
        .concat(
          ['Play', 'Pass', 'Hint'].map((name) =>
            page.getByRole('button', { name, exact: true }).boundingBox(),
          ),
        ),
    )
  const sizes = [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]
  const before = []
  for (const size of sizes) {
    await page.setViewportSize(size)
    before.push(await geometry())
  }
  await page.evaluate(
    async ({ token, bomb }) => {
      const ws = new WebSocket('ws://' + location.host + '/ws?token=' + token)
      await new Promise<void>((resolve, reject) => {
        let sent = false
        ws.onmessage = (e) => {
          if (!sent) {
            sent = true
            ws.send(JSON.stringify({ type: 'play', cards: bomb }))
            return
          }
          ws.close()
          JSON.parse(e.data).type === 'error'
            ? reject(Error(e.data))
            : resolve()
        }
      })
    },
    { token: a.seatTokens[0], bomb },
  )
  await expect(next.getByRole('img')).toHaveCount(10)
  for (const [i, size] of sizes.entries()) {
    await page.setViewportSize(size)
    expect(await geometry()).toEqual(before[i])
    expect(
      await next.getByRole('img').evaluateAll((faces) =>
        faces.every((face) => {
          const box = face.getBoundingClientRect(),
            range = document.createRange()
          return Array.from(face.querySelectorAll('b,.face > span')).every(
            (span) => {
              range.selectNodeContents(span)
              const ink = range.getBoundingClientRect()
              return (
                ink.left >= box.left - 1 &&
                ink.right <= box.right + 1 &&
                ink.bottom <= box.bottom + 1
              )
            },
          )
        }),
      ),
    ).toBe(true)
  }
  const timer = page.getByRole('timer')
  await expect
    .poll(async () => Number(await timer.innerText()))
    .toBeLessThan(29)
  const left = Number(await timer.innerText())
  await page.reload()
  await expect(timer).toBeVisible()
  expect(Math.abs(Number(await timer.innerText()) - left)).toBeLessThanOrEqual(
    2,
  )
})
