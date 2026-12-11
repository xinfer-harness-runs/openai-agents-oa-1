import { test, expect } from './fixture'
import { enter } from './enter'
test('two accounts join a private table and play with model partners', async ({
  page,
  browser,
}) => {
  const guest = await browser.newPage({
    baseURL: new URL(test.info().project.use.baseURL!).origin,
  })
  try {
    const [, email] = await Promise.all([
      enter(page, 'Robin'),
      enter(guest, 'Jun'),
    ])
    await page.getByRole('button', { name: 'Create private table' }).click()
    await page.getByLabel('Invite by email').fill(email)
    await page.getByRole('button', { name: 'Invite', exact: true }).click()
    await guest.getByRole('link', { name: 'Robin' }).click({ timeout: 10000 })
    await guest.getByRole('button', { name: 'Join' }).click()
    await expect(page.getByRole('list', { name: 'seats' })).toContainText('Jun')
    await page.getByRole('button', { name: '中文' }).click()
    for (let i = 1; i <= 2; i++) {
      await page.getByRole('button', { name: '添加AI玩家' }).click()
      await expect(page.getByText('AI玩家', { exact: true })).toHaveCount(i)
    }
    await page.getByRole('button', { name: '开始比赛' }).click()
    await page.getByRole('button', { name: 'English' }).click()
    for (const p of [page, guest])
      await expect(
        p.getByRole('region', { name: 'your hand' }).getByRole('button'),
      ).toHaveCount(27)
    const active = await Promise.race(
      [page, guest].map(async (p) => {
        await expect(
          p.getByRole('status', { name: 'turn', exact: true }),
        ).toHaveText('Your turn', { timeout: 8000 })
        return p
      }),
    )
    await active.getByRole('button', { name: 'Hint', exact: true }).click()
    const play = active.getByRole('button', { name: 'Play', exact: true })
    await (
      (await play.isEnabled())
        ? play
        : active.getByRole('button', { name: 'Pass', exact: true })
    ).click()
    await expect(
      active.getByRole('status', { name: 'turn', exact: true }),
    ).not.toHaveText('Your turn')
  } finally {
    await guest.close()
  }
})

test('Chinese sign-in labels have local glyphs and invalid credentials keep the form open', async ({
  page,
}) => {
  await page.goto('/signin')
  await page.getByRole('button', { name: '中文' }).click()
  await page.getByLabel('邮箱').fill('unknown@example.org')
  await page.getByLabel('密码').fill('no-account')
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page.getByRole('alert')).toContainText('邮箱或密码错误')
  await page.addStyleTag({
    content: '[role=alert] { font-family:"Table Chinese"; }',
  })
  await page.evaluate(() => document.fonts.ready)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const { root } = await cdp.send('DOM.getDocument')
  const { nodeId } = await cdp.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: '[role=alert]',
  })
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
  expect(
    fonts.filter((f) => f.isCustomFont).reduce((n, f) => n + f.glyphCount, 0),
  ).toBeGreaterThanOrEqual(8)
})
