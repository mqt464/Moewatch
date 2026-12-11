import { test, expect } from '@playwright/test';
import { curated } from '../src/catalog';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
});

test.use({ video: 'on' });

test('month picker jumps across years, closes with Escape and restores focus', async ({ page }) => {
  await page.goto('/calendar');
  const trigger = page.getByRole('button', { name: /^Choose month,/ });
  await trigger.click();
  const picker = page.getByRole('dialog', { name: 'Choose month and year' });
  await expect(picker).toBeVisible();
  const year = Number(await picker.locator('.calendar-picker-year .text-motion > .sr-only').textContent());
  await picker.getByRole('button', { name: 'Next year' }).click();
  await picker.getByRole('button', { name: 'Sep', exact: true }).click();
  await expect(trigger).toContainText(`September ${year + 1}`);
  await expect(picker).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Space');
  await expect(picker).toBeVisible();
  await page.screenshot({ path: 'test-results/calendar-month-picker.png', fullPage: true, animations: 'disabled' });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('Calendar navigation and empty state work without a signed-in account', async ({ page }) => {
  await page.goto('/calendar');
  await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'No completed or planned anime' })).toBeVisible();
});

test('date navigation filters a busy schedule and remains usable with keyboard and reduced motion', async ({ page }) => {
  const titles = curated.slice(0, 4);
  await page.addInitScript(anime => {
    localStorage.setItem('moewatch-library-v1', JSON.stringify({ saved: anime.map(item => ({ ...item, related: [] })), progress: [], statuses: Object.fromEntries(anime.map(item => [item.id, 'PLANNING'])) }));
  }, titles);
  await page.route('**/api/v1/calendar', async route => {
    const { end } = route.request().postDataJSON();
    await route.fulfill({ json: { entries: titles.map((anime, index) => ({ id: index + 1, anime, episode: index + 2, airingAt: end - (15 - Math.floor(index / 2)) * 86400 + index * 3600 })) } });
  });
  await page.goto('/calendar');
  await expect(page.locator('.calendar-entry')).toHaveCount(4);
  for (const group of await page.locator('.calendar-day-entries').all()) await expect(group).toHaveCSS('border-top-width', '0px');
  await expect(page.locator('.calendar-entry + .calendar-entry').first()).toHaveCSS('border-top-width', '1px');
  await page.getByRole('button', { name: /, 2 episodes$/ }).first().click();
  await expect(page.locator('.calendar-entry')).toHaveCount(2);
  await expect(page.locator('.calendar-agenda-date')).toHaveCount(0);
  await expect(page.locator('.calendar-agenda-header > span')).toHaveCount(0);
  const dotGap = await page.locator('.calendar-date[aria-pressed="true"]').evaluate(button => {
    const circle = button.querySelector('.calendar-date-number')!.getBoundingClientRect();
    return button.querySelector('.calendar-date-dot')!.getBoundingClientRect().top - circle.bottom;
  });
  expect(dotGap).toBeGreaterThanOrEqual(6);
  const selected = page.locator('.calendar-date[aria-pressed="true"]');
  await selected.focus();
  const next = await selected.evaluate(button => button.nextElementSibling?.getAttribute('aria-label'));
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: next!, exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.calendar-entry')).toHaveCount(2);
  await page.locator('.calendar-all').click();
  await expect(page.locator('.calendar-entry')).toHaveCount(4);
  await page.getByRole('button', { name: 'Next month' }).dblclick({ delay: 40 });
  await expect(page.locator('.calendar-entry')).toHaveCount(4);
  await expect(page.locator('.calendar-month-grid')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/calendar-busy-desktop.png', fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 375, height: 900 });
  const targets = await page.locator('.calendar-date').evaluateAll(buttons => buttons.map(button => ({ width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height })));
  expect(targets.every(target => target.width >= 44 && target.height >= 44)).toBe(true);
  await page.screenshot({ path: 'test-results/calendar-busy-mobile.png', fullPage: true, animations: 'disabled' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: /, 2 episodes$/ }).first().click();
  await expect(page.locator('.calendar-agenda-body')).toHaveCSS('transition-duration', '0s');
});

test('Calendar uses list IDs, navigates months, retries failures and fits desktop and mobile', async ({ page }) => {
  const base = curated[0];
  await page.addInitScript(anime => {
    localStorage.setItem('moewatch-library-v1', JSON.stringify({ saved: [{ ...anime, related: [] }], progress: [], statuses: { [anime.id]: 'PLANNING' } }));
  }, base);
  let failing = false;
  let empty = false;
  await page.route('**/api/v1/calendar', async route => {
    const input = route.request().postDataJSON();
    expect(input.ids).toEqual([base.id]);
    if (failing) return route.fulfill({ status: 502, json: { error: { message: 'Unavailable' } } });
    await route.fulfill({ json: { entries: empty ? [] : [{ id: 1, episode: 3, airingAt: input.end - 15 * 86400, anime: base }] } });
  });
  await page.goto('/calendar');
  await expect(page.getByText('Episode 3', { exact: true })).toBeVisible();
  await expect(page.locator('.calendar-day-entries')).toHaveCSS('border-top-width', '0px');
  await expect(page.locator('.calendar-cover')).toHaveCSS('width', '80px');
  await expect(page.getByText('Completed & Planning', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/AniList airing times/)).toHaveCount(0);
  await page.getByRole('button', { name: /, 1 episode$/ }).click();
  await expect(page.getByText('Episode 3', { exact: true })).toBeVisible();
  await page.locator('.calendar-all').click();
  const heading = page.locator('.calendar-month-trigger .text-motion > .sr-only');
  const firstWeek = await heading.textContent();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(heading).not.toHaveText(firstWeek!);
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(heading).toHaveText(firstWeek!);
  await page.locator('.calendar-all').click();
  for (const width of [1440, 768, 375]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Calendar' })).toBeVisible();
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: 'test-results/calendar-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'test-results/calendar-desktop.png', fullPage: true });
  failing = true;
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByRole('alert')).toContainText('Airing schedule unavailable');
  failing = false;
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByText('Episode 3', { exact: true })).toBeVisible();
  empty = true;
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByText('No episodes this month', { exact: true })).toBeVisible();
  await expect(page.getByText('No episodes', { exact: true })).toHaveCount(0);
  empty = false;
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByText('Episode 3', { exact: true })).toBeVisible();
  await page.locator('.calendar-entry').click();
  await expect(page).toHaveURL(`/anime/${base.id}`);
});
