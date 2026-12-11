import { test, expect } from './fixture'
import { runtime } from '../integration/runtime'
import { randomUUID } from 'node:crypto'

test('email confirmation and recovery use the widget and translated forms', async ({
  page,
}) => {
  let close: () => Promise<void>
  const app = await runtime(
    {
      after: (f) => {
        close = f
      },
    },
    {
      EMAIL_PROVIDER: 'test',
      TURNSTILE_SITE_KEY: 'local-site',
      TURNSTILE_SECRET_KEY: 'local-secret',
      NODE_OPTIONS: '--import ./tests/integration/provider-stub.mjs',
    },
  )
  try {
    await page.route(
      'https://challenges.cloudflare.com/turnstile/v0/api.js*',
      (r) =>
        r.fulfill({
          contentType: 'application/javascript',
          body: `
      window.turnstile={
        render(el){const input=document.createElement('input');input.type='hidden';input.name='cf-turnstile-response';
          input.value='widget-proof';el.appendChild(input);return 'widget'},
        remove(){}
      }
    `,
        }),
    )
    const email = randomUUID() + '@test.org'
    const code = async () =>
      (await (await app.call('/test/emails?to=' + email)).json())
        .at(-1)
        .text.match(/\d{6}/)[0]
    expect((await app.call('/api/signup', { email })).status).toBe(403)
    await page.goto(app.base + '/signup')
    await page.getByRole('button', { name: '中文' }).click()
    await page.getByLabel('邮箱').fill(email)
    await page.getByLabel('昵称').fill('阿明')
    await page.getByLabel('密码', { exact: true }).fill('first-password')
    await page.getByRole('button', { name: '注册' }).click()
    await expect(page.getByLabel('验证码')).toBeVisible()
    await page.getByLabel('验证码').fill(await code())
    await page.getByRole('button', { name: '确认' }).click()
    await page.getByRole('link', { name: '忘记密码？' }).click()
    await page.getByLabel('邮箱').fill(email)
    await page.getByRole('button', { name: '发送验证码' }).click()
    await page.getByLabel('新密码').fill('second-password')
    await page.getByLabel('验证码').fill(await code())
    await page.getByRole('button', { name: '重置密码' }).click()
    await page.getByLabel('邮箱').fill(email)
    await page.getByLabel('密码', { exact: true }).fill('second-password')
    await page.getByRole('button', { name: '登录' }).click()
    await expect(page.getByRole('list', { name: '收到的邀请' })).toBeVisible()
    await page.getByRole('button', { name: '创建私人牌桌' }).click()
    await page.getByLabel('邮箱邀请').fill(email)
    await page.getByRole('button', { name: '邀请', exact: true }).click()
    await expect(page.getByRole('status')).toHaveText('邀请已发送。')
  } finally {
    await close!()
  }
})

test('an open table reconnects after a crash and plays from the recovered hand', async ({
  page,
}) => {
  let close: () => Promise<void>
  const app = await runtime({
    after: (f) => {
      close = f
    },
  })
  try {
    const table = await (
      await app.call('/test/tables', {
        seats: Array(4).fill('open'),
        firstLeader: 0,
      })
    ).json()
    await app.call('/test/tables/' + table.tableId + '/start', {})
    await page.goto(
      app.base + '/play/' + table.tableId + '?token=' + table.seatTokens[0],
    )
    const hand = page
      .getByRole('region', { name: 'your hand' })
      .getByRole('button')
    await expect(hand).toHaveCount(27)
    await page.evaluate(() => {
      document.body.dataset.stillOpen = 'yes'
    })
    await app.stop('SIGKILL')
    await app.start()
    await expect(async () => {
      await page.getByRole('button', { name: 'Hint', exact: true }).click()
      await page.getByRole('button', { name: 'Play', exact: true }).click()
      await expect(hand).not.toHaveCount(27, { timeout: 1000 })
    }).toPass({ timeout: 10000 })
    expect(await page.locator('body').getAttribute('data-still-open')).toBe(
      'yes',
    )
  } finally {
    await close!()
  }
})
