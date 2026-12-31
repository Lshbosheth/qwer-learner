import { test, expect } from '@playwright/test'

test('English course tabs keep dictionaries separate and restore the active course', async ({ page }) => {
  await page.goto('/gallery')
  const closeTip = page.getByLabel('关闭提示')
  if (await closeTip.isVisible()) await closeTip.click()

  const xiaona = page.getByRole('radio', { name: /小娜英语课/ })
  const xiaobing = page.getByRole('radio', { name: /小冰英语课/ })
  const ai = page.getByRole('radio', { name: /AI$/ })

  await expect(ai).toBeVisible()
  await xiaona.click()
  await page.getByRole('radio', { name: '单词', exact: true }).click()
  await expect(page.getByRole('button', { name: /小娜英语课 · 单词/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /小冰英语课/ })).toHaveCount(0)

  await xiaobing.click()
  await page.getByRole('radio', { name: '单词', exact: true }).click()
  await expect(page.getByRole('button', { name: /小冰英语课 · 单词/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /小娜英语课/ })).toHaveCount(0)

  await page.getByRole('radio', { name: '句子', exact: true }).click()
  await expect(page.getByRole('button', { name: /小冰英语课 · 句子/ })).toBeVisible()
  await page.getByRole('button', { name: /小冰英语课 · 句子/ }).click()
  await page.getByRole('heading', { name: '第 1 章' }).click()
  await page.waitForURL((url) => url.pathname === '/')

  await page.getByText('小冰英语课 · 句子', { exact: true }).click()
  await page.waitForURL('**/gallery')
  await expect(xiaobing).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('button', { name: /小冰英语课 · 句子/ })).toBeVisible()

  await xiaona.click()
  await expect(page.getByRole('button', { name: /小娜英语课 · 句子/ })).toBeVisible()
})

test('Coding tab keeps coding dictionaries separate', async ({ page }) => {
  await page.goto('/gallery')
  const closeTip = page.getByLabel('关闭提示')
  if (await closeTip.isVisible()) await closeTip.click()

  const coding = page.getByRole('radio', { name: /Coding/ })
  await expect(coding).toBeVisible()
  await coding.click()
  await expect(coding).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('radio', { name: '单词', exact: true }).click()
  await expect(page.getByRole('button', { name: /Agent From Scratch · 单词/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /小娜英语课/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /小冰英语课/ })).toHaveCount(0)
})
