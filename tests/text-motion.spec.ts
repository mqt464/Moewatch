import { test, expect } from '@playwright/test';
import { selectChoice } from './select-choice';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});

test('text motion preference couples to reduced motion and persists independently', async ({ page }) => {
  await page.goto('/settings/accessibility');
  const general = page.getByRole('switch', { name: 'Reduced motion', exact: true });
  const text = page.getByRole('switch', { name: 'Reduce text motion', exact: true });
  await text.check();
  await expect(general).not.toBeChecked();
  await page.reload();
  await expect(text).toBeChecked();
  await text.uncheck();
  await general.check();
  await expect(text).toBeChecked();
  await expect(text).toBeDisabled();
  await general.uncheck();
  await expect(text).toBeEnabled();
  await expect(text).toBeChecked();
  await text.uncheck();
  await expect(page.locator('[data-text-motion="off"]')).toHaveCount(0);
});

test('static labels allocate no engine and disabling tears down active engines', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/settings/accessibility');
  await expect(page.locator('style[data-torph]')).toHaveCount(0);
  expect(await page.evaluate(() => performance.getEntriesByType('resource').some(entry => entry.name.includes('textMotionEngine')))).toBe(false);
  await selectChoice(page.getByRole('combobox', { name: 'Interface size' }), '112');
  await expect(page.locator('style[data-torph]')).toHaveCount(1);
  await expect(page.locator('.text-motion > .sr-only')).toHaveText('Larger');
  await page.getByRole('switch', { name: 'Reduce text motion', exact: true }).check();
  await expect(page.locator('style[data-torph]')).toHaveCount(0);
  await expect(page.locator('.text-motion')).toHaveAttribute('data-text-motion', 'off');
  expect(await page.evaluate(() => document.getAnimations().filter(a => a.effect instanceof KeyframeEffect && a.effect.target instanceof Element && a.effect.target.closest('.text-motion')).length)).toBe(0);
  await selectChoice(page.getByRole('combobox', { name: 'Interface size' }), '100');
  await expect(page.locator('.text-motion')).toHaveText('Default');
  await page.getByRole('switch', { name: 'Reduce text motion', exact: true }).uncheck();
  await selectChoice(page.getByRole('combobox', { name: 'Interface size' }), '125');
  await expect(page.locator('style[data-torph]')).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('style[data-torph]')).toHaveCount(0);
  await expect(page.locator('.text-motion')).toHaveAttribute('data-text-motion', 'off');
  expect(errors).toEqual([]);
});

test('keyboard changes stay immediate and rapid reversals settle on the latest label', async ({ page }) => {
  await page.goto('/settings/playback');
  const trigger = page.getByRole('combobox', { name: 'Preferred audio' });
  await trigger.focus();
  await trigger.press('Enter');
  await page.getByRole('option', { name: 'Dubbed', exact: true }).press('Enter');
  await expect(trigger).toHaveAttribute('value', 'dub');
  await expect(page.locator('style[data-torph]')).toHaveCount(0);
  expect(await trigger.evaluate(el => el.querySelector('.text-motion')?.getAnimations({ subtree: true }).length ?? 0)).toBe(0);
  await selectChoice(trigger, 'sub');
  await selectChoice(trigger, 'dub');
  await expect(trigger.locator('.text-motion > .sr-only')).toHaveText('Dubbed');
  await expect.poll(() => trigger.evaluate(el => el.querySelector('.text-motion')?.getAnimations({ subtree: true }).length ?? 0)).toBe(0);
});

 test('all text treatments settle and release their styles on disable and unmount', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/tests/fixtures/text-motion.html');
  await page.getByRole('button', { name: 'Replay changes', exact: true }).click();
  await expect(page.locator('style[data-torph]')).toHaveCount(1);
  await expect(page.locator('[data-text-motion="action"]').first().locator(':scope > .sr-only')).toHaveText('Syncing...');
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect instanceof KeyframeEffect && a.effect.target instanceof Element && a.effect.target.closest('.text-motion')).length)).toBe(0);
  await page.getByRole('switch', { name: 'Reduce text motion', exact: true }).check();
  await expect(page.locator('style[data-torph]')).toHaveCount(0);
  await expect(page.locator('[data-text-motion]:not([data-text-motion="off"])')).toHaveCount(0);
  await page.getByRole('button', { name: 'Replay changes', exact: true }).click();
  await page.getByRole('switch', { name: 'Reduce text motion', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Replay changes', exact: true }).click();
  await expect(page.locator('style[data-torph]')).toHaveCount(1);
  await page.goto('/settings/accessibility');
  await expect(page.locator('style[data-torph]')).toHaveCount(0);
  expect(errors).toEqual([]);
 });


test('browse category changes morph the retained results heading', async ({ page }) => {
  await page.goto('/browse');
  const heading = page.locator('.results-heading .text-motion');
  await expect(heading.locator(':scope > .sr-only')).toHaveText('Browse anime');
  await heading.evaluate(element => { element.setAttribute('data-retained', 'yes'); });
  await page.getByRole('button', { name: 'Action', exact: true }).click();
  await expect(heading.locator(':scope > .sr-only')).toHaveText('Action');
  await expect(heading).toHaveAttribute('data-retained', 'yes');
  await expect(page.locator('style[data-torph]')).toHaveCount(1);
});

test('discussion page labels survive the loading state', async ({ page }) => {
  let release = () => {};
  const responseReady = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/discussions/**', async route => {
    const secondPage = new URL(route.request().url()).searchParams.get('page') === '2';
    if (secondPage) await responseReady;
    await route.fulfill({ json: { Page: { pageInfo: { hasNextPage: !secondPage }, threads: [{ id: secondPage ? 2 : 1, title: 'A discussion', body: 'Example', replyCount: 0, createdAt: 1, user: null, likeCount: 0, isLiked: false, isLocked: false }] } } });
  });
  await page.goto('/anime/154587');
  await page.getByRole('tab', { name: 'Discussions', exact: true }).click();
  const pages = page.getByRole('navigation', { name: 'Discussion pages' });
  const label = pages.locator('.text-motion');
  await expect(label.locator(':scope > .sr-only')).toHaveText('Page 1');
  await label.evaluate(element => { element.setAttribute('data-retained', 'yes'); });
  await pages.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Loading discussions' })).toBeVisible();
  await expect(label).toHaveAttribute('data-retained', 'yes');
  await expect(label.locator(':scope > .sr-only')).toHaveText('Page 2');
  await expect(pages.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  release();
  await expect(page.getByRole('status').filter({ hasText: 'Loading discussions' })).toHaveCount(0);
  await expect(label).toHaveAttribute('data-retained', 'yes');
});
