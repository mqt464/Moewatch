import type { Locator } from '@playwright/test';

export async function selectChoice(trigger: Locator, value: string) {
  await trigger.click();
  const menuId = await trigger.getAttribute('aria-controls');
  await trigger.page().locator(`[id="${menuId}"] [role="option"][data-value="${value}"]`).click();
}
