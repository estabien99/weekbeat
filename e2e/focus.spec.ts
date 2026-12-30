import { expect, test, type Page } from '@playwright/test';
import de from '../app/i18n/de.json' with { type: 'json' };
import en from '../app/i18n/en.json' with { type: 'json' };

/**
 * WCAG 2.2 2.4.11 Focus Not Obscured (Minimum): "When a user interface component receives keyboard focus,
 * the component is not entirely hidden due to author-created content."
 * The only author-created overlay is the fixed notice at the bottom (`.toast`).
 */
async function focusedIsHidden(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body || el.closest('.toast')) return null;
    const r = el.getBoundingClientRect();
    const left = Math.max(r.left, 0);
    const right = Math.min(r.right, window.innerWidth);
    const top = Math.max(r.top, 0);
    const bottom = Math.min(r.bottom, window.innerHeight);
    if (right <= left || bottom <= top) return null; // off screen: not this criterion's case
    // Sample a grid; if no point reaches the element, it is entirely hidden.
    for (let x = left + 1; x < right; x += Math.max(1, (right - left - 2) / 4))
      for (let y = top + 1; y < bottom; y += Math.max(1, (bottom - top - 2) / 4)) {
        const hit = document.elementFromPoint(x, y);
        if (hit && (hit === el || el.contains(hit) || hit.contains(el))) return null;
      }
    return el.outerHTML.slice(0, 120);
  });
}

for (const lang of ['de', 'en'] as const) {
  test(`notice never hides the focused control (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
    await page.goto('/');
    // The "works offline" notice shows on the first visit and stays until closed.
    await expect(page.locator('.toast')).toBeVisible();
    const hidden: string[] = [];
    for (let i = 0; i < 30 && (await page.locator('.toast').isVisible()); i++) {
      await page.keyboard.press('Tab');
      const h = await focusedIsHidden(page);
      if (h) hidden.push(h);
    }
    expect(hidden).toEqual([]);
  });
}

/** #288: with a keyboard or a screen reader the place on the page is kept when the control that was used is gone. */
for (const [lang, t] of [
  ['de', de],
  ['en', en],
] as const) {
  test(`keyboard keeps its place from the setup to the first set (${lang})`, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-23T09:00:00'));
    await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
    await page.goto('/');
    const press = async (name: string | RegExp) => {
      await page.getByRole('button', { name, exact: true }).focus();
      await page.keyboard.press('Enter');
    };
    const heading = (name: string | RegExp) => page.getByRole('heading', { name });
    await press(t.setup.start);
    await expect(heading(t.aim.ask.first)).toBeFocused();
    await page.getByRole('radio').first().focus();
    await page.keyboard.press('Space');
    await press(t.common.next);
    await expect(page.locator('.tile').first()).toBeVisible();
    await press(t.common.next);
    await page.locator('.when-cell, [aria-pressed]').nth(2).focus();
    await page.keyboard.press('Enter');
    await press(t.common.next);
    await expect(page.getByRole('radio').first()).toBeVisible();
    await press(t.common.next);
    const answers = page.locator('.yes-no');
    await expect(answers.first()).toBeVisible();
    for (const group of await answers.all()) {
      await group.getByRole('radio', { name: t.common.no, exact: true }).focus();
      await page.keyboard.press('Space');
    }
    await press(t.health.submit);
    await press(t.setup.week.accept);
    // "Heute" says hello instead of leaving the person at the top of the document.
    await expect(page.locator('#today-title')).toBeFocused();

    // A link inside the page ends on the heading of the new page.
    await page
      .getByRole('link', { name: `${t.aim.yours.replace(/^.* /, '')}`, exact: false })
      .first()
      .focus();
    await page.keyboard.press('Enter');
    await expect(heading(t.aim.page).first()).toBeFocused();
    await page.goBack();

    // The button of a set is gone once it is done: go on at its own heading.
    const set = page.getByRole('button', { name: new RegExp(`^${t.snack.set}`) }).first();
    await set.focus();
    await page.keyboard.press('Enter');
    await expect(set).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toMatch(/^H[2-4]$/);
  });
}
