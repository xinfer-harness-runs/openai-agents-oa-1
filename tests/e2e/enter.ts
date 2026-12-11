import { expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
export async function enter(page: Page, name: string) {
  const email = randomUUID() + '@example.org'
  await page.goto('/')
  await page.getByRole('link', { name: 'Sign up', exact: true }).click()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page
    .getByRole('textbox', { name: 'Password', exact: true })
    .fill('guandan1')
  await page.getByLabel('Display name').fill(name)
  await page.getByRole('button', { name: 'Sign up' }).click()
  await expect(page).toHaveURL(/\/signin$/)
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page
    .getByRole('textbox', { name: 'Password', exact: true })
    .fill('guandan1')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('list', { name: 'Invitations' })).toBeVisible()
  return email
}
