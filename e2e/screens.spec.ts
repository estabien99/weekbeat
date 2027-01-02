import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import de from '../app/i18n/de.json' with { type: 'json' };
import en from '../app/i18n/en.json' with { type: 'json' };
import library from '../exercises/exercises.json' with { type: 'json' };
import toesFile from '../exercises/journeys/forward-fold.json' with { type: 'json' };
import plankFile from '../exercises/journeys/plank.json' with { type: 'json' };
import gripFile from '../exercises/journeys/climbing-grip.json' with { type: 'json' };
import bridgeFile from '../exercises/journeys/bridge.json' with { type: 'json' };
import surefootedFile from '../exercises/journeys/sure-footed.json' with { type: 'json' };
import journeyFile from '../exercises/journeys/push-up.json' with { type: 'json' };
import journeyDip from '../exercises/journeys/dip.json' with { type: 'json' };
import squatFile from '../exercises/journeys/squat.json' with { type: 'json' };
import geocoding from '../connectors/open-meteo/fixtures/geocoding-muenchen.json' with { type: 'json' };

const T = { de, en } as const;
type Lang = keyof typeof T;

// Fixed clock so screenshots are stable: Wednesday 18 Nov 2026, 10:00 local.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 18, 10, 0));
});

/** WCAG 2.2 AA target: no automatically detectable violations. */
async function expectAccessible(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`)).toEqual(
    [],
  );
  // Text in exactly the colour of its ground is only "incomplete" for axe, not a violation.
  const unseen = r.incomplete
    .filter((v) => v.id === 'color-contrast')
    .flatMap((v) => v.nodes)
    .filter((n) => n.any.some((c) => (c.data as { messageKey?: string } | null)?.messageKey === 'equalRatio'));
  expect(unseen.map((n) => n.target.join(' '))).toEqual([]);
}

/**
 * WCAG 2.2 1.4.4 Resize Text: at 200 % text (all sizes are rem, as with Android's font-size setting) no
 * label may run out of its box; long German compounds ("Körpergewichtstraining") have to break.
 */
async function expectTextFitsAt200(page: Page) {
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  const spill = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('label, button, a, legend, h2, h3, h4, p, li')]
      .filter((e) => e.offsetParent && !e.closest('.sr-only') && e.scrollWidth > e.clientWidth + 1)
      .map((e) => e.innerText.slice(0, 40)),
  );
  await page.evaluate(() => (document.documentElement.style.fontSize = ''));
  expect(spill).toEqual([]);
}

async function expectNoHorizontalScroll(page: Page) {
  // Not `innerWidth`: on phones it grows with a page that is too wide, so the comparison never failed.
  const { width } = page.viewportSize()!;
  const tooWide = await page.evaluate(
    (w) =>
      document.documentElement.scrollWidth <= w
        ? []
        : [...document.querySelectorAll('main *')]
            .filter((e) => e.getBoundingClientRect().right > w)
            .map((e) => `${e.tagName.toLowerCase()}.${e.className} ${Math.round(e.getBoundingClientRect().right)}`),
    width,
  );
  expect(tooWide).toEqual([]);
}

async function shot(page: Page, name: string, project: string, lang: Lang) {
  // The "works offline" notice hides content in full-page shots; it stays until closed.
  const close = page.locator('.toast').getByRole('button', { name: T[lang].pwa.close });
  if (await close.isVisible()) await close.click();
  // Full-page shots draw the sticky rail and the fixed tab bar where the page is scrolled to; start at the top.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `screenshots/${project}-${lang}-${name}.png`, fullPage: true });
}

/** The page's own status line (the offline notice is a status too). */
const weekStatus = (page: Page) => page.locator('section[aria-labelledby="week-title"] > [role="status"]');
const placesStatus = (page: Page) => page.locator('section[aria-labelledby="places-title"] > [role="status"]');

/** A tab of the main navigation (bottom bar on phones, side rail on tablets), matched by its exact name. */
const tab = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: de.nav.label })
    .or(page.getByRole('navigation', { name: en.nav.label }))
    .getByRole('link', { name, exact: true });

/** The settings: the tab "Ich", then the settings beside the progress. */
async function openSettings(page: Page, lang: Lang) {
  await tab(page, T[lang].nav.me).click();
  await page
    .getByRole('navigation', { name: T[lang].me.tabs })
    .getByRole('link', { name: T[lang].me.settings })
    .click();
}

/** A page behind the settings, opened the way a person does: the settings, then its row. */
async function openMe(
  page: Page,
  lang: Lang,
  part:
    | 'gesundheit'
    | 'band'
    | 'sportarten'
    | 'zeiten'
    | 'einheiten'
    | 'freeletics'
    | 'geraete'
    | 'verbindungen'
    | 'spiel'
    | 'daten'
    | 'personen',
) {
  await openSettings(page, lang);
  await page.locator(`.link-list a[href="#/ich/${part}"]`).click();
}

/** The guided setup's own status line (tile count, swaps). */
const setupStatus = (page: Page) => page.locator('.setup [role="status"]');

/** A tile of setup step 1, matched by its label (its accessible name continues with the short hint). */
const tile = (page: Page, label: string) => page.getByRole('button', { name: new RegExp(`^${label} `) });

const DAY_NAMES = {
  de: { monday: 'Montag', wednesday: 'Mittwoch', friday: 'Freitag', saturday: 'Samstag' },
  en: { monday: 'Monday', wednesday: 'Wednesday', friday: 'Friday', saturday: 'Saturday' },
} as const;

/** A cell of setup step 2 ("Montag abends"). */
const slot = (page: Page, lang: Lang, day: keyof (typeof DAY_NAMES)['de'], part: 'morning' | 'noon' | 'evening') =>
  page.getByRole('button', {
    name: T[lang].setup.times.slot
      .replace('{{day}}', DAY_NAMES[lang][day])
      .replace('{{part}}', T[lang].setup.times.parts[part]),
    exact: true,
  });

/** The guided setup from its first page to "Heute", with only these tiles and times. */
async function runSetup(
  page: Page,
  lang: Lang,
  slots: [day: keyof (typeof DAY_NAMES)['de'], part: 'morning' | 'noon' | 'evening'][],
  tiles: (keyof typeof de.setup.tiles)[] = [],
) {
  const t = T[lang];
  const next = page.getByRole('button', { name: t.common.next, exact: true });
  await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
  await page.goto('/');
  await page.getByRole('button', { name: t.setup.start }).click();
  await next.click(); // no goal yet
  for (const id of tiles) await tile(page, t.setup.tiles[id].label).click();
  await next.click();
  for (const [day, part] of slots) await slot(page, lang, day, part).click();
  await next.click();
  await next.click(); // the wishes stay as they are
  await expect(page.locator('.yes-no')).toHaveCount(5); // wait for the step before answering
  await answerHealth(page, lang, 'no');
  await page.getByRole('button', { name: t.setup.week.accept }).click();
  await expect(page).toHaveTitle(title(t.nav.today));
}

/** WCAG 2.2 2.4.2 Page Titled: each view names itself in the tab. */
const title = (page: string) => `${page} – Weekbeat`;

const sunday = { de: 'Sonntag', en: 'Sunday' } as const;

/** Answers every self-check question; `yesAt` answers that question (0-based) with yes. */
async function answerHealth(page: Page, lang: Lang, answer: 'no', yesAt?: number) {
  const t = T[lang];
  const groups = page.locator('.yes-no');
  const n = await groups.count();
  for (let i = 0; i < n; i++)
    await groups
      .nth(i)
      .getByRole('radio', { name: i === yesAt ? t.common.yes : t.common[answer], exact: true })
      .check();
  await page.getByRole('button', { name: t.health.submit }).click();
}

for (const lang of ['de', 'en'] as const) {
  const t = T[lang];

  test.describe(lang, () => {
    test.use({ locale: lang === 'de' ? 'de-DE' : 'en-GB' });

    test(`setup, week and settings (${lang})`, async ({ page }, info) => {
      // One long walk through the whole app; it outgrew the default 30 s under parallel load.
      test.setTimeout(90_000);
      const project = info.project.name;
      await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('lang', lang);

      // How a week works comes first; nothing is asked before that, not even a name (#220).
      await expect(page.getByRole('heading', { name: t.setup.title })).toBeVisible();
      await expect(page).toHaveTitle(t.setup.title);
      await expect(page.locator('.setup-how li')).toHaveCount(3);
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, project, lang);
      };
      const next = page.getByRole('button', { name: t.common.next, exact: true });
      await check('1-setup');
      await page.getByRole('button', { name: t.setup.start }).click();

      // Step 1: what for; one tap, or simply on.
      await expect(page.getByRole('heading', { name: t.aim.ask.first })).toBeFocused();
      const wish = (kind: keyof typeof de.aim.kinds) => page.getByRole('radio', { name: t.aim.kinds[kind].name });
      await wish('day').check();
      await next.click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.aimDay);
      await check('1a-aim');
      await wish('fitter').check();
      await next.click();

      // Step 2: six tiles, the rest on request; nothing picked means sessions at home.
      await expect(page.getByRole('heading', { name: t.setup.likes.title })).toBeFocused();
      await expect(setupStatus(page)).toHaveText(t.setup.likes.none);
      await expect(page.locator('.tile')).toHaveCount(6);
      await tile(page, t.setup.tiles.mtb.label).click();
      await tile(page, t.setup.tiles.yoga.label).click();
      await expect(tile(page, t.setup.tiles.mtb.label)).toHaveAttribute('aria-pressed', 'true');
      // What the taps bring, said at once.
      await expect(setupStatus(page)).toHaveText(
        t.setup.likes.tell_other.replace(
          '{{sports}}',
          `${t.setup.tiles.mtb.label} ${lang === 'de' ? 'und' : 'and'} ${t.setup.tiles.yoga.label}`,
        ),
      );
      await check('1b-likes');
      await page.getByRole('button', { name: t.setup.likes.more }).click();
      await expect(tile(page, t.setup.tiles.swim.label)).toBeFocused();
      await expect(page.locator('.tile')).toHaveCount(12);
      await check('1d-likes-all');
      await next.click();

      // Step 3: when Alex could, and at once how many of those times Weekbeat takes.
      await expect(page.getByRole('heading', { name: t.setup.times.title })).toBeFocused();
      await next.click();
      await expect(page.getByRole('alert')).toHaveText(t.setup.times.tellNone);
      await slot(page, lang, 'monday', 'evening').click();
      await expect(setupStatus(page)).toHaveText(t.setup.times.tellOne.replace('{{count}}', '2'));
      await check('2-times-one-day');
      const once = page.getByRole('button', { name: t.setup.times.perWeek.replace('{{count}}', '1') });
      await once.click();
      await expect(setupStatus(page)).toHaveText(t.setup.times.tellFull_one);
      await page.getByRole('button', { name: t.setup.times.auto }).first().click();
      await slot(page, lang, 'friday', 'evening').click();
      await slot(page, lang, 'saturday', 'morning').click();
      await expect(slot(page, lang, 'monday', 'evening')).toHaveAttribute('aria-pressed', 'true');
      await expect(setupStatus(page)).toHaveText(t.setup.times.tellFull_other.replaceAll('{{count}}', '3'));
      const twice = page.getByRole('button', { name: t.setup.times.perWeek.replace('{{count}}', '2') });
      await twice.click();
      await expect(setupStatus(page)).toHaveText(
        t.setup.times.tellRoom_other.replace('{{days}}', '3').replace('{{count}}', '2'),
      );
      await check('2-times');
      await page.getByRole('button', { name: t.setup.times.perWeek.replace('{{count}}', '3') }).click();
      await next.click();

      // Step 4: how Weekbeat should work; something is picked already, and each answer says what it brings.
      await expect(page.getByRole('heading', { name: t.setup.wishes.title })).toBeFocused();
      await expect(
        page.locator('.choice').filter({ hasText: t.setup.wishes.level.new.text }).getByRole('radio'),
      ).toBeChecked();
      await expect(
        page.locator('.choice').filter({ hasText: t.setup.wishes.plan.self.text }).getByRole('radio'),
      ).toBeChecked();
      await expect(page.locator('.choice').filter({ hasText: t.mode.smart.text }).getByRole('radio')).toBeChecked();
      await expect(setupStatus(page)).toHaveText(t.setup.wishes.garmin.no);
      await check('2e-wishes');
      await next.click();

      // Step 5: the health self-check (own wording, only the outcome is stored); every question needs an answer.
      await expect(page.getByRole('heading', { name: t.setup.healthTitle })).toBeFocused();
      await expect(page.locator('.yes-no')).toHaveCount(5);
      await page.getByRole('button', { name: t.health.submit }).click();
      await expect(page.getByRole('alert')).toHaveText(t.health.answerAll);
      await check('3b-health');
      await answerHealth(page, lang, 'no');

      // Step 6: the week day by day (Wednesday 10:00: Friday evening and Saturday morning are left).
      await expect(page.getByRole('heading', { name: t.setup.week.title })).toBeFocused();
      const first = page.locator('.setup-session');
      await expect(first).toHaveCount(2);
      await expect(page.locator('.setup-week > li')).toHaveCount(7);
      await expect(page.locator('.setup-week > li').first()).toContainText(t.setup.week.past);
      await expect(page.locator('.setup-week > li').last()).toContainText(t.setup.week.noTime);
      // No exact time that nobody has set.
      await expect(page.locator('.setup-week')).not.toContainText(/\d:\d\d/);
      await expect(page.locator('.setup-body')).toContainText(lang === 'de' ? 'gilt ab Montag' : 'starts on Monday');
      // Back shows the check as it was answered; no need to do it again.
      await page.getByRole('button', { name: t.common.back }).click();
      await expect(page.locator('.yes-no input:checked')).toHaveCount(5);
      await page.getByRole('button', { name: t.health.submit }).click();
      // Another sport at the same time; the focus stays on the session.
      const row = first.first().getByRole('button').first();
      await row.click();
      await expect(row).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByText(t.setup.week.moveNone)).toBeVisible();
      await page.getByRole('button', { name: t.setup.week.swap }).click();
      await expect(setupStatus(page)).toContainText(
        t.setup.week.swapped.split('{{to}}')[1]!.split('{{from}}')[0]!.trim(),
      );
      await expect(row).toBeFocused();
      await expect(first).toHaveCount(2);
      await check('3-first-week');
      await page.getByRole('button', { name: t.setup.week.accept }).click();

      // Setup ends on "Heute" with the first week accepted; without a name the app just says hello.
      await expect(page).toHaveTitle(title(t.nav.today));
      await expect(page.getByRole('heading', { name: t.today.hello_self, exact: true })).toBeVisible();

      // The settings say what is chosen; the details have a page each: sports, Coach, length and automatic proposals.
      await openSettings(page, lang);
      const setting = (part: string) => page.locator(`.link-list a[href="#/ich/${part}"]`);
      await expect(setting('band')).toContainText(t.mode.smart.name);
      await expect(setting('sportarten')).toContainText('Yoga');
      await expect(setting('einheiten')).toContainText(t.profile.sessionMinAuto);
      await expect(setting('verbindungen')).toContainText(t.me.value.notConnected);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '5-me-settings', project, lang);
      await setting('sportarten').click();
      await expect(page.getByRole('heading', { name: t.interview.hobbies.title_self })).toBeVisible();
      // The setup's tiles are already ticked.
      const mtb = lang === 'de' ? 'Mountainbiken' : 'Mountain biking';
      for (const kind of ['cycling', 'mobility'] as const)
        await page.locator('.hobby-kind summary', { hasText: t.activityCategories[kind] }).click();
      await expect(page.getByRole('checkbox', { name: mtb })).toBeChecked();
      await expect(page.getByRole('checkbox', { name: 'Yoga', exact: true })).toBeChecked();
      // Every kind is folded; treks and team sports are not on the list, a note says how they count.
      const boxing = page.getByRole('checkbox', { name: lang === 'de' ? 'Boxen' : 'Boxing', exact: true });
      await expect(boxing).toBeHidden();
      await page.locator('.hobby-kind summary', { hasText: t.activityCategories.combat }).click();
      await boxing.check();
      await expect(
        page.locator('.hobby-kind summary', { hasText: `${t.activityCategories.combat} (1)` }),
      ).toBeVisible();
      await boxing.uncheck();
      await expect(page.getByText(t.interview.hobbies.own)).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '3c-sports', project, lang);
      // Freeletics Coach: weights need a place; there is none yet, so Alex answers "no" for now.
      await openMe(page, lang, 'freeletics');
      await page.getByRole('radio', { name: t.coach.yes }).check();
      await page.getByLabel(t.coach.daysPerWeek).fill('2');
      await page.getByLabel(t.coach.durationMin).fill('45');
      await page.getByRole('radio', { name: t.coach.kinds.weighted }).check();
      await expect(page.getByText(t.coach.noPlaces)).toBeVisible();
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.programmePlaces);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '3e-coach', project, lang);
      await page.getByRole('radio', { name: t.coach.no }).check();
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByText(t.me.saved)).toBeVisible();
      // Setup leaves the length to the planner (auto length, #64). Everything here is saved at once.
      await openMe(page, lang, 'einheiten');
      await expect(page.getByLabel(t.profile.sessionMin)).toHaveValue('');
      await page.getByLabel(t.profile.sessionMin).fill('0');
      await expect(page.getByRole('alert')).toHaveText(t.errors.sessionMin);
      await page.getByLabel(t.profile.sessionMin).fill('45');
      await page.getByRole('radio', { name: t.interview.auto.yes }).check();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '3f-sessions', project, lang);
      await page.getByRole('link', { name: t.me.settings }).click();
      await expect(setting('einheiten')).toContainText(t.profile.sessionMinSummary.replace('{{count}}', '45'));
      await expect(setting('freeletics')).toContainText(t.me.value.notUsed);
      await tab(page, t.nav.week).click();

      // Week view shows the free windows and the first week from the setup, already accepted
      await expect(page.getByRole('heading', { level: 2 })).toHaveText(t.week.title.replace('{{week}}', '47'));
      // A strip of seven days; the picked day (today first) shows its time and sessions below.
      await expect(page.locator('.strip-day')).toHaveCount(7);
      await expect(page.locator('[aria-current="date"]')).toHaveCount(1);
      await expect(page.locator('.strip-day').nth(2)).toHaveAttribute('aria-pressed', 'true');
      await expectTextFitsAt200(page);
      await page.locator('.strip-day').nth(0).click();
      await expect(page.locator('.day')).toContainText('17:30–21:00');
      await page.locator('.strip-day').nth(5).click();
      await expect(page.locator('.strip-day').nth(5)).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.day')).toContainText('09:00–12:00');
      await expect(page.locator('.day .session.accepted')).toHaveCount(1);
      await expect(page.locator('.session.proposed')).toHaveCount(0);
      // Planned rest on Sunday (no time window there, so the plan stays the same)
      await page.locator('.strip-day').nth(6).click();
      await page.getByRole('button', { name: t.rest.planLabel.replace('{{day}}', sunday[lang]) }).click();
      await expect(page.locator('.day .rest-day')).toContainText(t.rest.is);
      await expect(
        page.getByRole('button', { name: t.rest.removeLabel.replace('{{day}}', sunday[lang]) }),
      ).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '4-week', project, lang);

      // Moving a session offers alternatives (keyboard and screen-reader friendly, no drag and drop)
      await page.locator('.strip-day').nth(5).click();
      await page.locator('.session.accepted').first().getByRole('button', { name: t.plan.move }).click();
      await expect(page.getByRole('heading', { name: t.plan.replanTitle })).toBeFocused();
      // WCAG 4.1.3: a new form clears the last confirmation, so it isn't read again or left on screen.
      await expect(weekStatus(page)).toBeEmpty();
      await expectAccessible(page);
      await shot(page, '4b-replan', project, lang);
      const letGo = lang === 'de' ? 'Diesmal auslassen – kein Problem.' : 'Let it go this time – no problem.';
      await page.getByRole('button', { name: letGo }).click();
      await expect(page.getByRole('status').filter({ hasText: t.plan.saved })).toBeVisible();
      await expect(page.locator('.day .session.accepted')).toHaveCount(0);

      // Log something unplanned: it shows up in the week's counts and the form closes with a confirmation.
      await page.getByRole('button', { name: t.manualLog.open }).click();
      await expect(page.getByRole('heading', { name: t.manualLog.title_self })).toBeFocused();
      await expect(weekStatus(page)).toBeEmpty();
      await page.getByLabel(t.manualLog.duration).fill('0');
      await page.getByRole('button', { name: t.manualLog.save }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.sessionMin);
      await expectAccessible(page);
      await shot(page, '4c-log', project, lang);
      // Long tours are in the list too.
      const activity = page.getByLabel(t.manualLog.activity);
      const liked = await activity.inputValue();
      await activity.selectOption('trekking');
      await activity.selectOption(liked);
      await page.getByLabel(t.manualLog.duration).fill('40');
      // Kilometres are optional and show next to the time.
      await page.getByLabel(t.distance.label).fill(lang === 'de' ? '12,5' : '12.5');
      await page.getByRole('button', { name: t.manualLog.save }).click();
      await expect(page.getByRole('status').filter({ hasText: t.manualLog.done })).toBeVisible();
      // It shows on today's day as logged.
      await page.locator('.strip-day').nth(2).click();
      await expect(page.locator('.day .session.logged')).toContainText(t.week.logged);
      await expect(page.locator('.day .session.logged')).toContainText(lang === 'de' ? '12,5 km' : '12.5 km');
      // "Trained this week": six body areas, the ones not trained yet dashed; open areas go first in planning.
      await openWeekMore(page, lang);
      const coverage = page.getByRole('region', { name: t.coverage.title });
      await expect(coverage.locator('.chip')).toHaveCount(6);
      await expect(coverage).toContainText(t.coverage.hint);

      // An own session on today: what, time and length; then change it and delete it again.
      await page.getByRole('button', { name: t.editor.add }).click();
      await expect(page.getByRole('heading', { name: t.editor.addTitle })).toBeFocused();
      await expect(weekStatus(page)).toBeEmpty();
      // A ride can be a long, an easy or a brisk one (#230); yoga has no such choice.
      await page.getByLabel(t.editor.what).selectOption({ label: lang === 'de' ? 'Radfahren' : 'Cycling' });
      await page.getByLabel(t.editor.ride).selectOption('brisk');
      await expect(page.getByText(t.editor.rideHint.brisk)).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '4f-ride-kind', project, lang);
      await page.getByLabel(t.editor.what).selectOption({ label: 'Yoga' });
      await expect(page.getByLabel(t.editor.ride)).toHaveCount(0);
      await page.getByLabel(t.logEditor.start, { exact: true }).fill('19:00');
      await page.getByLabel(t.logEditor.end, { exact: true }).fill('19:00');
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.endBeforeStart);
      await page.getByLabel(t.logEditor.end, { exact: true }).fill('19:20');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '4f-own-session', project, lang);
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: t.editor.added })).toBeVisible();
      const own = page.locator('.day .session.accepted').filter({ hasText: t.editor.edit });
      await expect(own).toContainText('19:00–19:20');
      await expect(own).toContainText(lang === 'de' ? 'Deine eigene Einheit' : 'Your own session');
      await own.getByRole('button', { name: t.editor.edit }).click();
      await expect(page.getByRole('heading', { name: t.editor.editTitle })).toBeFocused();
      await page.getByLabel(t.logEditor.end, { exact: true }).fill('19:30');
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: t.editor.changed })).toBeVisible();
      await expect(own).toContainText('19:00–19:30');
      await own.getByRole('button', { name: t.editor.edit }).click();
      await page.getByRole('button', { name: t.editor.remove }).click();
      await expect(page.getByText(t.editor.removeQuestion)).toBeFocused();
      await page.getByRole('button', { name: t.common.removeConfirm }).click();
      await expect(page.getByRole('status').filter({ hasText: t.editor.removed })).toBeVisible();
      await expect(page.locator('.day .session.accepted')).toHaveCount(0);

      // Looking back: last week is read-only, with nothing to plan; one tap back to this week.
      await page.getByRole('button', { name: t.week.prev }).click();
      await expect(page.getByRole('heading', { level: 2 })).toHaveText(t.week.title.replace('{{week}}', '46'));
      await expect(page.getByText(t.week.past)).toBeVisible();
      await expect(page.getByRole('button', { name: t.plan.make })).toHaveCount(0);
      await expect(page.locator('.day')).toContainText(t.week.nothing);
      const coveragePast = page.getByRole('region', { name: t.coverage.titlePast });
      await expect(coveragePast.locator('.chip.open')).toHaveCount(6);
      await expect(coveragePast).not.toContainText(t.coverage.hint);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '4e-past-week', project, lang);
      // Adding what was forgotten last week, then correcting and deleting it again.
      await page.getByRole('button', { name: t.manualLog.open }).click();
      await page.getByLabel(t.manualLog.duration).fill('30');
      await page.getByLabel(t.manualLog.time, { exact: true }).fill('18:00');
      await page.getByRole('button', { name: t.manualLog.save }).click();
      await expect(page.getByRole('status').filter({ hasText: t.manualLog.done })).toBeVisible();
      const entry = page.locator('.day .session.logged');
      await expect(entry).toContainText('18:00–18:30');
      await entry.getByRole('button', { name: t.logEditor.open }).click();
      await expect(page.getByRole('heading', { name: t.logEditor.title })).toBeFocused();
      const start = page.getByLabel(t.logEditor.start, { exact: true });
      const end = page.getByLabel(t.logEditor.end, { exact: true });
      await start.fill('18:10'); // the end moves along
      await expect(end).toHaveValue('18:40');
      await end.fill('18:00');
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.endBeforeStart);
      await start.fill('18:00');
      await end.fill('18:45');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '4g-correct-log', project, lang);
      await page.getByRole('button', { name: t.logEditor.otherLabel }).click();
      await expect(page.getByLabel(t.manualLog.activity)).toBeFocused();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: t.logEditor.changed })).toBeVisible();
      await expect(entry).toContainText('18:00–18:45');
      await entry.getByRole('button', { name: t.logEditor.open }).click();
      await page.getByRole('button', { name: t.logEditor.remove }).click();
      await expect(page.getByText(t.logEditor.removeQuestion)).toBeFocused();
      await page.getByRole('button', { name: t.common.removeConfirm }).click();
      await expect(page.getByRole('status').filter({ hasText: t.logEditor.removed })).toBeVisible();
      await expect(page.locator('.day')).toContainText(t.week.nothing);
      await page.getByRole('button', { name: t.plan.thisWeek }).click();
      await expect(page.getByRole('heading', { level: 2 })).toHaveText(t.week.title.replace('{{week}}', '47'));

      // Heute on Wednesday: no session today, so a rest day, the next session and the week.
      await tab(page, t.nav.today).click();
      await expect(page).toHaveTitle(title(t.nav.today));
      await expect(page.getByRole('heading', { name: t.today.hello_self })).toBeVisible();
      await expect(page.getByText(t.today.restTitle)).toBeVisible();
      await expect(page.locator('.hero')).toHaveCount(0);
      await expect(page.locator('.next-up .eyebrow')).toContainText(t.today.next.split('{{')[0]!);
      // One number (#220); the WHO minutes are under "Ich" now.
      await expect(page.locator('.week-strip > li')).toHaveCount(7);
      await expect(page.locator('.ring')).toHaveCount(0);
      // Something short that always works stands open, also on the rest day right after the setup (#288).
      const snack = page.locator('.day-snack');
      await expect(snack).toContainText(t.daySnack.eyebrow);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '4d-today', project, lang);
      // Another idea, one tap for done; it is calm then, and undo takes it back.
      const idea = snack.getByRole('heading');
      const firstIdea = await idea.innerText();
      await snack.getByRole('button', { name: t.daySnack.other }).click();
      await expect(idea).not.toHaveText(firstIdea);
      const second = await idea.innerText();
      await snack.getByRole('button', { name: `${t.snack.set}: ${second}` }).click();
      await expect(snack.getByRole('status')).toHaveText(t.daySnack.done.replace('{{name}}', second));
      await expectAccessible(page);
      await snack.scrollIntoViewIfNeeded();
      await shot(page, '4d-today-snack-done', project, lang);
      await snack.getByRole('button', { name: t.daySnack.again }).click();
      await expect(snack.getByRole('button', { name: t.daySnack.other })).toBeVisible();
      await page.reload();
      await expect(snack.getByRole('status')).toHaveText(t.daySnack.done.replace('{{name}}', second));
      await snack.getByRole('button', { name: t.practice.undo }).click();
      await expect(idea).toHaveText(firstIdea);

      // Mikro card (#107): one tap logs a short break; undo takes it back.
      // "Einfach" keeps it behind one line (#210).
      const micro = page.locator('.micro-card');
      await expect(micro).toBeHidden();
      await openMore(page, lang);
      await expect(micro.locator('.micro-routine')).toHaveCount(2);
      await micro.locator('.micro-routine').first().click();
      await expect(micro.getByRole('status')).toContainText(t.micro.logged.split(':')[0]!);
      await expect(micro).toContainText(t.micro.today_one.replace('{{count}}', '1'));
      // Weekly counter: test first, then "+1 Satz" fills it.
      await page.getByText(t.counter.startTitle).click();
      await page.getByLabel(t.counter.testReps.split('{{')[0]!.trim(), { exact: false }).fill('10');
      await page.getByRole('button', { name: t.counter.saveTest }).click();
      const counterCard = page.locator('section.card').filter({ hasText: t.counter.eyebrow });
      await counterCard.getByRole('button', { name: t.counter.addSet }).click();
      await expect(counterCard.locator('.seg.on')).toHaveCount(1);
      // "+1 Satz" celebrates calmly: a polite status line, and a short swell of the new segment only when motion is
      // welcome. With reduced motion there is no animation, only the text.
      await expect(counterCard.getByRole('status')).toHaveText(t.counter.added.replace('{{count}}', '1'));
      const animation = () => counterCard.locator('.seg.pulse').evaluate((el) => getComputedStyle(el).animationName);
      expect(await animation()).toBe('seg-pulse');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      expect(await animation()).toBe('none');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await micro.scrollIntoViewIfNeeded();
      await shot(page, '4e-today-micro', project, lang);
      await micro.getByRole('button', { name: t.practice.undo }).click();
      await expect(micro.getByRole('status')).toHaveText(t.micro.undone);

      // Settings: add a second person, switch to them
      await openMe(page, lang, 'personen');
      await expect(page).toHaveTitle(title(t.nav.me));
      await page.getByRole('button', { name: t.settings.addPerson }).click();
      // Now both need a name; the first person's is asked first.
      await expect(page.getByLabel(t.settings.ownName.label)).toBeFocused();
      await page.getByRole('button', { name: t.common.next, exact: true }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.name);
      await check('4f-own-name');
      await page.getByLabel(t.settings.ownName.label).fill('Alex');
      await page.getByRole('button', { name: t.common.next, exact: true }).click();
      await page.getByLabel(t.profile.name).fill('Sam');
      await page.getByRole('button', { name: t.common.next, exact: true }).click();
      // Sam gets the same questions as the first person (#288), and a first week.
      await expect(page.getByRole('heading', { name: t.aim.ask.first })).toBeFocused();
      await expect(page.getByText(t.setup.person.replace('{{name}}', 'Sam'))).toBeVisible();
      await check('4g-second-person');
      await page.locator('.aim-kinds').getByText(t.aim.kinds.fitter.name, { exact: true }).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click();
      await expect(page.locator('.tile').first()).toBeVisible();
      await page.getByRole('button', { name: t.common.next, exact: true }).click();
      const saturday = t.setup.times.slot
        .replace('{{day}}', lang === 'de' ? 'Samstag' : 'Saturday')
        .replace('{{part}}', t.setup.times.parts.morning);
      await page.getByRole('button', { name: saturday, exact: true }).click();
      await page
        .getByRole('button', { name: t.setup.week.minutes_other.replace('{{count}}', '45'), exact: true })
        .click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click();
      await answerHealth(page, lang, 'no');
      await page.getByRole('button', { name: t.setup.week.accept }).click();
      // It ends on Sam's own "Heute"; the switch on top goes back to Alex.
      await expect(page.locator('#today-title')).toContainText('Sam');
      await page.locator('.switcher select').selectOption({ label: 'Alex' });
      await openMe(page, lang, 'personen');
      await expect(page.locator('.people li')).toHaveCount(2);
      await expect(page.locator('.people li').nth(0)).toContainText(t.profile.autoPlanOn);
      await expect(page.locator('.people li').nth(1)).toContainText(
        t.profile.sessionMinSummary.replace('{{count}}', '45'),
      );
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '5-settings', project, lang);

      // Two people now: the household view lists everyone's sessions, read-only.
      await tab(page, t.nav.week).click();
      await expect(page).toHaveTitle(title(t.nav.week));
      await expect(page.locator('.strip-day')).toHaveCount(7);
      await page.getByRole('button', { name: t.household.all }).click();
      await expect(page.getByRole('list', { name: t.household.title })).toBeVisible();
      await expect(page.locator('.household .session')).toHaveCount(2);
      await expectAccessible(page);
      await shot(page, '5b-household', project, lang);
      await openMe(page, lang, 'daten');

      // Export, then import the same file again (replaces data after confirmation)
      const downloadP = page.waitForEvent('download');
      await page.getByRole('button', { name: t.data.export }).click();
      const download = await downloadP;
      expect(download.suggestedFilename()).toBe('weekbeat-2026-11-18.json');
      const file = await download.path();
      await page.getByLabel(t.data.import).setInputFiles(file);
      await expect(page.getByRole('alertdialog')).toContainText(t.data.confirmText);
      await expectAccessible(page);
      await shot(page, '6-import', project, lang);
      // Focus moves into the confirmation, which previews the file; Escape cancels and focus goes back
      await expect(page.locator('#import-confirm')).toBeFocused();
      await expect(page.locator('#import-preview')).toContainText(
        t.data.preview.people_other.replace('{{count}}', '2'),
      );
      await page.keyboard.press('Escape');
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(page.getByLabel(t.data.import)).toBeFocused();
      await page.getByLabel(t.data.import).setInputFiles(file);
      await expect(page.getByRole('alertdialog')).toContainText(t.data.confirmText);
      await page.getByRole('button', { name: t.data.confirm }).click();
      await expect(page.getByRole('status').filter({ hasText: t.data.imported })).toBeVisible();
      await openMe(page, lang, 'personen');
      await expect(page.locator('.people li')).toHaveCount(2);
      await openMe(page, lang, 'daten');

      // A wrong file is refused with a clear message
      await page
        .getByLabel(t.data.import)
        .setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
      await expect(page.getByRole('alert')).toHaveText(t.data.errors['not-weekbeat']);

      // Places: Alex's Wellpass, a Plus 1 for Sam linked to it, then a partner place covered by both
      await openSettings(page, lang);
      await page.getByRole('link', { name: t.me.links.places }).click();
      await expect(page).toHaveTitle(title(t.nav.places));
      await expect(page.getByRole('heading', { name: t.places.title, level: 2 })).toBeVisible();
      await page.getByRole('button', { name: t.membership.add }).click();
      await page.getByLabel(t.membership.owner).selectOption({ label: 'Alex' });
      await page.getByLabel(t.membership.provider).selectOption({ label: 'Wellpass' });
      await page.getByLabel(t.membership.share).fill('-3');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.monthlyCostShareEur);
      await page.getByLabel(t.membership.share).fill('0');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.locator('.people li')).toHaveCount(1);
      await page.getByRole('button', { name: t.membership.add }).click();
      await expect(page.getByRole('heading', { name: t.membership.add, level: 4 })).toBeFocused();
      await page.getByLabel(t.membership.owner).selectOption({ label: 'Sam' });
      await page.getByLabel(t.membership.provider).selectOption({ label: 'Wellpass' });
      await page
        .getByLabel(t.membership.linkedTo.replace('{{addOn}}', 'Plus 1'))
        .selectOption({ label: 'Wellpass (Alex)' });
      // The provider's own facts, with a source: for a Plus 1 including the monthly check-in limit from 2027.
      await expect(page.getByRole('complementary', { name: t.membership.factsTitle })).toContainText('2027');
      await expectAccessible(page);
      await shot(page, '7a-plus1', project, lang);
      await page.getByLabel(t.membership.share).fill('25');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByRole('status').filter({ hasText: t.common.saved })).toBeVisible();
      await expect(page.locator('.people li')).toHaveCount(2);
      await expect(page.locator('.people li').nth(1)).toContainText('Wellpass Plus 1 (Sam)');

      await page.getByRole('button', { name: t.places.add }).click();
      await expect(placesStatus(page)).toBeEmpty();
      await page.getByLabel(t.places.name, { exact: true }).fill('Studio Nord');
      // Ticking the main membership also ticks its Plus 1 (explicit coverage, can be unticked).
      await page.getByRole('checkbox', { name: 'Wellpass (Alex)' }).check();
      await expect(page.getByRole('checkbox', { name: 'Wellpass Plus 1 (Sam)' })).toBeChecked();
      await page.getByRole('checkbox', { name: t.activityCategories.strength }).check();
      await page.getByLabel(t.places.equipment).fill('Kettlebells, Langhantel');
      await page.getByLabel(t.places.price).fill('15,50');
      await page.getByLabel(t.places.bookingUrl).fill('http://example.org');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.bookingUrl);
      await page.getByLabel(t.places.bookingUrl).fill('https://example.org');
      await expectAccessible(page);
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.locator('.places li')).toHaveCount(1);
      await expect(page.locator('.places li')).toContainText('Wellpass Plus 1 (Sam)');
      await expect(page.locator('.places li')).toContainText(lang === 'de' ? '15,50' : '15.50');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '7-places', project, lang);

      // The Plus 1 shows the provider's monthly limit from 2027 (sourced, applied by the planner from then on).
      await expect(page.locator('.people li').nth(1)).toContainText('10');
      await expect(page.locator('.people li').nth(1)).toContainText('2027');

      // Check-in tap (Alex): logs the visit on this device; the value meter shows what it was worth.
      await page.getByRole('button', { name: t.checkIn.open.replace('{{name}}', 'Studio Nord') }).click();
      await expect(
        page.getByRole('heading', {
          name: t.checkIn.title.replace('{{place}}', 'Studio Nord').replace('{{name}}', 'Alex'),
        }),
      ).toBeFocused();
      await page.getByLabel(t.checkIn.duration).fill('45');
      await expectAccessible(page);
      await page.getByRole('button', { name: t.checkIn.save, exact: true }).click();
      await expect(
        page.getByRole('status').filter({ hasText: t.checkIn.done.replace('{{name}}', 'Studio Nord') }),
      ).toBeVisible();
      const meter = page.locator('.value-meter');
      await expect(meter.locator('dd').first()).toHaveText('1');
      await expect(meter).toContainText(lang === 'de' ? '15,50' : '15.50');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '8-value', project, lang);

      // Alex adds the Coach plan in Settings: weights at Studio Nord, Coach set to Monday and Thursday.
      await openMe(page, lang, 'freeletics');
      await page.getByRole('radio', { name: t.coach.yes }).check();
      await expect(page.getByLabel(t.coach.durationMin)).toHaveValue('45');
      await page.getByLabel(t.coach.daysPerWeek).fill('2');
      await page.getByRole('radio', { name: t.coach.kinds.weighted }).check();
      await page.getByRole('checkbox', { name: 'Studio Nord' }).check();
      const [mon, , , thu] = lang === 'de' ? ['Montag', '', '', 'Donnerstag'] : ['Monday', '', '', 'Thursday'];
      await page.getByRole('checkbox', { name: mon, exact: true }).check();
      await page.getByRole('checkbox', { name: thu, exact: true }).check();
      await expectAccessible(page);
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByText(t.me.saved)).toBeVisible();

      // Next week: the Coach sessions go to Studio Nord, and the card says what to set in the Coach.
      await tab(page, t.nav.week).click();
      await page.getByRole('button', { name: t.plan.nextWeek }).click();
      // Alex plans automatically, so the empty week shows its proposal by itself ("make" exists only while loading).
      await expect(page.getByRole('button', { name: t.plan.remake })).toBeVisible();
      const coachCard = page.locator('.card.coach');
      await expect(coachCard).toContainText('Studio Nord');
      await expect(coachCard.locator('li')).toHaveCount(2);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '9-coach', project, lang);

      // Game card (this week): Alex's check-in counts toward the weekly goal; level and streak start quietly.
      await tab(page, t.nav.path).click();
      await expect(page).toHaveTitle(title(t.nav.path));
      // The goal stands on the stage. A tap on a free place leaves only the records for it in the crate.
      await expect(signOf(page)).toContainText(t.aim.kinds.fitter.name);
      await expectAccessible(page);
      await shot(page, '10-path-first', project, lang);
      await spot(page, 'guest').click();
      await expect(shelfOf(page, 'only').locator('h3')).toContainText(t.stage.place.guest);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '10-path-empty', project, lang);
      await tab(page, t.nav.me).click();
      const game = page.locator('.card.game');
      await expect(game.getByRole('heading', { name: t.game.title.replace('{{name}}', 'Alex') })).toBeVisible();
      await expect(game).toContainText(t.game.ofTarget.replace('{{done}}', '1').replace('{{target}}', '3'));
      await game.scrollIntoViewIfNeeded();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expect(game.locator('.badges')).toContainText(t.game.badges['first-session']);
      await expect(game.locator('.quests progress').first()).toBeVisible();
      await shot(page, '10-game', project, lang);

      // "Passt zu dir": one check-in leaves a gap to the WHO strength days, so the strength path is offered with its why.
      await tab(page, t.nav.path).click();
      await page.getByRole('link', { name: t.crate.allRoutines }).click();
      await expect(page).toHaveTitle(title(t.path.rhythm.title));
      await expect(tab(page, t.nav.path)).toHaveAttribute('aria-current', 'page');
      const suggest = page.getByRole('region', { name: T[lang].path.suggest.title });
      await expect(suggest).toContainText(
        T[lang].path.suggest.gap.strength.replace('{{average}}', '0').replace('{{target}}', '2'),
      );
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '10-suggestions', project, lang);

      // Pfad: walk a path, start an Übungsblock (test, target, sets), tick a set and undo it; Heute shows both.
      const pathCard = page.locator('.card.path');
      await pathCard
        .getByRole('button', {
          name: T[lang].path.walk.replace('{{name}}', lang === 'de' ? 'Kraft-Grundlagen' : 'Strength basics'),
        })
        .click();
      await expect(pathCard.locator('.node.now')).toHaveCount(1);
      // Two weeks with a strength day meet the block step as well (#398).
      await pathCard.getByRole('button', { name: lang === 'de' ? 'Ein Übungsblock' : 'One practice block' }).click();
      await expect(pathCard).toContainText(t.path.goal.orWeeks);
      await shot(page, '10-path-block-step', project, lang);
      // The current step is the week's quest on the game card (no points for it).
      await tab(page, t.nav.me).click();
      await expect(page.locator('.card.game')).toContainText(
        lang === 'de' ? 'in „Kraft-Grundlagen“' : 'in “Strength basics”',
      );
      await expectAccessible(page);
      await shot(page, '10-path-quest', project, lang);
      await tab(page, t.nav.path).click();
      await onStage(page, 'strength', lang === 'de' ? 'Kraft-Grundlagen' : 'Strength basics');
      await page.getByRole('link', { name: t.path.rhythm.open, exact: true }).click();
      // A micro path runs next to the long one; its current step shows on the Mikro card.
      const microName = lang === 'de' ? 'Bewegte Pause' : 'Active breaks';
      await pathCard.getByRole('button', { name: new RegExp(`^${microName}`) }).click();
      await expect(pathCard.getByRole('button', { name: new RegExp(`^${microName}`) })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await pathCard.getByRole('button', { name: T[lang].path.walk.replace('{{name}}', microName) }).click();
      await expect(
        pathCard.getByRole('button', { name: new RegExp(`^${microName} · ${T[lang].path.running}`) }),
      ).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '10-path-catalogue', project, lang);
      await page.getByRole('link', { name: `‹ ${t.track.back}` }).click();
      await onStage(page, 'short', microName);
      await expect(display(page)).toContainText(t.mixer.routine);
      await display(page).getByRole('button', { name: t.stage.toCrate }).click();
      await openRecord(page, lang, t.practice.title);
      await expect(page).toHaveTitle(title(t.practice.title));
      const practice = page.locator('.card.practice');
      await practice.getByRole('button', { name: T[lang].practice.start }).click();
      await practice
        .getByLabel(T[lang].practice.exercise)
        .selectOption({ label: library.find((e) => e.id === 'push-up')!.name[lang] });
      await practice.getByLabel(T[lang].practice.testReps).fill('10');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '10a-block-start', project, lang);
      await practice.getByRole('button', { name: T[lang].practice.startConfirm }).click();
      await expect(practice.locator('.segs')).toBeVisible();
      await practice.getByRole('button', { name: T[lang].practice.setDone }).click();
      await expect(practice.locator('.seg.on')).toHaveCount(1);
      await practice.getByRole('button', { name: T[lang].practice.undo }).click();
      await expect(practice.locator('.seg.on')).toHaveCount(0);
      await practice.getByRole('button', { name: T[lang].practice.setDone }).click();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '10b-block-active', project, lang);
      await tab(page, t.nav.today).click();
      await expect(page.locator('.practice-today .seg.on')).toHaveCount(1);
      await expect(page.locator('.micro-path')).toContainText(microName);
      await expect(page.locator('.micro-path')).toContainText(
        lang === 'de' ? 'Drei Tage mit Pause' : 'Three days with a break',
      );
      await expect(page.locator('.micro-path')).toContainText(
        t.path.thisWeek.replace('{{done}}', '0').replace('{{target}}', '3'),
      );
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '10c-today-block', project, lang);
      await page.getByRole('link', { name: t.today.blockMore }).click();
      await expect(practice.locator('.seg.on')).toHaveCount(1);

      // Settings: the household plays together; the week view then shows the shared line.
      await openMe(page, lang, 'spiel');
      await page.getByRole('radio', { name: t.settings.game.modes.cooperative }).check();
      await page.getByRole('heading', { name: t.settings.game.title, exact: true }).scrollIntoViewIfNeeded();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '11-game-settings', project, lang);
      await tab(page, t.nav.me).click();
      await expect(page.locator('.card.game')).toContainText(
        t.game.household.replace('{{met}}', '0').replace('{{active}}', '2'),
      );

      // Co-op: the household walks a path together; a step counts when everyone met it. Leaving ends only my row.
      const strength = lang === 'de' ? 'Kraft-Grundlagen' : 'Strength basics';
      await tab(page, t.nav.path).click();
      await onStage(page, 'strength', strength);
      await page.getByRole('link', { name: t.path.rhythm.open, exact: true }).click();
      const pathNow = page.locator('.card.path');
      await pathNow.getByRole('button', { name: new RegExp(`^${strength}`) }).click();
      await pathNow.getByRole('button', { name: t.path.coop.walk.replace('{{name}}', strength) }).click();
      await expect(pathNow.getByRole('note')).toContainText(t.path.coop.with.split('{{names}}')[0]!);
      await expect(pathNow.getByRole('note')).toContainText('Sam');
      await pathNow.scrollIntoViewIfNeeded();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '11a-path-coop', project, lang);
      await pathNow.getByRole('button', { name: t.path.coop.leave }).click();
      await expect(pathNow.getByRole('button', { name: t.path.coop.walk.replace('{{name}}', strength) })).toBeVisible();

      // Auffrischen: Alex finished "Active breaks" weeks ago (seeded in the device's database, then reloaded);
      // the path offers its target step once, and starting it shows the refresher's progress.
      await page.evaluate(async () => {
        const idb = await new Promise<IDBDatabase>((res, rej) => {
          const r = indexedDB.open('weekbeat');
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
        });
        const all = <T>(store: string) =>
          new Promise<T[]>((res, rej) => {
            const r = idb.transaction(store).objectStore(store).getAll();
            r.onsuccess = () => res(r.result as T[]);
            r.onerror = () => rej(r.error);
          });
        const enrollments = await all<{ id: string; profileId: string; pathId: string }>('pathEnrollments');
        const e = enrollments.find((x) => x.pathId === 'active-breaks')!;
        const tx = idb.transaction(['pathEnrollments', 'loggedActivities'], 'readwrite');
        tx.objectStore('pathEnrollments').put({ ...e, startedOn: '2026-10-12' });
        // Mondays 12 Oct to 2 Nov, Monday to Friday each: three days, five days, then two weeks with five.
        for (const monday of ['2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02']) {
          for (let d = 0; d < 5; d++) {
            const day = new Date(`${monday}T12:00:00Z`);
            day.setUTCDate(day.getUTCDate() + d);
            tx.objectStore('loggedActivities').put({
              id: `seed-${monday}-${d}`,
              profileId: e.profileId,
              activityTypeId: 'brisk-walking',
              start: `${day.toISOString().slice(0, 10)}T09:00`,
              durationMin: 5,
              source: 'manual',
              micro: true,
            });
          }
        }
        await new Promise<void>((res, rej) => {
          tx.oncomplete = () => res();
          tx.onerror = () => rej(tx.error);
        });
        idb.close();
      });
      await page.reload();
      const refreshCard = page.locator('.card.path');
      await refreshCard.getByRole('button', { name: new RegExp(`^${microName}`) }).click();
      await expect(refreshCard).toContainText(t.path.finished);
      await expect(refreshCard).toContainText(t.path.refresher.offer.split('{{step}}')[0]!);
      await refreshCard.scrollIntoViewIfNeeded();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '11b-path-refresher', project, lang);
      await refreshCard.getByRole('button', { name: t.path.refresher.start }).click();
      await expect(refreshCard.getByRole('button', { name: t.path.refresher.start })).toHaveCount(0);
      await expect(refreshCard).toContainText(t.path.refresher.running.split('{{step}}')[0]!);
      await expectAccessible(page);

      // Settings → health and pause: Sam repeats the check with a yes, the plan rests until a doctor's OK.
      await openMe(page, lang, 'gesundheit');
      await page.getByRole('button', { name: t.health.again.replace('{{name}}', 'Sam') }).click();
      await answerHealth(page, lang, 'no', 1);
      await expect(page.getByRole('heading', { name: t.health.flaggedTitle })).toBeFocused();
      await expectAccessible(page);
      await shot(page, '12-health-flagged', project, lang);
      await page.getByRole('button', { name: t.common.next, exact: true }).click();
      const sam = page.locator('.health-person').filter({ hasText: 'Sam' });
      await expect(sam).toContainText(t.health.held.split('{{date}}')[0]!);
      await sam.getByRole('button', { name: t.health.doctorOk }).click();
      await expect(sam.getByRole('status')).toHaveText(t.health.clearedNow);
      // Alex pauses until Sunday, moves the end, then ends the pause early.
      const alex = page.locator('.health-person').filter({ hasText: 'Alex' });
      await alex.getByLabel(t.health.pauseUntil).fill('2026-11-17');
      await alex.getByRole('button', { name: t.health.pauseStart }).click();
      await expect(alex.getByRole('alert')).toHaveText(t.errors.pausedUntil);
      await alex.getByLabel(t.health.pauseUntil).fill('2026-11-22');
      await alex.getByRole('button', { name: t.health.pauseStart }).click();
      await expect(alex.getByRole('status')).toHaveText(t.health.pauseStarted);
      await alex.getByLabel(t.health.pauseUntil).fill('2026-11-29');
      await alex.getByRole('button', { name: t.health.pauseChange }).click();
      await expect(alex.getByRole('status')).toHaveText(t.health.pauseChanged);
      await alex.scrollIntoViewIfNeeded();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '13-pause', project, lang);
      // "Ich" says so in its first row.
      await openSettings(page, lang);
      await expect(page.locator('a[href="#/ich/gesundheit"]')).toContainText(
        t.me.links.paused.split('{{date}}')[0]!.replace('{{name}}', 'Alex'),
      );
      await tab(page, t.nav.week).click();
      await expect(page.locator('.pause-banner')).toBeVisible();
      await shot(page, '14-week-paused', project, lang);
      await openMe(page, lang, 'gesundheit');
      await alex.getByRole('button', { name: t.health.pauseEnd }).click();
      await expect(alex.getByRole('status')).toHaveText(t.health.pauseEnded);
      await tab(page, t.nav.week).click();
      await expect(page.locator('.strip-day')).toHaveCount(7);
      await expect(page.locator('.pause-banner')).toHaveCount(0);

      await page.getByLabel(t.nav.person).selectOption({ label: 'Sam' });
      await tab(page, t.nav.week).click();
      await page.locator('.strip-day').nth(0).click();
      await expect(page.locator('.day')).not.toContainText('17:30');
      // Sam's own week: one session on Saturday; asking for more explains what is missing.
      await expect(page.locator('.session')).toHaveCount(0);
      await page.getByRole('button', { name: t.plan.more, exact: true }).click();
      await expect(page.locator('.notes')).toBeVisible();
      await expect(page.getByRole('button', { name: t.plan.remake })).toBeVisible();

      // Data survives a reload (stored on the device)
      await page.reload();
      await expect(page.getByLabel(t.nav.person)).toHaveValue(/.+/);
      await expect(page.getByRole('heading', { name: t.setup.title })).toHaveCount(0);

      // Heute on Friday: Alex's accepted session as the big card, ready to mark as done.
      await page.clock.setFixedTime(new Date(2026, 10, 20, 10, 0));
      await page.getByLabel(t.nav.person).selectOption({ label: 'Alex' });
      await page.reload();
      await tab(page, t.nav.today).click();
      const hero = page.locator('.hero').first();
      await expect(hero).toContainText(t.today.at.replace('{{time}}', t.setup.times.parts.evening));
      await expect(hero.getByRole('button', { name: t.plan.done })).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '15-today-session', project, lang);

      // "Klappt heute nicht" opens the replan offers below the card; cancel closes them again.
      await hero.getByRole('button', { name: t.today.notToday }).click();
      await expect(page.getByRole('heading', { name: t.plan.replanTitle })).toBeFocused();
      await expectAccessible(page);
      await shot(page, '15b-today-replan', project, lang);
      await page.getByRole('button', { name: t.common.cancel }).click();
      await expect(page.getByRole('heading', { name: t.plan.replanTitle })).toHaveCount(0);
      await hero.getByRole('button', { name: t.plan.done }).click();
      await expect(hero).toContainText(t.plan.statusDone);

      // With something done, a story is offered once; "no" stays no (#220).
      const offer = page.getByRole('region', { name: t.story.offer.title });
      await expect(offer.getByRole('link', { name: t.story.offer.yes })).toHaveAttribute('href', '#/abenteuer');
      await check('15c-story-offer');
      // Left alone it is gone after three days (#230); back in time, it is still there.
      await page.clock.setFixedTime(new Date(2026, 10, 23, 10, 0));
      await page.reload();
      await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
      await expect(offer).toHaveCount(0);
      await page.clock.setFixedTime(new Date(2026, 10, 20, 10, 0));
      await page.reload();
      await offer.getByRole('button', { name: t.story.offer.no }).click();
      await expect(page.getByText(t.story.offer.declined)).toBeFocused();
      await page.reload();
      await expect(hero).toContainText(t.plan.statusDone);
      await expect(offer).toHaveCount(0);
    });

    test(`mix, work break and membership uses (${lang})`, async ({ page }, info) => {
      test.setTimeout(60_000);
      const project = info.project.name;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, project, lang);
      };
      await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
      await page.goto('/');
      await page.getByRole('button', { name: t.setup.start }).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click(); // no goal yet
      await tile(page, t.setup.tiles.mtb.label).click();
      await tile(page, t.setup.tiles.home.label).click();
      await page.getByRole('button', { name: t.setup.likes.more }).click();
      await tile(page, t.setup.tiles.boulder.label).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click();

      // Midday on a workday: the setup asks whether that is a work break.
      const isBreak = page.getByRole('checkbox', { name: t.setup.times.workBreak });
      await expect(isBreak).toHaveCount(0);
      await slot(page, lang, 'wednesday', 'noon').click();
      await slot(page, lang, 'wednesday', 'evening').click();
      await slot(page, lang, 'saturday', 'noon').click();
      await isBreak.check();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '2b-work-break', project, lang);
      await page.getByRole('button', { name: t.common.next, exact: true }).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click();
      await answerHealth(page, lang, 'no');

      // Moving a session to another time of the same or another day (#220).
      const mtb = lang === 'de' ? 'Mountainbiken' : 'Mountain biking';
      const rows = page.locator('.setup-session');
      await expect(rows).toHaveCount(2);
      await rows.first().getByRole('button').first().click();
      const move = page.getByRole('group', { name: t.setup.week.moveTo });
      await check('3a-move');
      await move.getByRole('button').first().click();
      await expect(setupStatus(page)).toContainText(
        t.setup.week.moved.split('{{day}}')[0]!.split('{{name}}')[1]!.trim(),
      );
      await expect(rows).toHaveCount(2);
      await page.getByRole('button', { name: t.setup.week.accept }).click();

      // More or less of something is set under "Ich" and saved at once.
      await openMe(page, lang, 'sportarten');
      const mix = page.getByRole('region', { name: t.mix.title });
      await mix.getByLabel(mtb, { exact: true }).selectOption({ label: t.mix.less });
      await mix.getByLabel(mtb, { exact: true }).selectOption({ label: t.mix.off });
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '6d-mix', project, lang);
      await page.reload();
      await expect(mix.getByLabel(mtb, { exact: true })).toHaveValue('off');

      // A membership offers what it can be used for; the starter hall is completed, not added twice.
      await openSettings(page, lang);
      await page.getByRole('link', { name: t.me.links.places }).click();
      await expect(page.locator('.places li')).toHaveCount(1);
      await page.getByRole('button', { name: t.membership.add }).click();
      await page.getByLabel(t.membership.provider).selectOption({ label: 'Wellpass' });
      await page.getByRole('button', { name: t.common.save }).click();
      const uses = page.getByRole('group', { name: t.membership.usesFor.replace('{{label}}', 'Wellpass') });
      await expect(uses.getByRole('button')).toHaveCount(6);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '7b-uses', project, lang);
      await uses.getByRole('button', { name: t.membership.use.boulder }).click();
      await expect(page.getByRole('checkbox', { name: 'Wellpass' })).toBeChecked();
      await expect(page.getByRole('checkbox', { name: t.activityCategories.climbing })).toBeChecked();
      await page.getByLabel(t.places.fromWork).fill('5');
      await expectAccessible(page);
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(uses.getByRole('button')).toHaveCount(5);
      await uses.getByRole('button', { name: t.membership.use.pool }).click();
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.locator('.places li')).toHaveCount(2);
      await openMe(page, lang, 'sportarten');
      const swim = lang === 'de' ? 'Bahnenschwimmen, locker' : 'Lap swimming, easy';
      await expect(mix.getByLabel(swim, { exact: true })).toHaveValue('normal');
    });

    test(`setup with a yes in the health check: the plan rests, no week is planned (${lang})`, async ({
      page,
    }, info) => {
      const next = page.getByRole('button', { name: t.common.next, exact: true });
      await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
      await page.goto('/');
      await page.getByRole('button', { name: t.setup.start }).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click(); // no goal yet
      await next.click();
      await slot(page, lang, 'friday', 'evening').click();
      await next.click();
      await next.click();
      // A no first, then back to correct it: the yes counts.
      await answerHealth(page, lang, 'no');
      await expect(page.locator('.setup-session')).toHaveCount(1);
      await page.getByRole('button', { name: t.common.back }).click();
      await answerHealth(page, lang, 'no', 2);
      await expect(page.getByRole('heading', { name: t.health.flaggedTitle })).toBeFocused();
      await expect(page.getByText(t.health.flagged_self)).toBeVisible();
      await expectAccessible(page);
      await next.click();
      await expect(page).toHaveTitle(title(t.nav.today));
      const banner = page.locator('.pause-banner');
      await expect(banner).toContainText(t.health.banner.held);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '14c-today-held', info.project.name, lang);
      await tab(page, t.nav.week).click();
      await expect(page.locator('.strip-day')).toHaveCount(7);
      await expect(page.locator('.strip-day .day-mark.planned')).toHaveCount(0);
      expect(await firstRow(page, 'plannedSessions')).toBeUndefined();

      // The doctor's OK is one tap away, and the first week follows at once.
      await tab(page, t.nav.today).click();
      await banner.getByRole('button', { name: t.health.doctorOk }).click();
      await expect(page).toHaveTitle(title(t.nav.week));
      await expect(banner).toHaveCount(0);
      const strength = { de: 'Ganzkörper-Kraft', en: 'Full-body strength' }[lang];
      await expect(page.locator('.strip-day').filter({ hasText: strength })).toHaveCount(1);
    });

    test(`pause: planned days rest with it and come back when it ends early (${lang})`, async ({ page }, info) => {
      await runSetup(page, lang, [['wednesday', 'evening']], ['yoga']);
      const me = await firstRow<{ id: string }>(page, 'profiles');
      const planned = (start: string) => ({
        id: `x-${start}`,
        profileId: me.id,
        start,
        activityTypeId: 'yoga',
        durationMin: 45,
        status: 'accepted',
        why: { de: 'Passt.', en: 'Fits.' },
      });
      await seed(page, { plannedSessions: [planned('2026-11-18T07:00'), planned('2026-11-20T07:00')] });
      await page.clock.setFixedTime(new Date(2026, 10, 18, 6, 0));
      await page.goto('/#/heute');
      await page.reload();
      const today = page.locator('main button.cta').first();
      await expect(today).toBeVisible();
      await openMe(page, lang, 'gesundheit');
      await page.getByLabel(t.health.pauseUntil).fill('2026-11-22');
      await page.getByRole('button', { name: t.health.pauseStart }).click();
      await expect(page.getByText(t.health.pauseStarted)).toBeVisible();
      await tab(page, t.nav.today).click();
      const banner = page.locator('.pause-banner');
      await expect(banner).toContainText(/\d+ (geplante Einheiten ruhen|planned sessions rest)/);
      await expect(today).toHaveCount(0);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expect(page.locator('.day-snack')).toHaveCount(0);
      await shot(page, '14b-today-paused', info.project.name, lang);
      await tab(page, t.nav.week).click();
      await expect(banner).toBeVisible();
      await expect(page.locator('.strip-day .day-mark.planned')).toHaveCount(0);
      await openMe(page, lang, 'gesundheit');
      await page.getByRole('button', { name: t.health.pauseEnd }).click();
      await tab(page, t.nav.today).click();
      await expect(banner).toHaveCount(0);
      await expect(today).toBeVisible();
    });

    test(`sick: everything rests, then a smaller way back that is taken by hand (${lang})`, async ({ page }, info) => {
      test.setTimeout(60_000);
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await runSetup(page, lang, [['wednesday', 'evening']], ['yoga']);
      const me = await firstRow<{ id: string }>(page, 'profiles');
      const planned = (start: string, over = {}) => ({
        id: `x-${start}`,
        profileId: me.id,
        start,
        activityTypeId: 'yoga',
        durationMin: 45,
        status: 'accepted',
        why: { de: 'Passt.', en: 'Fits.' },
        ...over,
      });
      await seed(page, {
        plannedSessions: [
          planned('2026-11-19T07:00'),
          planned('2026-11-22T10:00', { activityTypeId: 'mtb', meet: { with: 'Jonas' } }),
          planned('2026-11-24T07:00'),
          planned('2026-11-26T07:00'),
        ],
      });
      await tab(page, t.nav.today).click();
      const open = page.getByRole('button', { name: t.sick.open });
      await expect(open).toBeVisible();
      await shot(page, '14d-sick-button', info.project.name, lang);

      // Tapped by mistake: nothing of it stays.
      await open.click();
      await page.getByRole('button', { name: t.sick.undo }).click();
      await expect(page.getByText(t.sick.undone)).toBeVisible();
      await open.click();
      await expect(page.getByText(t.sick.undone)).toHaveCount(0);

      // No training, no snack and no question about symptoms; a date with somebody can be cancelled.
      await expect(page.getByRole('heading', { name: t.sick.title })).toBeVisible();
      await expect(page.locator('main button.cta')).toHaveCount(0);
      await expect(page.locator('.day-snack')).toHaveCount(0);
      await expect(page.locator('main input')).toHaveCount(0);
      const dates = page.getByRole('region', { name: t.sick.dates });
      await expect(dates).toContainText('Jonas');
      await check('14e-sick-today');
      await dates.getByRole('button', { name: t.booking.cancelled }).click();
      await expect(dates).toHaveCount(0);

      await tab(page, t.nav.week).click();
      await expect(page.locator('.pause-banner')).toContainText(t.sick.banner);
      await expect(page.locator('.strip-day .day-mark.planned')).toHaveCount(0);
      await check('14f-sick-week');

      // Friday: well since yesterday. The plan is only a suggestion until it is taken.
      await page.clock.setFixedTime(new Date(2026, 10, 20, 10, 0));
      await page.goto('/#/heute');
      await page.reload();
      await expect(page.getByRole('button', { name: t.sick.undo })).toHaveCount(0);
      await page.getByRole('button', { name: t.sick.well }).click();
      await expect(page.getByRole('heading', { name: t.sick.since.title })).toBeFocused();
      const plan = page.getByRole('region', { name: t.sick.back.title });
      await page.getByRole('radio', { name: t.sick.since.yesterday }).check();
      await expect(plan).toContainText(t.restart.next);
      await check('14g-sick-back');
      await page.getByRole('button', { name: t.sick.back.take }).click();
      // What no longer fits is shown, and the person decides.
      await check('14h-sick-out');
      await page.locator('.other-week .actions button').first().click();
      await expect(page.getByText(t.sick.taken)).toBeVisible();
      await expect(page.locator('.pause-banner')).toBeVisible();
      const row = await firstRow<{ sickSince?: string; pausedUntil?: string }>(page, 'profiles');
      expect(row).toMatchObject({ pausedUntil: '2026-11-20' });
      expect(row.sickSince).toBeUndefined();
    });

    test(`back after a break: start small, take out what is too much, or go on as usual (${lang})`, async ({
      page,
    }, info) => {
      test.setTimeout(60_000);
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await runSetup(
        page,
        lang,
        [
          ['wednesday', 'evening'],
          ['friday', 'evening'],
          ['saturday', 'morning'],
        ],
        ['yoga'],
      );
      const card = page.locator('.restart');
      await expect(page.locator('#today-title')).toBeVisible();
      await expect(card).toHaveCount(0);
      const me = await firstRow<{ id: string }>(page, 'profiles');
      await seed(page, {
        profiles: [{ ...me, goals: [{ kind: 'sessions', target: 4 }] }],
        loggedActivities: ['2026-10-26', '2026-10-28', '2026-10-30'].map((d, i) => ({
          id: `old-${i}`,
          profileId: me.id,
          activityTypeId: 'yoga',
          start: `${d}T18:00`,
          durationMin: 60,
          source: 'manual',
        })),
      });
      await expect(card.getByRole('heading', { name: t.restart.title })).toBeVisible();
      await expect(card.getByRole('listitem')).toHaveCount(3);
      await check('1h-back-after-break');
      for (const look of [
        { theme: 'poster', colour: 'yellow' },
        { theme: 'mixtape', colour: 'pink' },
      ]) {
        const row = await firstRow<object>(page, 'profiles');
        await seed(page, { profiles: [{ ...row, look }] });
        await expect(card).toBeVisible();
        await check(`1h-back-after-break-${look.theme}`);
      }

      // "As usual" is heard for good.
      await card.getByRole('button', { name: t.restart.no }).click();
      await expect(card).toHaveCount(0);
      await page.reload();
      await expect(page.locator('#today-title')).toBeVisible();
      await expect(card).toHaveCount(0);
      await page.evaluate(() => localStorage.removeItem('weekbeat.noRestart'));
      await page.reload();

      // The week was planned already: nothing goes without the person's tick.
      await card.getByRole('button', { name: t.restart.start }).click();
      const step = page.locator('.other-week');
      await expect(step.getByRole('heading', { name: t.other.outTitle })).toBeFocused();
      await expect(step.getByRole('checkbox', { checked: true })).toHaveCount(1);
      await check('1i-back-after-break-out');
      await step.getByRole('button', { name: t.other.takeOut_one.replace('{{count}}', '1') }).click();
      await expect(page.getByText(t.other.takenOut_one.replace('{{count}}', '1'))).toBeVisible();
      await expect(card).toHaveCount(0);
      const saved = await firstRow<{ otherWeeks: object[] }>(page, 'profiles');
      expect(saved.otherWeeks).toEqual([
        { week: '2026-11-16', days: [], lighter: true },
        { week: '2026-11-23', days: [], lighter: 'some' },
      ]);
    });
    test(`back after a trip: a short workout or a date with somebody (${lang})`, async ({ page }, info) => {
      const b = t.back;
      await runSetup(
        page,
        lang,
        [
          ['friday', 'evening'],
          ['saturday', 'morning'],
        ],
        ['yoga'],
      );
      await expect(page.locator('#today-title')).toBeVisible();
      const me = await firstRow<{ id: string }>(page, 'profiles');
      await seed(page, {
        loggedActivities: ['2026-10-28', '2026-11-02', '2026-11-05', '2026-11-08'].map((d, i) => ({
          id: `old-${i}`,
          profileId: me.id,
          activityTypeId: 'yoga',
          start: `${d}T18:00`,
          durationMin: 60,
          source: 'manual',
        })),
      });
      const title = page.getByRole('heading', { name: b.title });
      await expect(title).toBeVisible();
      await expect(page.getByText(t.today.restTitle)).toHaveCount(0);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '5w-back', info.project.name, lang);

      // The session planned next is the one to ask somebody to; with none, the person adds one first.
      const friend = page.getByRole('button', { name: b.friend });
      await friend.click();
      await expect(page.getByRole('heading', { name: t.meet.ask })).toBeFocused();
      await page.getByRole('button', { name: t.meet.close, exact: true }).click();
      await page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((r) => {
          const q = indexedDB.open('weekbeat');
          q.onsuccess = () => r(q.result);
        });
        const tx = db.transaction('plannedSessions', 'readwrite');
        tx.objectStore('plannedSessions').clear();
        await new Promise((r) => (tx.oncomplete = r));
        db.close();
      });
      await page.reload();
      await friend.click();
      await expect(page.getByRole('heading', { name: t.editor.addTitle })).toBeFocused();
      await page.getByLabel(t.logEditor.start, { exact: true }).fill('18:00');
      await page.getByLabel(t.logEditor.end, { exact: true }).fill('18:45');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByRole('heading', { name: t.meet.ask })).toBeFocused();
      await shot(page, '5x-back-friend', info.project.name, lang);
      await page.getByRole('button', { name: t.meet.close, exact: true }).click();

      await page.getByRole('button', { name: b.short.replace('{{count}}', '20') }).click();
      await expect(page.getByText(b.ready)).toBeVisible();
      await expect(title).toHaveCount(0);
      await shot(page, '5y-back-short', info.project.name, lang);
    });
    test(`back after a trip: short and hard, with a clock (${lang})`, async ({ page }, info) => {
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      const name = { de: 'Kurz und hart', en: 'Short and hard' }[lang];
      const named = (id: string) => library.find((e) => e.id === id)!.name[lang];
      await runSetup(page, lang, [['saturday', 'morning']], ['yoga']);
      await expect(page.locator('#today-title')).toBeVisible();
      const me = await firstRow<{ id: string }>(page, 'profiles');
      await seed(page, {
        loggedActivities: ['2026-10-28', '2026-11-02', '2026-11-05', '2026-11-08'].map((d, i) => ({
          id: `old-${i}`,
          profileId: me.id,
          activityTypeId: 'yoga',
          start: `${d}T18:00`,
          durationMin: 60,
          source: 'manual',
        })),
      });
      const offer = page.getByRole('button', { name: t.back.hard.replace('{{count}}', '11') });
      await expect(offer).toBeVisible();
      await check('5z-back-offer-hard');
      await offer.click();
      await expect(page.getByText(t.back.hardReady)).toBeVisible();
      await page.getByRole('link', { name: t.workout.open }).first().click();
      await expect(page.getByRole('heading', { name, exact: true })).toBeFocused();
      await expect(page.locator('.interval-plan li')).toHaveCount(11);
      await check('5z-hard-plan');

      const at = (sec: number) => page.clock.setFixedTime(new Date(2026, 10, 18, 10, 0, sec));
      const now = page.locator('#interval-now');
      const clock = page.getByRole('timer');
      await page.getByRole('button', { name: t.workout.start }).click();
      await expect(now).toHaveText(t.intervals.warmUp);
      await expect(clock).toHaveText('1:00');
      await at(75);
      await expect(now).toHaveText(named('burpee'));
      await expect(clock).toHaveText('0:45');
      await check('5z-hard-run');
      // Paused, the clock stands still.
      await page.getByRole('button', { name: t.intervals.pause, exact: true }).click();
      await at(300);
      await expect(clock).toHaveText('0:45');
      await page.getByRole('button', { name: t.intervals.resume, exact: true }).click();
      await at(345);
      await expect(now).toHaveText(t.intervals.easy);
      await expect(page.getByText(t.intervals.next.replace('{{name}}', named('high-knees')))).toBeVisible();
      await check('5z-hard-easy');
      await at(300 + 660);
      await expect(page.getByRole('heading', { name: t.workout.finishedTitle })).toBeFocused();
      await page.getByRole('button', { name: t.workout.log }).click();
      await expect(page.locator('#today-title')).toBeVisible();
      const log = await firstRow<{ id: string }>(page, 'loggedActivities');
      expect(log).toBeDefined();
    });
    test(`variations of a sport share a row in the week and a record in the crate (${lang})`, async ({
      page,
    }, info) => {
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await runSetup(page, lang, [['wednesday', 'evening']], ['home']);
      await expect(page.locator('#today-title')).toBeVisible();
      const { id } = await firstRow<{ id: string }>(page, 'profiles');
      const planned = (activityTypeId: string, day: number, over = {}) => ({
        id: `${activityTypeId}-${day}`,
        profileId: id,
        start: `2026-11-${day}T18:00`,
        activityTypeId,
        durationMin: 30,
        status: 'accepted',
        why: { de: 'Deine eigene Einheit', en: 'Your own session' },
        ...over,
      });
      await clear(page, 'plannedSessions');
      await seed(page, {
        plannedSessions: [
          planned('bodyweight-vigorous', 18, { coachId: 'coach' }),
          planned('bodyweight-moderate', 20, { workout: { templateId: 'full-body', exerciseIds: ['push-up'] } }),
          planned('amrap', 19),
          planned('tabata', 21),
        ],
      });
      await tab(page, t.nav.week).click();
      await page.reload();
      const bodyweight = lang === 'de' ? 'Körpergewichtstraining' : 'Bodyweight workout';
      const intervals = lang === 'de' ? 'Intervall-Workout' : 'Interval workout';
      const rows = page.locator('.week-pads > .pad-name');
      const row = (name: string) => rows.filter({ has: page.locator('.lane-name', { hasText: name }) });
      await expect(row(bodyweight)).toHaveCount(1);
      await expect(row(bodyweight).locator('.lane-kinds')).toContainText('Freeletics');
      await expect(row(bodyweight).locator('.lane-kinds > span')).toHaveCount(2);
      await expect(row(intervals)).toHaveCount(1);
      await expect(row(intervals).locator('.lane-kinds')).toContainText('Tabata');
      await check('44a-one-row');

      // In the crate: one record, and the kind is picked inside.
      await tab(page, t.nav.path).click();
      const picker = page.getByLabel(t.crate.sport.all);
      const weights = lang === 'de' ? 'Training mit Gewichten' : 'Weight training';
      await expect(picker.getByRole('option', { name: weights, exact: true })).toHaveCount(1);
      await expect(picker.getByRole('option', { name: bodyweight })).toHaveCount(0);
      await picker.selectOption({ label: weights });
      await page.getByRole('button', { name: t.crate.look.replace('{{name}}', weights) }).click();
      const kind = page.getByLabel(t.crate.sport.kind);
      await expect(kind.getByRole('option')).toHaveCount(2);
      await kind.selectOption('weight-training-vigorous');
      await expect(kind).toHaveValue('weight-training-vigorous');
      await check('44b-one-record');
    });

    test(`an AMRAP is mixed anew, counted in rounds and kept (${lang})`, async ({ page }, info) => {
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await runSetup(page, lang, [['wednesday', 'evening']], ['yoga']);
      await expect(page.locator('#today-title')).toBeVisible();
      const { id } = await firstRow<{ id: string }>(page, 'profiles');
      const planned = (activityTypeId: string, start: string) => ({
        id: activityTypeId,
        profileId: id,
        start,
        activityTypeId,
        durationMin: 45,
        status: 'accepted',
        why: { de: 'Deine eigene Einheit', en: 'Your own session' },
      });
      await seed(page, { plannedSessions: [planned('amrap', '2026-11-18T12:00')] });

      // The session asks what to train with, and an AMRAP fits it best.
      await page.getByRole('link', { name: t.means.question }).click();
      const main = page.getByRole('main');
      await expect(page.locator('.workout-choices > li').first()).toContainText('AMRAP');
      await page.getByRole('button', { name: t.means.takeLabel.replace('{{name}}', 'AMRAP') }).click();
      await expect(page.getByRole('heading', { name: 'AMRAP', level: 2 })).toBeVisible();
      await expect(main.locator('.muted').first()).toContainText(t.today.minutes.replace('{{count}}', '10'));
      const moves = page.locator('.round-list > li');
      await expect(moves).toHaveCount(3);
      const seen = new Set([await page.locator('.round-list').innerText()]);
      for (let i = 0; i < 4; i++) {
        const before = await page.locator('.round-list').innerText();
        await page.getByRole('button', { name: t.means.mix }).click();
        await expect(page.locator('.round-list')).not.toHaveText(before, { useInnerText: true });
        seen.add(await page.locator('.round-list').innerText());
      }
      expect(seen.size).toBeGreaterThan(3);
      await expect(main.getByRole('status')).toHaveText(t.means.mixed);
      await check('43a-amrap');

      // Past the first steps, a kettlebell at home comes into some mixes, and one tap goes without (#357).
      const askGear = page.getByRole('link', { name: t.means.askGear });
      await expect(askGear).toHaveCount(0);
      const me = await firstRow<{ id: string }>(page, 'profiles');
      await seed(page, { profiles: [{ ...me, level: 'intermediate' }] });
      await page.reload();
      await expect(askGear).toHaveAttribute('href', '#/ich/geraete');
      const home = await firstRow<{ id: string }>(page, 'households');
      await seed(page, { households: [{ ...home, gear: ['kettlebell'] }] });
      await page.reload();
      await expect(moves).toHaveCount(3);
      await expect(askGear).toHaveCount(0);
      const bare = page.getByRole('button', { name: t.means.mixBare });
      for (let i = 0; i < 12 && (await bare.count()) === 0; i++) {
        const before = await page.locator('.round-list').innerText();
        await page.getByRole('button', { name: t.means.mix, exact: true }).click();
        await expect(page.locator('.round-list')).not.toHaveText(before, { useInnerText: true });
      }
      await expect(main.locator('.muted').first()).toContainText(t.equipment.kettlebell);
      await check('46a-amrap-kettlebell');
      await bare.click();
      await expect(bare).toHaveCount(0);
      await expect(main.locator('.muted').first()).not.toContainText(t.equipment.kettlebell);

      const at = (sec: number) => page.clock.setFixedTime(new Date(2026, 10, 18, 10, 0, sec));
      const clock = page.getByRole('timer');
      await page.getByRole('button', { name: t.workout.start }).click();
      await expect(clock).toHaveText('10:00');
      const round = page.getByRole('button', { name: t.rounds.done });
      for (let i = 0; i < 3; i++) await round.click();
      await page.getByRole('button', { name: t.rounds.back }).click();
      await expect(main.getByRole('status')).toHaveText(t.rounds.count_other.replace('{{count}}', '2'));
      await at(75);
      await expect(clock).toHaveText('8:45');
      await check('43b-amrap-run');
      await at(601);
      await expect(page.getByRole('heading', { name: t.workout.finishedTitle })).toBeFocused();
      await check('43c-amrap-finished');
      await page.getByRole('button', { name: t.workout.log }).click();
      await expect(page.locator('#today-title')).toBeVisible();
      const kept = await firstRow<{ status: string; workout: { rounds: number; reps: number[] } }>(
        page,
        'plannedSessions',
      );
      expect(kept).toMatchObject({ status: 'done', workout: { rounds: 2 } });
      expect(kept.workout.reps).toHaveLength(3);

      // An EMOM has a number for each minute.
      await seed(page, { plannedSessions: [planned('emom', '2026-11-18T13:00')] });
      await page.goto('./#/workout/emom');
      await page.getByRole('button', { name: t.means.takeLabel.replace('{{name}}', 'EMOM') }).click();
      await expect(moves).toHaveCount(4);
      await check('43d-emom');
      await page.getByRole('button', { name: t.workout.start }).click();
      await expect(page.getByText(t.rounds.minute.replace('{{n}}', '1').replace('{{total}}', '12'))).toBeVisible();
      await expect(clock).toHaveText('1:00');
      await check('43e-emom-run');
    });
    test(`plain mode: numbers without the game, a partly done week (${lang})`, async ({ page }, info) => {
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await runSetup(
        page,
        lang,
        [
          ['friday', 'evening'],
          ['saturday', 'morning'],
        ],
        ['yoga'],
      );
      await expect(page.locator('#today-title')).toBeVisible();
      const me = await firstRow<{ id: string }>(page, 'profiles');
      const on = (days: string[]) =>
        days.map((d) => ({
          id: `old-${d}`,
          profileId: me.id,
          activityTypeId: 'yoga',
          start: `${d}T18:00`,
          durationMin: 60,
          source: 'manual',
        }));
      await seed(page, {
        profiles: [{ ...me, goals: [{ kind: 'sessions', target: 4 }] }],
        // Three of four, all four, none, and one so far this week.
        loggedActivities: on([
          ...['2026-10-20', '2026-10-21', '2026-10-22', '2026-10-24'],
          ...['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-07'],
          ...['2026-11-09', '2026-11-11', '2026-11-13'],
          '2026-11-17',
        ]),
      });
      await page.reload();
      await expect(page.locator('.track-card')).toHaveCount(1);

      await tab(page, t.nav.me).click();
      const card = page.locator('.card.game');
      const threeOfFour = t.weeks.sessions.replace('{{done}}', '3').replace('{{target}}', '4');
      const weeksPage = async () => {
        await card.getByRole('link', { name: t.weeks.link }).click();
        await expect(page).toHaveTitle(title(t.weeks.title));
        const rows = page.locator('.history-rows > li');
        await expect(rows).toHaveCount(5);
        await rows.nth(1).getByRole('button').click();
        await expect(rows.nth(1)).toContainText(threeOfFour);
        await rows.nth(3).getByRole('button').click();
        await expect(rows.nth(3)).toContainText(t.weeks.quiet);
        await tab(page, t.nav.me).click();
      };
      await check('5z-weeks-game');
      await weeksPage();
      await card.getByRole('link', { name: t.game.toPlain }).click();
      const plain = page.getByRole('radio', { name: t.mode.simple.name });
      await expect(plain).not.toBeChecked();
      await plain.check();
      await check('5z-plain-choice');

      await tab(page, t.nav.me).click();
      await weeksPage();
      await expect(card.locator('.figures dd').last()).toHaveText('2');
      await expect(card.getByText('XP')).toHaveCount(0);
      await expect(card.locator('.badges')).toHaveCount(0);
      await check('5z-plain-me');
      await tab(page, t.nav.today).click();
      await expect(page.locator('#today-title')).toBeVisible();
      await expect(page.locator('.week-card')).toBeVisible();
      await expect(page.locator('.track-card')).toHaveCount(0);
      await check('5z-plain-today');
      await tab(page, t.nav.path).click();
      await expect(goalOf(page).getByRole('button', { name: t.mixer.aim })).toBeVisible();
      await expect(page.locator('.stage.plain')).toBeVisible();
      // Lean: the shelves wait behind a button.
      await expect(page.locator('.shelf')).toHaveCount(0);
      await expect(page.locator('.guide')).toBeVisible();
      await check('5z-plain-discover-first');
      await page.getByRole('button', { name: t.guide.browse }).click();
      await expect(page.locator('.shelf h3').first()).toBeFocused();
      await expect(page.locator('.shelf')).toHaveCount(3);
      await expect(page.getByRole('link', { name: t.crate.track.title })).toHaveCount(0);
      await check('5z-plain-discover');

      // Switching back brings everything back.
      await openMe(page, lang, 'band');
      await page.getByRole('radio', { name: t.mode.smart.name }).check();
      await tab(page, t.nav.me).click();
      await expect(card.getByText('XP').first()).toBeVisible();
    });
    test(`a week that is different: other times, a day away, less to do (${lang})`, async ({ page }, info) => {
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await runSetup(
        page,
        lang,
        [
          ['wednesday', 'evening'],
          ['friday', 'evening'],
          ['saturday', 'morning'],
        ],
        ['yoga'],
      );
      // From Heute the form opens at once.
      await page.getByRole('link', { name: t.other.title }).click();
      const card = page.locator('.other-week');
      await expect(card.getByRole('heading', { name: t.other.title })).toBeFocused();
      // Wednesday is today, so Monday and Tuesday are not asked any more.
      await expect(card.locator('.slot')).toHaveCount(15);
      await expect(card.locator('.slot[aria-pressed="true"]')).toHaveCount(3);
      const slotIn = (day: 'friday' | 'saturday', part: 'morning' | 'evening') =>
        card.getByRole('button', {
          name: t.setup.times.slot
            .replace('{{day}}', DAY_NAMES[lang][day])
            .replace('{{part}}', t.setup.times.parts[part]),
        });
      await slotIn('friday', 'evening').click();
      await card.getByRole('button', { name: DAY_NAMES[lang].saturday, exact: true }).click();
      await card.getByRole('checkbox').check();
      await check('6d-week-different');
      await card.getByRole('button', { name: t.other.save }).click();

      // What is planned stays until the person says so; Friday no longer fits, so it is ticked.
      await expect(card.getByRole('heading', { name: t.other.outTitle })).toBeFocused();
      await expect(card.getByRole('checkbox', { checked: true })).toHaveCount(1);
      await check('6e-week-different-out');
      await card.getByRole('button', { name: t.other.takeOut_one.replace('{{count}}', '1') }).click();
      await expect(page.getByText(t.other.takenOut_one.replace('{{count}}', '1'))).toBeVisible();
      await expect(card).toContainText(t.other.away);
      await expect(card).toContainText(t.other.lighterShort);
      await check('6f-week-different-saved');
      const saved = await firstRow<{ otherWeeks: { week: string; lighter: boolean; days: object[] }[] }>(
        page,
        'profiles',
      );
      expect(saved.otherWeeks).toMatchObject([
        {
          week: '2026-11-16',
          lighter: true,
          days: [
            { day: 5, windows: [] },
            { day: 6, away: true },
          ],
        },
      ]);

      // Next week is as usual, and this one can be again.
      await page.getByRole('button', { name: t.plan.nextWeek }).click();
      await expect(card).toHaveCount(0);
      await expect(page.getByRole('button', { name: t.other.titleNext })).toBeVisible();
      await page.getByRole('button', { name: t.plan.thisWeek }).click();
      await card.getByRole('button', { name: t.other.reset }).click();
      await expect(page.getByText(t.other.back)).toBeVisible();
      await expect(page.getByRole('button', { name: t.other.title })).toBeVisible();
    });

    test(`setup: Weekbeat starts the week, plain, and on to Garmin (${lang})`, async ({ page }, info) => {
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      const w = t.setup.wishes;
      const next = page.getByRole('button', { name: t.common.next, exact: true });
      const answer = (text: string) => page.locator('.choice').filter({ hasText: text }).getByRole('radio');
      const watch = page.getByRole('group', { name: w.garmin.title });
      await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
      await page.goto('/');
      await page.getByRole('button', { name: t.setup.start }).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click(); // no goal yet
      await next.click();
      await slot(page, lang, 'friday', 'evening').click();
      await next.click();
      await answer(w.level.regular.text).check();
      await answer(w.plan.auto.text).check();
      await answer(t.mode.simple.text).check();
      await watch.getByRole('button', { name: t.common.yes }).click();
      await expect(setupStatus(page)).toHaveText(w.garmin.yes);
      await check('2f-wishes-changed');
      await next.click();
      // Back from the check: the answers are still there.
      await page.getByRole('button', { name: t.common.back }).click();
      await expect(answer(w.level.regular.text)).toBeChecked();
      await expect(answer(w.plan.auto.text)).toBeChecked();
      await expect(answer(t.mode.simple.text)).toBeChecked();
      await next.click();
      await answerHealth(page, lang, 'no');
      await expect(page.getByRole('button', { name: t.setup.also.watch })).toHaveCount(0);
      await check('3d-week-garmin');
      await page.getByRole('button', { name: t.setup.week.acceptGarmin }).click();

      // The page to connect asks for the consent; nothing is connected before.
      await expect(page.getByRole('heading', { name: t.garmin.title })).toBeVisible();
      await expect(page.getByRole('button', { name: t.garmin.connect })).toBeDisabled();
      expect(await firstRow(page, 'connectors')).toBeUndefined();
      expect(await firstRow(page, 'profiles')).toMatchObject({
        level: 'intermediate',
        autoPlan: true,
        game: { enabled: false },
      });
      expect(await firstRow(page, 'plannedSessions')).toMatchObject({ status: 'accepted' });
    });

    test(`setup: any sport, own hours and length, then straight to the places (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, project, lang);
      };
      const next = page.getByRole('button', { name: t.common.next, exact: true });
      await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
      await page.goto('/');
      await page.getByRole('button', { name: t.setup.start }).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click(); // no goal yet
      await page.getByRole('button', { name: t.setup.likes.more }).click();
      const names = { de: ['Radfahren', 'Handball'], en: ['Cycling', 'Handball'] }[lang];
      const other = page.getByLabel(t.setup.likes.other);
      for (const id of ['cycling', 'handball']) {
        await other.selectOption(id);
        await page.getByRole('button', { name: t.setup.likes.add, exact: true }).click();
      }
      for (const name of names)
        await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.setup-tell')).toContainText(names[0]!);
      await expect(page.getByText(t.setup.likes.own.replace('{{sports}}', names[1]!))).toBeVisible();
      await check('1c-setup-any-sport');
      await next.click();
      await slot(page, lang, 'friday', 'evening').click();
      await slot(page, lang, 'saturday', 'morning').click();
      await page.getByText(t.setup.hours.title).click();
      const evening = t.setup.hours.from.replace('{{name}}', t.setup.hours.evening);
      await page.getByLabel(evening).selectOption('20:00');
      await page.getByRole('button', { name: t.setup.week.minutes_other.replace('{{count}}', '60') }).click();
      await page.getByRole('button', { name: t.setup.times.perWeek.replace('{{count}}', '6') }).click();
      await check('2c-setup-hours');
      await next.click();
      await next.click();
      await answerHealth(page, lang, 'no');
      await expect(page.locator('.setup-session')).not.toHaveCount(0);
      await expect(page.locator('.setup-session').first()).toContainText('60');
      await check('3c-setup-also');
      await page.getByRole('button', { name: t.setup.also.membership }).click();
      await expect(page).toHaveTitle(title(t.nav.places));
      const saved = await firstRow<{ hobbies: string[]; preferredSessionMin: number }>(page, 'profiles');
      expect(saved).toMatchObject({ hobbies: ['cycling', 'handball'], preferredSessionMin: 60 });
      const { windows } = await firstRow<{ windows: object[] }>(page, 'availability');
      expect(windows).toContainEqual({ day: 5, from: '20:00', to: '22:00' });
    });

    test(`the sports of #280: in the setup, on "Heute" and among the likes (${lang})`, async ({ page }, info) => {
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
      await page.goto('/');
      await page.getByRole('button', { name: t.setup.start }).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click(); // no goal yet
      await page.getByRole('button', { name: t.setup.likes.more }).click();
      const other = page.getByLabel(t.setup.likes.other);
      await expect(other.locator(`optgroup[label="${t.activityCategories.other}"] option`)).toHaveCount(5);
      for (const id of ['trampoline', 'padel', 'wheelchair-basketball']) {
        await other.selectOption(id);
        await page.getByRole('button', { name: t.setup.likes.add, exact: true }).click();
      }
      await check('1d-setup-new-sports');

      await quickSetup(page, lang);
      const alex = await firstRow<{ id: string }>(page, 'profiles');
      await seed(page, {
        profiles: [{ ...alex, hobbies: ['trampoline', 'padel'] }],
        plannedSessions: [
          {
            id: 'jump',
            profileId: alex.id,
            activityTypeId: 'trampoline',
            start: '2026-11-18T19:00',
            durationMin: 45,
            status: 'accepted',
            why: { de: 'Deine Wahl.', en: 'Your choice.' },
          },
        ],
      });
      await tab(page, t.nav.today).click();
      await expect(page.getByText(lang === 'de' ? 'Trampolinspringen' : 'Trampoline').first()).toBeVisible();
      await check('1e-today-new-sport');
      await openMe(page, lang, 'sportarten');
      await expect(page.locator('.hobby-kind summary', { hasText: `${t.activityCategories.other} (1)` })).toBeVisible();
      await check('1f-likes-new-sports');
    });

    test(`setup: a fixed date stands in every week, the rest goes around it (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, project, lang);
      };
      const next = page.getByRole('button', { name: t.common.next, exact: true });
      await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
      await page.goto('/');
      await page.getByRole('button', { name: t.setup.start }).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click(); // no goal yet
      await tile(page, t.setup.tiles.yoga.label).click();
      await page.getByRole('button', { name: t.setup.likes.more }).click();
      await page.getByLabel(t.setup.likes.other).selectOption('handball');
      await page.getByRole('button', { name: t.setup.likes.add, exact: true }).click();
      // Asked right there, because handball only has dates of its own; the new row starts with it.
      await page.getByRole('button', { name: t.fixed.add }).click();
      await expect(page.getByLabel(t.fixed.what)).toHaveValue('handball');
      await page.getByLabel(t.fixed.day, { exact: true }).selectOption('4');
      await page.getByLabel(t.fixed.time, { exact: true }).fill('20:15');
      await page.getByLabel(t.fixed.length, { exact: true }).selectOption('90');
      await check('2d-setup-fixed-date');
      await next.click();
      await slot(page, lang, 'friday', 'evening').click();
      await slot(page, lang, 'saturday', 'morning').click();
      await next.click();
      await next.click();
      await answerHealth(page, lang, 'no');
      const own = page.locator('.setup-session').filter({ hasText: 'Handball' });
      await expect(own).toHaveCount(1);
      await expect(own).toContainText('20:15');
      await own.click();
      await expect(page.getByText(t.fixed.stays)).toBeVisible();
      await check('3d-setup-fixed-date');
      await page.getByRole('button', { name: t.setup.week.accept }).click();
      // Next week has it as well, proposed as it is.
      await page.locator('a[href="#/woche"]').first().click();
      await page.getByRole('button', { name: t.plan.nextWeek }).click();
      await page.getByRole('button', { name: t.plan.make }).click();
      await page.locator('.strip-day').filter({ hasText: 'Handball' }).click();
      const why = { de: 'Dein fester Termin.', en: 'Your fixed date.' }[lang];
      await expect(page.getByText(why).first()).toBeVisible();
      await check('6c-week-fixed-date');

      // Changed later under "Ich", saved at once.
      await page.goto('/#/ich/zeiten');
      await page.getByLabel(t.fixed.day, { exact: true }).selectOption('2');
      await check('33c-me-fixed-dates');
      const saved = await firstRow<{ fixedDates: object[] }>(page, 'profiles');
      expect(saved.fixedDates).toMatchObject([{ activityTypeId: 'handball', day: 2, time: '20:15', durationMin: 90 }]);
      await page.locator('.fixed-dates li button').click();
      await expect(page.locator('.fixed-dates li')).toHaveCount(0);
    });

    test(`setup with Freeletics: the Coach days are asked, planned and kept (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, project, lang);
      };
      const next = page.getByRole('button', { name: t.common.next, exact: true });
      const day = (d: string) => page.getByRole('button', { name: d, exact: true });
      const [thu, sat] = lang === 'de' ? ['Donnerstag', 'Samstag'] : ['Thursday', 'Saturday'];
      await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
      await page.goto('/');
      await page.getByRole('button', { name: t.setup.start }).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click(); // no goal yet
      await tile(page, t.setup.tiles.mtb.label).click();
      await tile(page, t.setup.tiles.freeletics.label).click();
      await day(thu!).click();
      await next.click();
      await expect(page.getByRole('alert')).toHaveText(t.setup.coach.error);
      await day(sat!).click();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await check('1c-likes-freeletics');
      await next.click();

      // Both days are ticked already; two more, one of them stays free.
      await expect(page.getByText(t.setup.coach.times)).toBeVisible();
      await expect(slot(page, lang, 'saturday', 'evening')).toHaveAttribute('aria-pressed', 'true');
      await slot(page, lang, 'wednesday', 'evening').click();
      await slot(page, lang, 'friday', 'evening').click();
      await check('2b-times-freeletics');
      await next.click();
      await next.click();
      await answerHealth(page, lang, 'no');
      await expect(page.getByText(t.setup.step.replace('{{n}}', '6').replace('{{of}}', '6'))).toBeVisible();
      const sessions = page.locator('.setup-session');
      await expect(sessions.filter({ hasText: 'Freeletics' })).toHaveCount(2);
      await expect(page.getByText(t.setup.week.needsCoach)).toHaveCount(0);
      await expect(page.locator('.setup-week .possible')).toHaveCount(1);
      // A Coach day can move this week, but stays Freeletics.
      await sessions.filter({ hasText: 'Freeletics' }).first().getByRole('button').first().click();
      await expect(page.getByText(t.setup.week.coachSet)).toBeVisible();
      await expect(page.getByRole('button', { name: t.setup.week.swap })).toHaveCount(0);
      await expect(page.getByRole('group', { name: t.setup.week.moveTo }).getByRole('button')).toHaveCount(1);
      await check('3b-week-freeletics');
      await page.getByRole('button', { name: t.setup.week.accept }).click();
      await expect(page).toHaveTitle(title(t.nav.today));

      // The week is planned: suggesting more is there, but not the main button.
      await tab(page, t.nav.week).click();
      await expect(page.getByRole('button', { name: t.plan.make })).toHaveCount(0);
      await expect(page.getByRole('button', { name: t.plan.more })).toHaveClass('ghost');
      await check('4b-week-planned');
    });

    test(`band: personal start, kilometres and strength side by side, back to simple (${lang})`, async ({
      page,
    }, info) => {
      test.setTimeout(60_000);
      const project = info.project.name;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, project, lang);
      };
      await runSetup(
        page,
        lang,
        [
          ['monday', 'evening'],
          ['wednesday', 'evening'],
          ['friday', 'evening'],
          ['saturday', 'morning'],
        ],
        ['mtb', 'yoga'],
      );

      // Everyone starts with Weekbeat in the lead and on Heute (#220, #358); several goals are a choice under "Ich".
      await expect(page).toHaveTitle(title(t.nav.today));
      await page.goto('/#/ich/band');
      await expect(page.getByRole('radio', { name: t.mode.smart.name })).toBeChecked();
      await page.getByRole('radio', { name: t.mode.hand.name }).check();

      // A suggestion from what Alex likes, nothing saved yet.
      const mtb = lang === 'de' ? 'Mountainbiken' : 'Mountain biking';
      const member = (name: string) => page.getByRole('group', { name, exact: true });
      await expect(page.getByRole('heading', { name: t.band.members })).toBeVisible();
      await expect(member(mtb).getByRole('radio', { name: t.band.lead })).toBeChecked();
      await check('29a-band-draft');

      // 40 km a week needs the usual round; strength comes in as a whole area.
      const field = (key: string, name: string) => page.getByLabel(key.replace('{{name}}', name), { exact: true });
      await field(t.band.unit, mtb).selectOption('distance');
      await field(t.band.target, mtb).fill('40');
      await field(t.band.usualKm, mtb).fill('20');
      await page.getByRole('button', { name: t.band.start }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.usual);
      await field(t.band.usualMin, mtb).fill('75');
      await page.getByLabel(t.band.add).selectOption('category:strength');
      await page.getByRole('button', { name: t.band.addButton }).click();
      await page.getByRole('button', { name: t.band.start }).click();
      await expect(page.getByText(t.band.saved)).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await check('29b-band');
      // A sport Weekbeat never proposes says so at once (#224); not kept here.
      await page.getByLabel(t.band.add).selectOption('activity:football');
      await page.getByRole('button', { name: t.band.addButton }).click();
      const football = lang === 'de' ? 'Fußball' : 'Football (soccer)';
      await expect(member(football)).toContainText(t.band.own);
      await expectTextFitsAt200(page);
      await page.getByRole('button', { name: t.band.remove.replace('{{name}}', football), exact: true }).click();

      // Next week is planned for all three, and says what each one gets.
      await tab(page, t.nav.week).click();
      await page.getByRole('button', { name: t.plan.nextWeek }).click();
      await page.getByRole('button', { name: t.plan.make }).click();
      await page.getByRole('button', { name: t.plan.acceptAll }).click();
      const week = page.getByRole('region', { name: t.band.title });
      const amount = t.band.planned.replace('{{amount}}', '40');
      await expect(week.getByRole('listitem').filter({ hasText: mtb })).toContainText(amount);
      // Two rides are not the same ride twice (#230).
      const long = page.locator('.day .session').filter({ hasText: `${mtb}, ${t.bigGoal.effort.long}` });
      await expect(long).toHaveCount(1);
      await check('29c-band-week');

      // Simple again: one goal; personal brings the band back.
      await openMe(page, lang, 'band');
      await page.getByRole('radio', { name: t.mode.simple.name }).check();
      await expect(page.getByLabel(t.profile.goalTarget)).toBeVisible();
      await expect(page.getByRole('heading', { name: t.band.members })).toHaveCount(0);
      await check('29d-simple');
      await page.getByRole('radio', { name: t.mode.hand.name }).check();
      await expect(field(t.band.target, mtb)).toHaveValue('40');
    });

    test(`privacy page before setup (${lang})`, async ({ page }, info) => {
      await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
      await page.goto('/');
      await expect(page.getByRole('heading', { name: t.setup.title })).toBeVisible();

      await page.getByRole('link', { name: t.privacy.link }).click();
      const heading = page.getByRole('heading', { name: t.privacy.title, level: 2 });
      await expect(heading).toBeFocused();
      await expect(page).toHaveTitle(title(t.privacy.title));
      await expect(page.getByRole('heading', { name: t.privacy.host.title })).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '0-privacy', info.project.name, lang);

      await page.getByRole('link', { name: t.privacy.back }).click();
      await expect(page.getByRole('heading', { name: t.setup.title })).toBeVisible();
    });

    test(`imprint page before setup (${lang})`, async ({ page }, info) => {
      await page.addInitScript((l) => localStorage.setItem('weekbeat.lang', l), lang);
      await page.goto('/');
      await expect(page.getByRole('heading', { name: t.setup.title })).toBeVisible();

      await page.getByRole('link', { name: t.imprint.link }).click();
      const heading = page.getByRole('heading', { name: t.imprint.title, level: 2 });
      await expect(heading).toBeFocused();
      await expect(page).toHaveTitle(title(t.imprint.title));
      await expect(page.getByRole('heading', { name: t.imprint.provider })).toBeVisible();
      await expect(page.getByRole('heading', { name: t.imprint.purpose.title })).toBeVisible();
      await expect(page.locator('address')).toContainText('München');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '0-imprint', info.project.name, lang);

      // The privacy page names the controller and links back to the imprint.
      await page.goto('/#/datenschutz');
      await expect(page.getByRole('heading', { name: t.privacy.controller.title })).toBeVisible();
      await page.getByRole('main').getByRole('link', { name: t.imprint.title }).click();
      await expect(page.getByRole('heading', { name: t.imprint.title, level: 2 })).toBeFocused();
    });
  });
}

for (const lang of ['de', 'en'] as const) {
  const t = T[lang];

  test.describe(`${lang} Sunday review`, () => {
    test.use({ locale: lang === 'de' ? 'de-DE' : 'en-GB' });

    test(`shows the look back on Sundays (${lang})`, async ({ page }, info) => {
      test.setTimeout(60_000);
      // Sunday 22 Nov 2026, 10:00 local: the last day of the week.
      await page.clock.setFixedTime(new Date(2026, 10, 22, 10, 0));
      // Quick setup: nothing picked, Monday evenings only, so nothing fits the rest of this Sunday.
      await runSetup(page, lang, [['monday', 'evening']]);
      await tab(page, t.nav.week).click();
      await expect(page.locator('.strip-day')).toHaveCount(7);

      // Nothing done yet: the review says so plainly, without blame.
      const review = page.getByRole('region', { name: t.review.title });
      await expect(review).toContainText(t.review.done_other.replace('{{count}}', '0'));
      await expect(review).toContainText(t.review.weekBefore_other.replace('{{count}}', '0'));
      await expectAccessible(page);

      // An unplanned activity counts and is named as unplanned.
      await page.getByRole('button', { name: t.manualLog.open }).click();
      await page.getByLabel(t.manualLog.duration).fill('40');
      await page.getByRole('button', { name: t.manualLog.save }).click();
      await expect(review).toContainText(t.review.done_one.replace('{{count}}', '1'));
      await expect(review).toContainText(t.review.unplanned_one.replace('{{count}}', '1'));
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '4d-review', info.project.name, lang);
    });
  });
}

/** Quick setup: nothing picked, Monday evenings only; ends on "Heute". */
/** Opens the extras that the simple style keeps behind one line on Heute. */
/** What the week page keeps below its days. */
async function openWeekMore(page: Page, lang: Lang) {
  await page.getByText(T[lang].week.more, { exact: true }).click();
}

async function openMore(page: Page, lang: Lang) {
  await expect(page.locator('section > .today-more > summary')).toContainText(T[lang].today.more);
  await page.locator('section > .today-more > summary').click();
}

/** The parts of "Entdecken": the stage with its room, the other goals, the crate, and the display that covers it. */
const signOf = (page: Page) => page.locator('.stage-sign');
const roomOf = (page: Page) => page.locator('.stage-room');
const goalOf = (page: Page) => page.locator('.goal-display');
const display = (page: Page) => page.locator('.stage-display');
const crateOf = (page: Page) => page.locator('.crate');
const shelfOf = (page: Page, shelf: 'big' | 'small' | 'goal' | 'challenge' | 'new' | 'only') =>
  page.locator(`[data-shelf="${shelf}"]`);
const spot = (page: Page, place: keyof typeof de.stage.place) => page.locator(`[data-place="${place}"]`);
const shownPad = (page: Page, id: string) => page.locator(`[data-shown="${id}"]`);

/** Opens what plays at a place of the stage, by its name. */
async function onStage(page: Page, place: keyof typeof de.stage.place, name: string) {
  await spot(page, place).click();
  const info = display(page).filter({ has: page.locator('#place-title') });
  await info.getByRole('button', { name }).first().click();
  await expect(display(page).locator('h3')).toContainText(name);
}

/** Opens the skill that plays on the stage. */
async function showSkill(page: Page) {
  await spot(page, 'skill').click();
  await display(page).locator('#place-title ~ .mixer-others button').first().click();
  await expect(shownPad(page, 'skill')).toBeVisible();
}

/** Pulls a record out of its shelf. */
async function pullRecord(page: Page, title: string) {
  const name = page.locator('strong').getByText(title, { exact: true });
  await crateOf(page).locator('.crate-cover').filter({ has: name }).click();
}

/** Empties one table, as if nothing had ever been saved there. */
async function clear(page: Page, table: string) {
  await page.evaluate(
    (name) =>
      new Promise<void>((res, rej) => {
        const r = indexedDB.open('weekbeat');
        r.onsuccess = () => {
          const tx = r.result.transaction(name, 'readwrite');
          tx.objectStore(name).clear();
          tx.oncomplete = () => {
            r.result.close();
            res();
          };
          tx.onerror = () => rej(tx.error!);
        };
      }),
    table,
  );
}

/** Finds a record in the crate and opens its page. */
async function openRecord(page: Page, lang: Lang, title: string) {
  await pullRecord(page, title);
  await crateOf(page)
    .getByRole('link', { name: T[lang].crate.look.replace('{{name}}', title) })
    .click();
}

async function quickSetup(page: Page, lang: Lang) {
  await runSetup(page, lang, [['monday', 'evening']]);
}

/** A small exercise pack built from a library entry, as a file for the file picker. */
function packFile(withLicence: boolean) {
  const base = library.find((e) => e.id === 'wall-sit')!;
  const source = {
    kind: 'pack',
    pack: 'Testpaket',
    licence: 'CC0-1.0',
    authors: ['Sam Beispiel'],
    changes: 'verbatim',
    retrieved: '2026-11-18',
  };
  if (!withLicence) delete (source as Partial<typeof source>).licence;
  const exercise = { ...base, id: 'test-wall-sit', name: { de: 'Wandsitzen (Paket)', en: 'Wall sit (pack)' }, source };
  const pack = { format: 'weekbeat-exercise-pack', version: 1, name: 'Testpaket', exercises: [exercise] };
  return { name: 'pack.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(pack)) };
}

for (const lang of ['de', 'en'] as const) {
  const t = T[lang];
  const ex = t.exercises;

  test.describe(`${lang} exercises`, () => {
    test.use({ locale: lang === 'de' ? 'de-DE' : 'en-GB' });

    test(`library, detail, sources and own exercises (${lang})`, async ({ page }, info) => {
      test.setTimeout(90_000);
      const project = info.project.name;
      const pushUp = library.find((e) => e.id === 'push-up')!.name[lang];
      const kneePushUp = library.find((e) => e.id === 'knee-push-up')!.name[lang];
      await quickSetup(page, lang);

      // Ich → Übungen: the whole library, filterable.
      await openSettings(page, lang);
      await page.getByRole('main').getByRole('link', { name: ex.title }).click();
      await expect(page.getByRole('heading', { name: ex.title, level: 2 })).toBeFocused();
      await expect(page).toHaveTitle(title(ex.title));
      await expect(tab(page, t.nav.me)).toHaveAttribute('aria-current', 'page');
      const list = page.locator('.exercise-list li');
      await expect(list).toHaveCount(library.length);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '20-exercises', project, lang);

      await page.getByLabel(ex.muscle).selectOption({ label: t.muscleGroups.chest });
      await expect(page.getByText(ex.count_other.replace('{{count}}', String(await list.count())))).toBeVisible();
      await expect(page.locator('.exercise-list strong').getByText(pushUp, { exact: true })).toBeVisible();
      await page.getByLabel(ex.equipmentFilter).selectOption({ label: t.equipment.kettlebell });
      await expect(page.getByText(ex.noMatch)).toBeVisible();
      await page.getByRole('button', { name: ex.resetFilters }).click();
      await expect(list).toHaveCount(library.length);

      // Detail: steps, muscles, the easier variant and the attribution; no doses.
      await page.locator('.exercise-list strong').getByText(pushUp, { exact: true }).click();
      await expect(page.getByRole('heading', { name: pushUp, level: 2 })).toBeFocused();
      await expect(page).toHaveTitle(title(pushUp));
      await expect(page.getByRole('heading', { name: ex.howTo })).toBeVisible();
      await expect(page.getByText(ex.changes.adapted)).toBeVisible();
      await expect(page.getByRole('link', { name: /wger/ }).first()).toHaveAttribute('href', /^https:\/\/wger\.de\//);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '21-exercise', project, lang);
      await page.getByRole('link', { name: ex.easier.replace('{{name}}', kneePushUp) }).click();
      await expect(page.getByRole('heading', { name: kneePushUp, level: 2 })).toBeFocused();

      // Sources: every library entry with its authors and licence.
      await page.getByRole('link', { name: ex.sourcesLink }).click();
      await expect(page.getByRole('heading', { name: ex.sources.title, level: 2 })).toBeFocused();
      await expect(page).toHaveTitle(title(ex.sources.title));
      await expect(page.locator('.source-list li')).toHaveCount(library.length);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '22-exercise-sources', project, lang);

      // An own exercise: name required, then saved, edited and removed.
      await page.getByRole('link', { name: `‹ ${ex.back}` }).click();
      await page.getByRole('button', { name: ex.addOwn }).click();
      await expect(page.getByRole('heading', { name: ex.form.new })).toBeFocused();
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByRole('alert')).toHaveText(ex.form.nameMissing);
      await page.getByLabel(ex.form.name).fill('Treppensteigen');
      await page.locator('form').getByLabel(ex.form.category).selectOption({ label: t.exerciseCategories.cardio });
      await page.getByRole('checkbox', { name: t.muscleGroups.calves }).check();
      await page.getByLabel(ex.form.steps).fill('Langsam hoch\nLangsam runter');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '23-own-exercise', project, lang);
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByRole('status').filter({ hasText: t.common.saved })).toBeVisible();
      await expect(list).toHaveCount(library.length + 1);

      await page.getByRole('link', { name: /^Treppensteigen/ }).click();
      await expect(page.getByRole('heading', { name: 'Treppensteigen', level: 2 })).toBeFocused();
      await expect(page.getByText(ex.ownSource)).toBeVisible();
      await expect(page.locator('.steps li')).toHaveText(['Langsam hoch', 'Langsam runter']);
      await page.getByRole('button', { name: t.common.editNamed.replace('{{name}}', 'Treppensteigen') }).click();
      await page.getByLabel(ex.form.note).fill('Im Treppenhaus');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByText('Im Treppenhaus')).toBeVisible();
      await page.getByRole('button', { name: t.common.removeNamed.replace('{{name}}', 'Treppensteigen') }).click();
      await page.getByRole('button', { name: t.common.removeConfirm }).click();
      await expect(page.getByRole('heading', { name: ex.title, level: 2 })).toBeVisible();
      await expect(page.getByRole('status').filter({ hasText: 'Treppensteigen' })).toBeVisible();
      await expect(list).toHaveCount(library.length);
    });

    test(`exercise pack import and removal (${lang})`, async ({ page }, info) => {
      test.setTimeout(60_000);
      await quickSetup(page, lang);
      await page.goto('/#/uebungen');
      const list = page.locator('.exercise-list li');
      await expect(list).toHaveCount(library.length);
      const picker = page.getByLabel(ex.pack.choose);

      // An entry without a licence: the whole pack is refused, nothing is written.
      await picker.setInputFiles(packFile(false));
      await expect(page.getByRole('alert')).toContainText(ex.pack.errors['bad-entry']);
      await expect(list).toHaveCount(library.length);

      // A valid pack: preview with licence and authors, then confirm.
      await picker.setInputFiles(packFile(true));
      const dialog = page.getByRole('alertdialog');
      await expect(dialog.locator('#pack-confirm')).toBeFocused();
      await expect(dialog.locator('#pack-confirm')).toHaveText(ex.pack.confirmTitle.replace('{{name}}', 'Testpaket'));
      await expect(dialog).toContainText(ex.pack.licences.replace('{{list}}', 'CC0 1.0'));
      await expect(dialog).toContainText('Sam Beispiel');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '24-exercise-pack', info.project.name, lang);
      await dialog.getByRole('button', { name: ex.pack.confirm }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Testpaket' })).toBeVisible();
      await expect(list).toHaveCount(library.length + 1);

      // The sources page lists the pack and can remove it again.
      await page.getByRole('link', { name: ex.sourcesLink }).click();
      await expect(page.getByRole('heading', { name: ex.sources.pack.replace('{{pack}}', 'Testpaket') })).toBeVisible();
      await page.getByRole('button', { name: ex.pack.remove.replace('{{name}}', 'Testpaket') }).click();
      await page.getByRole('button', { name: t.common.removeConfirm }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Testpaket' })).toBeVisible();
      await expect(page.locator('.source-list li')).toHaveCount(library.length);
    });
  });
}

for (const lang of ['de', 'en'] as const) {
  const t = T[lang];
  const w = t.workout;

  test.describe(`${lang} workout`, () => {
    test.use({ locale: lang === 'de' ? 'de-DE' : 'en-GB' });

    test(`built-in workout: overview, length, run-through, logged (${lang})`, async ({ page }, info) => {
      test.setTimeout(90_000);
      const project = info.project.name;
      // Nothing picked, Wednesday evenings: today (Wednesday 10:00) gets a built-in workout tonight.
      await runSetup(page, lang, [['wednesday', 'evening']]);

      const fullBody = lang === 'de' ? 'Ganzkörper-Kraft' : 'Full-body strength';
      // Tonight's window would hold two, but the first week takes one session a day (#190).
      await expect(page.getByRole('heading', { name: fullBody })).toHaveCount(1);
      await page.getByRole('link', { name: w.open }).first().click();
      await expect(page.getByRole('heading', { name: fullBody, level: 2 })).toBeFocused();
      await expect(page).toHaveTitle(title(fullBody));
      await expect(tab(page, t.nav.today)).toHaveAttribute('aria-current', 'page');
      await expect(page.getByText(w.sets.replace('{{min}}', '1').replace('{{max}}', '3'))).toBeVisible();
      // New to exercise: one set is enough in the first two weeks (#230).
      await expect(page.getByText(w.easyStart)).toBeVisible();
      await expect(page.getByText(w.stopOnPain)).toBeVisible();
      await expect(page.locator('.workout-list > li')).toHaveCount(7);

      // Length: a preset, then an own value; nothing below one minute.
      const minutes = (n: number) => t.today.minutes.replace('{{count}}', String(n));
      await page
        .getByRole('group', { name: w.length })
        .getByRole('button', { name: minutes(25) })
        .click();
      await expect(page.getByRole('main').getByRole('status')).toHaveText(w.lengthSaved.replace('{{count}}', '25'));
      await page.getByLabel(w.ownLength).fill('0');
      await page.getByRole('button', { name: w.applyLength }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.sessionMin);
      await page.getByLabel(w.ownLength).fill('30');
      await page.getByRole('button', { name: w.applyLength }).click();
      await expect(page.getByRole('main').getByRole('status')).toHaveText(w.lengthSaved.replace('{{count}}', '30'));
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12-workout', project, lang);

      // Guided run-through: own numbers, the rest in between, then on to the next exercise after one set.
      const at = (min: number, sec: number) => page.clock.setFixedTime(new Date(2026, 10, 18, 10, min, sec));
      const run = (n: number) =>
        w.runTitle.replace('{{name}}', fullBody).replace('{{n}}', String(n)).replace('{{total}}', '7');
      const number = page.locator('#workout-number');
      const reps = (list: string) => w.numbers.reps.replace('{{list}}', list);
      await page.getByRole('button', { name: w.start }).click();
      await expect(page.getByRole('heading', { name: run(1) })).toBeFocused();
      await expect(page.getByRole('button', { name: w.nextExercise })).toHaveCount(0);
      await expect(page.getByRole('timer')).toHaveCount(0);
      await number.fill('0');
      await page.getByRole('button', { name: w.setDone }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.reps);
      await number.fill('10');
      await page.getByRole('button', { name: w.setDone }).click();
      await expect(page.getByText(w.today.replace('{{numbers}}', reps('10')))).toBeVisible();
      await expect(number).toHaveValue('10');
      await at(0, 42);
      await expect(page.getByRole('timer')).toHaveText('0:42');
      await page.getByRole('button', { name: t.setDone.less }).click();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12b-workout-run', project, lang);
      await page.getByRole('button', { name: w.setDone }).click();
      await expect(page.getByText(w.today.replace('{{numbers}}', reps('10, 9')))).toBeVisible();

      // A rest of one minute, if the person wants one: it counts down, says so at the end and moves nothing on.
      await page.getByLabel(w.restClock.length).selectOption('60');
      await at(1, 0);
      await expect(page.getByRole('timer')).toHaveText('0:42');
      await at(2, 0);
      await expect(page.getByText(w.restClock.over)).toBeVisible();
      await expect(page.getByRole('timer')).toHaveText('0:00');

      // Back to a set and correct it.
      await page.getByRole('button', { name: w.setBack }).click();
      await expect(number).toHaveValue('9');
      await number.fill('8');
      await page.getByRole('button', { name: w.setDone }).click();
      await expect(page.getByText(w.today.replace('{{numbers}}', reps('10, 8')))).toBeVisible();
      await page.getByRole('button', { name: w.nextExercise }).click();
      await expect(page.getByRole('heading', { name: run(2) })).toBeFocused();
      await expect(number).toHaveValue('');

      // Interrupted: the page goes on after the last set with a number.
      await page.reload();
      await page.getByRole('button', { name: w.resume }).click();
      await expect(page.getByRole('heading', { name: run(1) })).toBeFocused();
      await expect(page.getByRole('heading', { name: /3 \(1–3/ })).toBeVisible();
      await page.getByRole('button', { name: w.stop }).click();
      await expect(page.getByRole('heading', { name: w.finishedTitle })).toBeFocused();
      await expect(page.locator('.workout-numbers')).toContainText(reps('10, 8'));
      await page.getByRole('button', { name: w.log }).click();
      await expect(page).toHaveTitle(title(t.nav.today));
      await expect(page.locator('.hero p.ok', { hasText: t.plan.statusDone })).toHaveCount(1);

      // The next workout with the same exercise shows them, and starts from them.
      const first = await firstRow<{ id: string; workout: object; start: string }>(page, 'plannedSessions');
      await seed(page, {
        plannedSessions: [{ ...first, id: 'next-one', start: '2026-12-04T18:00', status: 'accepted' }],
      });
      await page.clock.setFixedTime(new Date(2026, 11, 4, 18, 0));
      await page.goto('/#/workout/next-one');
      const lastTime = page.getByText(reps('10, 8'));
      await expect(lastTime).toBeVisible();
      // More than two weeks later the usual two sets are back.
      await expect(page.getByText(w.easyStart)).toHaveCount(0);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '12c-workout-last-time', project, lang);
      await page.getByRole('button', { name: w.start }).click();
      await expect(lastTime).toBeVisible();
      await expect(number).toHaveValue('10');
      await expect(page.getByText(w.numberFromLast)).toBeVisible();
      await page.getByRole('button', { name: w.setDone }).click();
      await expect(number).toHaveValue('8');
      // Stopping keeps a number typed just before, never one that was only filled in.
      await expect(page.getByText(w.today.replace('{{numbers}}', reps('10')))).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12d-workout-run-again', project, lang);
      await page.getByRole('button', { name: w.stop }).click();
      await expect(page.locator('.workout-numbers')).toContainText(reps('10, 8'));
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '12e-workout-numbers', project, lang);
      await expect(page.locator('.workout-numbers')).toContainText(new RegExp(`(^|\\D)${reps('10')}`));
      await page.getByRole('button', { name: w.backToSets }).click();
      await expect(page.getByRole('heading', { name: run(1) })).toBeFocused();
      await number.fill('12');
      await page.getByRole('button', { name: w.stop }).click();
      await expect(page.locator('.workout-numbers')).toContainText(reps('10, 12'));
    });
  });
}

for (const lang of ['de', 'en'] as const) {
  const t = T[lang];
  const m = t.means;

  test.describe(`${lang} bodyweight session`, () => {
    test.use({ locale: lang === 'de' ? 'de-DE' : 'en-GB' });

    test(`booked class: fixed in the week, deadline on Heute, cancelled (${lang})`, async ({ page }, info) => {
      test.setTimeout(90_000);
      const project = info.project.name;
      await runSetup(page, lang, [['wednesday', 'evening']]);
      const { id } = await firstRow<{ id: string }>(page, 'profiles');
      const place = {
        id: 'studio',
        name: 'Studio am Park',
        kind: 'partner',
        membershipIds: [],
        categories: [],
        equipment: [],
        bookingUrl: 'https://example.org/booking',
      };
      await seed(page, { places: [place] });
      await tab(page, t.nav.week).click();
      await page.getByRole('button', { name: t.editor.add }).click();
      await page.getByLabel(t.booking.is).check();
      await page.getByLabel(t.editor.what, { exact: true }).selectOption({ label: 'Yoga' });
      await page.getByLabel(t.logEditor.start, { exact: true }).fill('18:30');
      await page.getByLabel(t.logEditor.end, { exact: true }).fill('19:30');
      await page.getByLabel(t.booking.name, { exact: true }).fill('Yoga Flow');
      await page.getByLabel(t.booking.place, { exact: true }).selectOption({ label: 'Studio am Park' });
      await page.getByLabel(t.booking.cancelBy, { exact: true }).fill('2026-11-18T19:30');
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.cancelBy);
      await page.getByLabel(t.booking.cancelBy, { exact: true }).fill('2026-11-18T12:30');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '4g-booked-edit', project, lang);
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: t.editor.added })).toBeVisible();
      const own = page.locator('.day .session.accepted', { hasText: 'Yoga Flow' });
      await expect(own).toContainText('Yoga Flow');
      await expect(own).toContainText('12:30');
      await expect(own.getByRole('link', { name: 'Studio am Park' })).toHaveAttribute('href', place.bookingUrl);
      await expect(own.getByRole('button', { name: t.plan.move })).toHaveCount(0);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '4h-booked-week', project, lang);

      // Next Monday's class with a deadline today: Heute shows both, today's class as a card as well.
      await seed(page, {
        plannedSessions: [
          {
            id: 'monday',
            profileId: id,
            activityTypeId: 'pilates',
            start: '2026-11-23T08:00',
            durationMin: 45,
            status: 'accepted',
            why: { de: 'Gebuchter Kurs', en: 'Booked class' },
            booking: { cancelBy: '2026-11-18T20:00' },
          },
        ],
      });
      await tab(page, t.nav.today).click();
      const deadline = (time: string) => page.getByRole('region', { name: t.booking.today.replace('{{time}}', time) });
      await expect(deadline('12:30')).toContainText('Studio am Park');
      await expect(deadline('20:00')).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '4i-booked-today', project, lang);
      await deadline('12:30').getByRole('button').click();
      await expect(page.getByText(t.booking.dropped)).toBeVisible();
      await expect(deadline('12:30')).toHaveCount(0);
      await expect(page.locator('.hero', { hasText: 'Yoga Flow' })).toHaveCount(0);
    });

    test(`bodyweight session: Freeletics or a suggested workout, swap an exercise (${lang})`, async ({
      page,
    }, info) => {
      test.setTimeout(90_000);
      const project = info.project.name;
      await runSetup(page, lang, [['wednesday', 'evening']]);
      const { id } = await firstRow<{ id: string }>(page, 'profiles');
      await seed(page, {
        plannedSessions: [
          {
            id: 'open',
            profileId: id,
            start: '2026-11-18T12:00',
            activityTypeId: 'bodyweight-moderate',
            durationMin: 15,
            status: 'accepted',
            why: { de: 'Deine eigene Einheit', en: 'Your own session' },
          },
        ],
      });

      // Not chosen yet: the suggestions are there, and with 15 minutes the short workout fits best.
      await page.getByRole('link', { name: m.question }).click();
      const main = page.getByRole('main');
      const pick = page.getByRole('group', { name: m.question });
      const freeletics = pick.getByRole('button', { name: m.coach });
      const suggest = pick.getByRole('button', { name: m.suggest });
      await expect(freeletics).toHaveAttribute('aria-pressed', 'false');
      await expect(suggest).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('.workout-choices > li')).toHaveCount(13);
      await expect(page.locator('.workout-choices > li:visible')).toHaveCount(1);
      const short = lang === 'de' ? 'Kurz und rund' : 'Short and complete';
      await expect(page.locator('.workout-choices > li').first()).toContainText(short);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12c-means-open', project, lang);

      // Freeletics: three steps, no workout of its own.
      await freeletics.click();
      await expect(main.getByRole('status')).toHaveText(m.chosenCoach);
      await expect(page.getByRole('heading', { name: m.nameBodyweight, level: 2 })).toBeVisible();
      await expect(page.getByRole('heading', { name: m.stepsTitle })).toBeVisible();
      await expect(page.locator('.workout-list')).toHaveCount(0);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '12d-means-freeletics', project, lang);

      // A suggestion instead: the best fit at once, with its exercises; one of them swapped.
      await suggest.click();
      await expect(page.getByRole('heading', { name: short, level: 2 })).toBeVisible();
      const exercises = page.locator('.workout-list > li');
      await expect(exercises).toHaveCount(3);
      const first = exercises.first();
      const before = await first.getByRole('link').first().innerText();
      await first.locator('summary').click();
      const other = first.locator('details button').first();
      const after = await other.innerText();
      await other.click();
      await expect(first.getByRole('link').first()).toHaveText(after);
      await expect(main.getByRole('status')).toHaveText(m.swapped.replace('{{to}}', after).replace('{{from}}', before));
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12e-means-suggested', project, lang);

      // Another workout from the list; the week names the session by it and links here.
      await page.getByText(m.other).click();
      const gear = lang === 'de' ? 'Ganzkörper mit Band' : 'Full body with a band';
      await page.getByRole('button', { name: m.takeLabel.replace('{{name}}', gear) }).click();
      await expect(page.getByRole('heading', { name: gear, level: 2 })).toBeVisible();
      // The timed workout brings its own length (#230).
      const hard = lang === 'de' ? 'Kurz und hart' : 'Short and hard';
      await page.getByRole('button', { name: m.takeLabel.replace('{{name}}', hard) }).click();
      await expect(page.getByRole('heading', { name: hard, level: 2 })).toBeVisible();
      const line = main.locator('.muted').first();
      await expect(line).toContainText(t.today.minutes.replace('{{count}}', '11'));
      await freeletics.click();
      await expect(main.getByRole('status')).toHaveText(m.chosenCoach);
      await expect(line).toContainText(t.today.minutes.replace('{{count}}', '15'));
      await tab(page, t.nav.week).click();
      await expect(page.getByText(m.nameBodyweight).first()).toBeVisible();
      await page.getByRole('link', { name: m.howTo }).click();
      await page.getByRole('button', { name: t.plan.done, exact: true }).click();
      await expect(page).toHaveTitle(title(t.nav.today));
      await expect(page.locator('.hero', { hasText: m.nameBodyweight })).toContainText(t.plan.statusDone);

      // Gear at home: tapped once, says what it opens up; the workouts count as possible from now on.
      await openMe(page, lang, 'geraete');
      const gearCard = page.locator('section[aria-labelledby="gear-title"]');
      await expect(gearCard).toContainText(t.gear.none);
      await gearCard.getByRole('button', { name: t.gear.names.band }).click();
      await gearCard.getByRole('button', { name: t.gear.names.pullUpBar }).click();
      await expect(gearCard.getByRole('button', { name: t.gear.names.band })).toHaveAttribute('aria-pressed', 'true');
      await expect(gearCard).toContainText(gear);
      await expect(gearCard.getByRole('link')).toHaveAttribute('href', '#/reise');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12h-gear', project, lang);
      await page.reload();
      await expect(gearCard.getByRole('button', { name: t.gear.names.band })).toHaveAttribute('aria-pressed', 'true');
      await tab(page, t.nav.today).click();

      // The day after another Freeletics session: one question, filled in with the usual 15 minutes.
      const coach = {
        profileId: id,
        activityTypeId: 'bodyweight-vigorous',
        durationMin: 30,
        status: 'accepted',
        coachId: 'freeletics-coach',
        why: { de: 'Deine eigene Einheit', en: 'Your own session' },
      };
      await seed(page, {
        plannedSessions: [
          { ...coach, id: 'yesterday', start: '2026-11-17T18:00' },
          { ...coach, id: 'monday', start: '2026-11-16T18:00' },
        ],
        loggedActivities: [
          {
            id: 'watch',
            profileId: id,
            activityTypeId: 'weight-training',
            start: '2026-11-16T20:15',
            durationMin: 38,
            source: 'garmin',
            sourceRef: 'intervals:w1',
            device: 'Forerunner 255',
          },
        ],
      });
      const ask = page.getByRole('region', { name: t.coachDone.title });
      await expect(ask.locator('output')).toContainText('15');
      await ask.getByRole('button', { name: t.coachDone.more }).click();
      await expect(ask.locator('output')).toContainText('20');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12f-coach-done', project, lang);
      await ask.getByRole('button', { name: t.coachDone.done, exact: true }).click();
      await expect(page.getByText(t.coachDone.saved)).toBeVisible();

      // Monday's session has a recording at another time: offered as the answer, counted once.
      await expect(ask).toContainText('Garmin Forerunner 255');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12g-coach-recorded', project, lang);
      // Once each: (15 + 20 + 38) minutes, doubled as vigorous.
      await ask.getByRole('button', { name: t.coachDone.yes }).click();
      await expect(ask).toHaveCount(0);
      await tab(page, t.nav.me).click();
      const movement = page.getByRole('region', { name: t.movement.title });
      await expect(movement).toContainText('146');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12h-me-movement', project, lang);
    });
  });
}

/**
 * Open-Meteo answers from fixtures (no network in tests): the recorded town search, and a forecast for the clock's
 * week with thunderstorms on Thursday 19 Nov (WMO 95). Returns the URLs the app asked for.
 */
async function fakeOpenMeteo(page: Page): Promise<string[]> {
  const asked: string[] = [];
  const dates = ['2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24'];
  const forecast = {
    daily: {
      time: dates,
      weather_code: [3, 95, 61, 0, 2, 3, 71],
      temperature_2m_max: [9.4, 17.2, 8.1, 6.3, 5.5, 4.1, 1.2],
      temperature_2m_min: [2.1, 8.4, 3.3, -0.5, -1.2, -2, -3.4],
      precipitation_sum: [0, 6.2, 4.1, 0, 0, 0, 2],
      precipitation_probability_max: [5, 80, 65, 0, 10, 15, 60],
    },
  };
  await page.route('https://geocoding-api.open-meteo.com/**', async (r) => {
    asked.push(r.request().url());
    await r.fulfill({ json: geocoding, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route('https://api.open-meteo.com/**', async (r) => {
    asked.push(r.request().url());
    await r.fulfill({ json: forecast, headers: { 'access-control-allow-origin': '*' } });
  });
  return asked;
}

for (const lang of ['de', 'en'] as const) {
  const t = T[lang];
  const w = t.weather;

  test.describe(`${lang} weather`, () => {
    test.use({ locale: lang === 'de' ? 'de-DE' : 'en-GB' });

    test(`weather: town search, forecast in the week, thunderstorm note (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      const asked = await fakeOpenMeteo(page);
      await quickSetup(page, lang);
      // A jog already planned for Thursday evening, outdoors.
      await page.evaluate(async () => {
        const idb = await new Promise<IDBDatabase>((res, rej) => {
          const r = indexedDB.open('weekbeat');
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
        });
        const profiles = await new Promise<{ id: string }[]>((res, rej) => {
          const r = idb.transaction('profiles').objectStore('profiles').getAll();
          r.onsuccess = () => res(r.result as { id: string }[]);
          r.onerror = () => rej(r.error);
        });
        const tx = idb.transaction('plannedSessions', 'readwrite');
        tx.objectStore('plannedSessions').put({
          id: 'seed-jog',
          profileId: profiles[0]!.id,
          activityTypeId: 'jogging',
          start: '2026-11-19T18:00',
          durationMin: 30,
          why: { de: 'Eigene Einheit', en: 'Own session' },
          status: 'accepted',
        });
        await new Promise<void>((res, rej) => {
          tx.oncomplete = () => res();
          tx.onerror = () => rej(tx.error);
        });
        idb.close();
      });
      await page.reload();

      // Off by default: nothing was sent yet.
      await openMe(page, lang, 'verbindungen');
      const card = page.locator('.weather-card');
      await expect(card.getByRole('heading', { name: w.title })).toBeVisible();
      expect(asked).toEqual([]);
      await card.getByText(w.sendsTitle).click();
      await expect(card).toContainText('api.open-meteo.com');
      await card.getByLabel(w.town).fill('München');
      await card.getByRole('button', { name: w.search }).click();
      const munich = card.getByRole('button', { name: 'München, Bayern, Deutschland' });
      await expect(munich).toBeVisible();
      await card.scrollIntoViewIfNeeded();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '30a-weather-search', project, lang);
      await munich.click();
      await expect(card.getByRole('status')).toHaveText(w.saved.replace('{{place}}', 'München, Bayern, Deutschland'));
      await expect(card.getByRole('button', { name: w.turnOff })).toBeVisible();

      // The week: Wednesday's forecast with the attribution; Thursday's jog gets the thunderstorm note.
      await tab(page, t.nav.week).click();
      const day = page.locator('section.day');
      await expect(day.locator('.day-weather')).toContainText(w.condition.cloudy);
      const attribution = lang === 'de' ? 'Wetterdaten von Open-Meteo.com' : 'Weather data by Open-Meteo.com';
      await expect(day.getByRole('link', { name: attribution })).toBeVisible();
      const forecastUrl = new URL(asked.find((u) => u.includes('/v1/forecast'))!);
      expect(forecastUrl.searchParams.get('latitude')).toBe('48.1');
      expect(forecastUrl.searchParams.get('longitude')).toBe('11.6');
      const thursday = page.getByRole('button', { name: new RegExp(`^${lang === 'de' ? 'Donnerstag' : 'Thursday'}`) });
      await thursday.click();
      await expect(day.locator('.day-weather')).toContainText(w.condition.thunderstorm);
      await expect(day.locator('.weather-note')).toHaveText(w.stormNote);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '30b-weather-week', project, lang);

      // On the day itself "Heute" says it too, with moving next to it (#230).
      await page.clock.setFixedTime(new Date(2026, 10, 19, 10, 0));
      await page.goto('/#/');
      await page.reload();
      const storm = page.locator('.weather-note');
      await expect(storm).toHaveText(t.today.storm);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '30c-weather-today', project, lang);
      await page.clock.setFixedTime(new Date(2026, 10, 18, 10, 0));
      await tab(page, t.nav.week).click();
      await page.reload();
      await thursday.click();

      // "Move" opens the offers (the planner tests check they avoid thunderstorm days); turning weather off
      // removes the forecast.
      await day.locator('.session').getByRole('button').filter({ hasText: t.plan.move }).click();
      const panel = day.locator('.replan');
      await expect(panel).toBeVisible();
      await openMe(page, lang, 'verbindungen');
      await card.getByRole('button', { name: w.turnOff }).click();
      await expect(card.getByRole('status')).toHaveText(w.off);
      await tab(page, t.nav.week).click();
      await expect(page.locator('.day-weather')).toHaveCount(0);
    });
  });
}

/** A hand-written calendar: busy next Monday (23 Nov) 17:00–22:00 device time, plus a free event that must not count. */
const CALENDAR = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Weekbeat//e2e//EN',
  'BEGIN:VEVENT',
  'UID:busy@e2e',
  'DTSTART:20261123T170000',
  'DTEND:20261123T220000',
  'SUMMARY:Choir',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:free@e2e',
  'DTSTART:20261130T170000',
  'DTEND:20261130T220000',
  'TRANSP:TRANSPARENT',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

for (const lang of ['de', 'en'] as const) {
  const t = T[lang];
  const c = t.calendar;

  test.describe(`${lang} calendar`, () => {
    test.use({ locale: lang === 'de' ? 'de-DE' : 'en-GB' });

    test(`calendar: import busy times, the plan avoids them, remove (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      await quickSetup(page, lang);
      // Only Monday evening is free; next week's proposal uses it.
      await tab(page, t.nav.week).click();
      await page.getByRole('button', { name: t.plan.nextWeek }).click();
      const propose = page.getByRole('button', { name: new RegExp(`^(${t.plan.make}|${t.plan.remake})$`) });
      await propose.click();
      const monday = page.getByRole('button', { name: new RegExp(`^${lang === 'de' ? 'Montag' : 'Monday'}`) });
      await monday.click();
      await expect(page.locator('section.day .session').first()).toBeVisible();

      await openMe(page, lang, 'verbindungen');
      const card = page.locator('.calendar-card');
      await expect(card.getByRole('heading', { name: c.title })).toBeVisible();
      await card.getByText(c.howTitle).click();
      await card.locator('input[type="file"]').setInputFiles({
        name: 'calendar.ics',
        mimeType: 'text/calendar',
        buffer: Buffer.from(CALENDAR),
      });
      await expect(card.getByRole('status')).toContainText(lang === 'de' ? 'für dich' : 'for you');
      await expect(card.getByRole('button', { name: c.remove })).toBeVisible();
      await expect(card).not.toContainText('Choir');
      await card.scrollIntoViewIfNeeded();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '31a-calendar', project, lang);

      // Not a calendar: a clear error, nothing changes.
      await card.getByText(c.pasteTitle).click();
      await card.getByLabel(c.pasteLabel).fill('hello');
      await card.getByRole('button', { name: c.importText }).click();
      await expect(card.getByRole('alert')).toHaveText(c.errors['not-ical']);

      // The new proposal for next week leaves Monday evening free.
      await tab(page, t.nav.week).click();
      await page.getByRole('button', { name: t.plan.nextWeek }).click();
      await propose.click();
      await monday.click();
      await expect(page.locator('section.day .session')).toHaveCount(0);

      // Removing the calendar frees Monday again.
      await openMe(page, lang, 'verbindungen');
      await card.getByRole('button', { name: c.remove }).click();
      await expect(card.getByRole('status')).toHaveText(c.removed_self);
      await tab(page, t.nav.week).click();
      await page.getByRole('button', { name: t.plan.nextWeek }).click();
      await propose.click();
      await monday.click();
      await expect(page.locator('section.day .session').first()).toBeVisible();
      // A suggested record is taken as a whole, below the squares (#339).
      const waits = page.getByRole('list', { name: t.week.lane.waiting });
      const waiting = await waits.getByRole('listitem').count();
      await expectAccessible(page);
      await shot(page, '43e-week-waits', info.project.name, lang);
      await waits.getByRole('button', { name: t.week.lane.take }).first().click();
      await expect(waits.getByRole('listitem')).toHaveCount(waiting - 1);
    });
  });
}

/** Answers for intervals.icu: the sign-in sends the person straight back, then a token and two activities. */
/** A connection from before Weekbeat fetched by itself, last asked an hour ago. */
for (const lang of ['de', 'en'] as const) {
  const t = T[lang];
  test(`${lang}: starting over`, async ({ page }, info) => {
    const project = info.project.name;
    test.setTimeout(60_000);
    // Days still ahead, so the first week holds something.
    await runSetup(page, lang, [
      ['friday', 'evening'],
      ['saturday', 'morning'],
    ]);
    const sessions = () =>
      page.evaluate(async () => {
        const idb = await new Promise<IDBDatabase>((ok, no) => {
          const r = indexedDB.open('weekbeat');
          r.onsuccess = () => ok(r.result);
          r.onerror = () => no(r.error);
        });
        const all = idb.transaction('plannedSessions').objectStore('plannedSessions').count();
        const n = await new Promise<number>((ok) => (all.onsuccess = () => ok(all.result)));
        idb.close();
        return n;
      });
    // The setup still writes when its last page is gone.
    await expect.poll(sessions).toBeGreaterThan(0);
    await openMe(page, lang, 'daten');

    // The history: the question names what goes and what stays; Escape leaves everything as it is.
    const own = page.getByRole('button', { name: t.startOver.history_self });
    await own.click();
    const ask = page.getByRole('alertdialog');
    await expect(ask).toContainText(t.startOver.historyStays);
    await expect(ask).not.toContainText(t.startOver.historyGarmin);
    await expect(page.locator('#start-over-q')).toBeFocused();
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await ask.scrollIntoViewIfNeeded();
    await shot(page, '6b-start-over', project, lang);
    // Closing the offline notice for the shot took the focus along.
    await ask.getByRole('button', { name: t.common.cancel }).press('Escape');
    await expect(ask).toHaveCount(0);
    await expect(own).toBeFocused();
    expect(await sessions()).toBeGreaterThan(0);
    await own.click();
    await page.getByRole('button', { name: t.startOver.historyYes }).click();
    await expect(page.getByRole('status').filter({ hasText: t.startOver.historyDone })).toBeVisible();
    expect(await sessions()).toBe(0);

    // Everything, after saving a file first: the setup begins again and nothing is left.
    await page.getByRole('button', { name: t.startOver.all, exact: true }).click();
    await expect(ask).toContainText(t.startOver.allText);
    await shot(page, '6c-delete-all', project, lang);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: t.startOver.backup }).click();
    expect((await download).suggestedFilename()).toBe('weekbeat-2026-11-18.json');
    await page.getByRole('button', { name: t.startOver.allYes }).click();
    await expect(page.getByRole('heading', { name: t.setup.title })).toBeVisible();
    await expect(page).toHaveURL(/#\/$/);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('weekbeat.')))).toEqual([]);
    await page.reload();
    await expect(page.getByRole('heading', { name: t.setup.title })).toBeVisible();
  });
}

async function seedAuto(page: Page, auto: boolean | undefined) {
  await page.evaluate(async (auto) => {
    const open = indexedDB.open('weekbeat');
    const db = await new Promise<IDBDatabase>((ok, no) => {
      open.onsuccess = () => ok(open.result);
      open.onerror = () => no(open.error);
    });
    const store = db.transaction('connectors', 'readwrite').objectStore('connectors');
    const all = store.getAll();
    await new Promise<void>((ok, no) => {
      all.onsuccess = () => {
        for (const c of all.result as { id: string; auto?: boolean; syncedAt?: string }[])
          if (c.id.startsWith('intervals-icu:')) store.put({ ...c, auto, syncedAt: '2026-11-18T08:00:00.000Z' });
      };
      store.transaction.oncomplete = () => ok();
      store.transaction.onerror = () => no(store.transaction.error);
    });
    db.close();
  }, auto);
}

async function fakeIntervals(page: Page) {
  const asked: { url: string; method: string; auth?: string; body?: string }[] = [];
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('https://intervals.icu/oauth/authorize**', async (r) => {
    const url = new URL(r.request().url());
    asked.push({ url: url.href, method: 'GET' });
    const back = new URL(url.searchParams.get('redirect_uri')!);
    back.search = `?code=e2e-code&state=${url.searchParams.get('state')}`;
    await r.fulfill({ status: 302, headers: { location: back.href } });
  });
  await page.route('https://intervals.icu/api/**', async (r) => {
    const req = r.request();
    asked.push({ url: req.url(), method: req.method(), auth: req.headers().authorization, body: req.postData() ?? '' });
    if (req.method() === 'OPTIONS')
      return r.fulfill({
        status: 204,
        headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      });
    if (req.url().includes('/oauth/token')) {
      return r.fulfill({
        json: { access_token: 'e2e-token', athlete: { id: '7', name: 'Alex (intervals.icu)' } },
        headers: cors,
      });
    }
    if (req.url().includes('/disconnect-app')) return r.fulfill({ status: 200, body: '', headers: cors });
    return r.fulfill({
      json: [
        // Tuesday 17 Nov 2026, the day before the fixed clock.
        {
          id: 'i1',
          start_date_local: '2026-11-17T18:00:00',
          type: 'MountainBikeRide',
          moving_time: 5400,
          distance: 18240.6,
          device_name: 'Edge 530',
          source: 'GARMIN_CONNECT',
        },
        { id: 'i2', source: 'STRAVA' },
        {
          id: 'i3',
          start_date_local: '2026-11-16T19:00:00',
          type: 'Workout',
          moving_time: 3600,
          device_name: 'Edge 530',
          source: 'GARMIN_CONNECT',
        },
      ],
      headers: cors,
    });
  });
  return asked;
}

for (const lang of ['de', 'en'] as const) {
  const t = T[lang];
  const g = t.garmin;

  test.describe(`${lang} garmin`, () => {
    test.use({ locale: lang === 'de' ? 'de-DE' : 'en-GB' });

    test(`garmin via intervals.icu: consent, sign-in, activities in the week, disconnect (${lang})`, async ({
      page,
    }, info) => {
      const project = info.project.name;
      const asked = await fakeIntervals(page);
      await quickSetup(page, lang);
      await openMe(page, lang, 'verbindungen');
      const card = page.locator('.garmin-card');
      await expect(card.getByRole('heading', { name: g.title })).toBeVisible();
      // No sign-in without consent.
      const connect = card.getByRole('button', { name: g.connect });
      await expect(connect).toBeDisabled();
      await card.getByText(g.howTitle).click();
      await card.getByRole('checkbox').check();
      await card.scrollIntoViewIfNeeded();
      await expectAccessible(page);
      await shot(page, '32a-garmin-consent', project, lang);
      await connect.click();

      // Back from intervals.icu: connected, the activities fetched once, the code gone from the address.
      await expect(card.getByRole('status')).toContainText(g.synced_one.replace('{{count}}', '1'));
      await expect(card.getByRole('status')).toContainText(g.unavailable_one.replace('{{count}}', '1'));
      await expect(card).toContainText('Alex (intervals.icu)');
      expect(new URL(page.url()).search).toBe('');
      const authorize = new URL(asked[0]!.url);
      expect(authorize.searchParams.get('scope')).toBe('ACTIVITY:READ');
      expect(authorize.searchParams.get('code_challenge_method')).toBe('S256');
      const token = asked.find((a) => a.url.includes('/oauth/token') && a.method === 'POST')!;
      expect(token.body).toContain('code_verifier=');
      expect(token.body).not.toContain('client_secret');
      expect(asked.find((a) => a.url.includes('/activities'))!.auth).toBe('Bearer e2e-token');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '32b-garmin-connected', project, lang);

      // A recording of an unknown type: Heute asks what it was, and it counts from then on.
      await tab(page, t.nav.today).click();
      const ask = page.locator('section.card').filter({ hasText: t.unsorted.title });
      await expect(ask.getByRole('button', { name: t.manualLog.save })).toBeDisabled();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await ask.scrollIntoViewIfNeeded();
      await shot(page, '32d-garmin-unsorted', project, lang);
      await ask.getByLabel(t.manualLog.activity).selectOption('handball');
      await ask.getByRole('button', { name: t.manualLog.save }).click();
      await expect(ask).toHaveCount(0);
      await expect(page.getByText(t.unsorted.saved)).toBeVisible();

      // The ride shows in this week on Tuesday, with the Garmin attribution.
      await tab(page, t.nav.week).click();
      await page.getByRole('button', { name: new RegExp(`^${lang === 'de' ? 'Dienstag' : 'Tuesday'}`) }).click();
      const ride = page.locator('section.day .session.logged');
      await expect(ride).toContainText(t.garmin.recordedWith.replace('{{device}}', 'Garmin Edge 530'));
      await expect(ride).toContainText(lang === 'de' ? '18,24 km' : '18.24 km');
      await expectAccessible(page);
      await shot(page, '32c-garmin-week', project, lang);

      // New connections fetch by themselves when the app opens; older ones are asked once on Heute.
      const fetched = () => asked.filter((a) => a.url.includes('/activities') && a.method === 'GET').length;
      const before = fetched();
      await seedAuto(page, undefined);
      await page.goto('/#/');
      await page.reload();
      const news = page.locator('section.card').filter({ hasText: g.news.offerTitle });
      await expect(news).toBeVisible();
      expect(fetched()).toBe(before);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await news.scrollIntoViewIfNeeded();
      await shot(page, '32e-garmin-offer', project, lang);
      await news.getByRole('button', { name: g.news.yes }).click();
      await expect(news).toHaveCount(0);
      await expect.poll(fetched).toBe(before + 1);

      // Disconnect withdraws access; the activity stays until deleted.
      await openMe(page, lang, 'verbindungen');
      await card.getByRole('button', { name: g.disconnect }).click();
      await expect(card.getByRole('status')).toHaveText(g.disconnected_self);
      expect(asked.some((a) => a.url.includes('/disconnect-app') && a.method === 'DELETE')).toBe(true);
      await card.getByRole('button', { name: g.delete_other.replace('{{count}}', '2') }).click();
      await card.getByRole('button', { name: t.common.removeConfirm }).click();
      await expect(card.getByRole('status')).toHaveText(g.deleted_self_other.replace('{{count}}', '2'));
      await expect(card.getByRole('button', { name: g.connect })).toBeVisible();
    });
  });
}

/** Answers for Google: the sign-in sends the person straight back, and the calendar keeps its events. */
async function fakeGoogle(page: Page) {
  const events = new Map<string, { summary: string; start: { dateTime: string } }>();
  const signIns: URL[] = [];
  const revoked: string[] = [];
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization,content-type',
    'access-control-allow-methods': '*',
  };
  await page.route('https://accounts.google.com/**', async (r) => {
    const url = new URL(r.request().url());
    signIns.push(url);
    const back = new URL(url.searchParams.get('redirect_uri')!);
    back.hash = new URLSearchParams({
      access_token: 'e2e-google',
      expires_in: '3599',
      scope: url.searchParams.get('scope')!,
      state: url.searchParams.get('state')!,
    }).toString();
    await r.fulfill({ status: 302, headers: { location: back.href } });
  });
  await page.route('https://www.googleapis.com/calendar/v3/**', async (r) => {
    const req = r.request();
    const id = /events\/(\w+)$/.exec(req.url())?.[1];
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (req.method() === 'DELETE') {
      if (id) events.delete(id);
      return r.fulfill({ status: 204, headers: cors });
    }
    if (/events/.test(req.url())) {
      const event = req.postDataJSON() as { id: string; summary: string; start: { dateTime: string } };
      events.set(event.id, event);
    }
    return r.fulfill({ json: { id: 'e2e@group.calendar.google.com' }, headers: cors });
  });
  await page.route('https://oauth2.googleapis.com/revoke', async (r) => {
    revoked.push(r.request().postData() ?? '');
    await r.fulfill({ status: 200, body: '', headers: cors });
  });
  return { events, signIns, revoked };
}

for (const lang of ['de', 'en'] as const) {
  const t = T[lang];
  const g = t.google;

  test.describe(`${lang} google calendar`, () => {
    test.use({ locale: lang === 'de' ? 'de-DE' : 'en-GB' });

    test(`google calendar: consent, the plan at Google, a change, one tap later, disconnect (${lang})`, async ({
      page,
    }, info) => {
      const project = info.project.name;
      const google = await fakeGoogle(page);
      // A day still ahead, so there is something to send.
      await runSetup(page, lang, [['friday', 'evening']]);
      await expect.poll(async () => (await rows(page, 'plannedSessions')).length).toBeGreaterThan(0);
      await openMe(page, lang, 'verbindungen');
      const card = page.locator('.google-card');
      const connect = card.getByRole('button', { name: g.connect });
      await expect(connect).toBeDisabled();
      await card.getByText(g.howTitle).click();
      await card.getByRole('checkbox').check();
      await card.scrollIntoViewIfNeeded();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '38a-google-consent', project, lang);
      await connect.click();

      // Back from Google: the plan goes over by itself, and the key is gone from the address.
      await expect(card.getByText(g.upToDate)).toBeVisible();
      await expect(page).toHaveURL(/#\/ich\/verbindungen$/);
      expect(google.signIns[0]!.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/calendar.app.created');
      expect(google.events.size).toBeGreaterThan(0);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await card.scrollIntoViewIfNeeded();
      await shot(page, '38b-google-connected', project, lang);

      // Moved while the key works: the event follows without a tap.
      const [session] = (await rows<{ id: string; start: string; status: string }>(page, 'plannedSessions')).filter(
        (s) => s.status === 'accepted',
      );
      const move = (time: string) =>
        seed(page, { plannedSessions: [{ ...session!, start: `${session!.start.slice(0, 10)}T${time}` }] });
      const sentStarts = () => [...google.events.values()].map((e) => e.start.dateTime);
      const zoned = await page.evaluate((s) => new Date(s).toISOString(), `${session!.start.slice(0, 10)}T20:15`);
      await move('20:15');
      await expect.poll(sentStarts).toContain(zoned);

      // The key has run out: Heute says that a change waits, and one tap brings it over.
      const [state] = (await rows<{ id: string }>(page, 'connectors')).filter((c) =>
        c.id.startsWith('google-calendar:'),
      );
      await seed(page, { connectors: [{ ...state!, tokenUntil: '2026-11-18T00:00:00.000Z' }] });
      await move('20:45');
      await page.goto('/#/');
      const note = page.getByRole('region', { name: g.title });
      await expect(note).toContainText(g.waiting_one);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await note.scrollIntoViewIfNeeded();
      await shot(page, '38c-google-waiting', project, lang);
      await note.getByRole('button', { name: g.send }).click();
      await expect(note).toHaveCount(0);
      await expect(page).toHaveURL(/#\/$/);
      const later = await page.evaluate((s) => new Date(s).toISOString(), `${session!.start.slice(0, 10)}T20:45`);
      await expect.poll(sentStarts).toContain(later);
      expect(google.signIns).toHaveLength(2);

      // Disconnect withdraws the access; the calendar stays.
      await openMe(page, lang, 'verbindungen');
      await card.getByRole('button', { name: g.disconnect, exact: true }).click();
      await expect(card.getByText(g.disconnected)).toBeVisible();
      expect(google.revoked).toEqual(['token=e2e-google']);
      expect(google.events.size).toBeGreaterThan(0);
      await expect(connect).toBeVisible();
    });
  });
}

test('has a Content-Security-Policy and no violations', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Content-Security-Policy/i.test(m.text())) violations.push(m.text());
  });
  await page.goto('/');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("object-src 'none'");
  // Every host a connector declares, and nothing else (#118).
  const connect = csp?.split(';').find((d) => d.trim().startsWith('connect-src'));
  expect(connect?.trim().split(/\s+/).slice(1).sort()).toEqual(
    [
      "'self'",
      'https://api.open-meteo.com',
      'https://geocoding-api.open-meteo.com',
      'https://intervals.icu',
      'https://oauth2.googleapis.com',
      'https://www.googleapis.com',
    ].sort(),
  );
  await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
  // The service worker registers under the policy.
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(1);
  expect(violations).toEqual([]);
});

/** Answers as a person's Home Assistant and keeps what it got; `up` false: out of reach. */
async function fakeHomeAssistant(page: Page) {
  const ha = { up: true, got: [] as { url: string; body: Record<string, unknown> }[] };
  await page.route('https://ha.example.org/**', async (r) => {
    if (!ha.up) return r.abort();
    if (r.request().method() === 'POST')
      ha.got.push({ url: r.request().url(), body: r.request().postDataJSON() as Record<string, unknown> });
    await r.fulfill({ status: 200, body: '', headers: { 'access-control-allow-origin': '*' } });
  });
  return ha;
}

for (const lang of ['de', 'en'] as const) {
  const t = T[lang];
  const h = t.homeAssistant;

  test.describe(`${lang} home assistant`, () => {
    test.use({ locale: lang === 'de' ? 'de-DE' : 'en-GB' });

    test(`reminders through Home Assistant: address, steps, test, changes, disconnect (${lang})`, async ({
      page,
    }, info) => {
      const project = info.project.name;
      const violations: string[] = [];
      page.on('console', (m) => {
        if (/content security policy/i.test(m.text())) violations.push(m.text());
      });
      const ha = await fakeHomeAssistant(page);
      // Friday is still ahead of the fixed Wednesday.
      await runSetup(page, lang, [['friday', 'evening']]);
      await openMe(page, lang, 'verbindungen');
      const card = page.locator('.ha-card');
      await card.getByRole('textbox').fill('http://ha.example.org');
      await card.getByRole('button', { name: h.next }).click();
      await expect(card.getByRole('alert')).toHaveText(h.errors.insecure);
      await expectAccessible(page);
      await shot(page, '47a-home-assistant-address', project, lang);

      await card.getByRole('textbox').fill('https://ha.example.org/lovelace/0');
      await card.getByRole('button', { name: h.next }).click();
      const key = await card.getByLabel(h.stepKey).inputValue();
      expect(key).toMatch(/^weekbeat-[0-9a-f]{32}$/);
      expect(await card.getByRole('link', { name: h.stepImport }).getAttribute('href')).toContain('blueprint_import');

      // Out of reach, then a test that the person did not get.
      ha.up = false;
      await card.getByRole('button', { name: h.test }).click();
      await expect(card.getByRole('alert')).toHaveText(h.errors.unreachable);
      ha.up = true;
      await card.getByRole('button', { name: h.test }).click();
      await expect(card.getByText(h.testSent)).toBeVisible();
      expect(ha.got).toHaveLength(1);
      expect(ha.got[0]).toMatchObject({
        url: `https://ha.example.org/api/webhook/${key}`,
        body: { test: true, text: h.testMessage },
      });
      await card.getByRole('button', { name: h.notArrived, exact: true }).click();
      await expect(card.getByText(h.help)).toBeVisible();
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await expectAccessible(page);
      await shot(page, '47b-home-assistant-steps', project, lang);

      await card.getByRole('button', { name: h.test }).click();
      await card.getByRole('button', { name: h.arrived }).click();
      await expect(card.getByText(h.on)).toBeVisible();
      const sessions = ha.got.at(-1)!.body.sessions as { title: string; text: string; start: string }[];
      expect(sessions.length).toBeGreaterThan(0);
      expect(Object.keys(sessions[0]!).sort()).toEqual(['start', 'text', 'title']);
      await expectAccessible(page);
      await shot(page, '47c-home-assistant-connected', project, lang);

      await card.getByRole('button', { name: h.disconnect }).click();
      await expect(card.getByText(h.disconnected)).toBeVisible();
      expect(ha.got.at(-1)!.body).toEqual({ sessions: [] });
      await expect(card.getByRole('textbox')).toBeVisible();
      // The app's own policy still names no such host; only the unseen page reached it.
      expect(violations).toEqual([]);
    });
  });
}

test('is installable: manifest is linked and valid', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const res = await request.get(href!);
  expect(res.ok()).toBe(true);
  const manifest = await res.json();
  expect(manifest.name).toContain('Weekbeat');
  expect(manifest.lang).toBe('de');
  expect(manifest.icons.some((i: { sizes: string }) => i.sizes === '512x512')).toBe(true);
});

/** Writes rows straight into the device's database (after the setup made it) and reloads. */
async function seed(page: Page, rows: Record<string, object[]>) {
  await page.evaluate(async (stores) => {
    const idb = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open('weekbeat');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = idb.transaction(Object.keys(stores), 'readwrite');
    for (const [store, list] of Object.entries(stores)) for (const row of list) tx.objectStore(store).put(row);
    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    idb.close();
  }, rows);
  await page.reload();
}

/** All rows of a store as the app saved them. */
const rows = <T>(page: Page, store: string) =>
  page.evaluate(async (name) => {
    const idb = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open('weekbeat');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const all = await new Promise<unknown>((res, rej) => {
      const r = idb.transaction(name).objectStore(name).getAll();
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    idb.close();
    return all;
  }, store) as Promise<T[]>;

/** One of them, e.g. the person the setup made. */
const firstRow = async <T>(page: Page, store: string) => (await rows<T>(page, store))[0] as T;

/** A week for Alex and Sam around Wednesday 18 Nov 2026: three things done, three still planned, two rest days. */
function trackWeek(alex: string, sam: string) {
  const log = (
    id: string,
    profileId: string,
    start: string,
    activityTypeId: string,
    durationMin: number,
    over = {},
  ) => ({
    id,
    profileId,
    start,
    activityTypeId,
    durationMin,
    source: 'manual',
    ...over,
  });
  const plan = (id: string, start: string, activityTypeId: string, durationMin: number) => ({
    id,
    profileId: alex,
    start,
    activityTypeId,
    durationMin,
    status: 'accepted',
    why: { de: 'Passt in dein Zeitfenster.', en: 'Fits your time window.' },
  });
  return {
    loggedActivities: [
      log('l1', alex, '2026-11-16T18:00', 'weight-training', 40),
      log('l2', alex, '2026-11-17T12:15', 'bodyweight-circuit', 4, { micro: true }),
      log('l3', alex, '2026-11-17T19:00', 'yoga', 45),
      log('l4', sam, '2026-11-16T18:00', 'weight-training', 40),
      log('l5', sam, '2026-11-19T18:00', 'swimming-laps', 45),
    ],
    plannedSessions: [
      plan('s1', '2026-11-18T18:30', 'bouldering', 75),
      plan('s2', '2026-11-20T18:00', 'bodyweight-circuit', 30),
      plan('s3', '2026-11-21T11:00', 'mtb', 110),
    ],
  };
}

for (const lang of ['de', 'en'] as const) {
  const t = T[lang];

  test.describe(`${lang} track`, () => {
    test.use({ locale: lang === 'de' ? 'de-DE' : 'en-GB' });

    test(`adventure: start, a session opens a scene, decide, the way is remembered (${lang})`, async ({
      page,
    }, info) => {
      const project = info.project.name;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, project, lang);
      };
      const tour = lang === 'de' ? 'Die Bandtour' : 'The band tour';
      const sheep = lang === 'de' ? 'Dem Schaf folgen' : 'Follow the sheep';
      await quickSetup(page, lang);
      await tab(page, t.nav.path).click();
      await openRecord(page, lang, tour);
      await expect(page).toHaveTitle(title(t.story.title));
      await check('28a-adventure-choose');
      await page.getByRole('button', { name: t.story.start.replace('{{name}}', tour) }).click();
      await expect(page.getByText(t.story.waits)).toBeVisible();
      await expect(page.getByRole('button', { name: t.story.next })).toHaveCount(0);

      // Two sessions since the start: two more scenes, and Heute says so.
      const { id } = await firstRow<{ id: string }>(page, 'profiles');
      const done = (n: string, start: string) => ({
        id: n,
        profileId: id,
        start,
        activityTypeId: 'yoga',
        durationMin: 30,
        source: 'manual',
      });
      await seed(page, { loggedActivities: [done('a1', '2026-11-19T18:00'), done('a2', '2026-11-20T18:00')] });
      await tab(page, t.nav.today).click();
      const card = page.getByRole('region', { name: tour });
      await expect(card).toContainText(t.story.cardNext);
      await check('28b-adventure-today');
      await card.getByRole('link', { name: t.story.read }).click();
      await page.getByRole('button', { name: t.story.next }).click();
      await expect(page.getByRole('group', { name: t.story.choose })).toBeVisible();
      await check('28c-adventure-decide');
      await page.getByRole('button', { name: sheep }).click();
      await page.getByRole('button', { name: t.story.next }).click();
      await expect(page.getByRole('heading', { name: lang === 'de' ? 'Im Bus dabei' : 'On the bus' })).toBeVisible();
      await expect(page.getByText(t.story.waits)).toBeVisible();
      await page.getByText(t.story.earlier).click();
      await check('28d-adventure-aboard');

      // Put aside, Heute stays quiet; the page keeps its place.
      await page.getByRole('button', { name: t.story.rest }).click();
      await expect(page.getByText(t.story.resting)).toBeVisible();

      // Another story, and back to the place in the first one.
      const beat = lang === 'de' ? 'Wer hat den Takt geklaut?' : 'Who stole the beat?';
      await page.getByText(t.story.other, { exact: true }).click();
      await page.getByRole('button', { name: t.story.start.replace('{{name}}', beat) }).click();
      // Both sessions came after its start, so its next scene is open too.
      const first = lang === 'de' ? 'Montag, kurz nach ungefähr' : 'Monday, a little past roughly';
      await expect(page.getByRole('heading', { name: first })).toBeVisible();
      await expect(page.getByRole('button', { name: t.story.next })).toBeVisible();
      await check('28e-adventure-beat');
      await page.getByText(t.story.other, { exact: true }).click();
      await page.getByRole('button', { name: t.story.resume.replace('{{name}}', tour) }).click();
      await expect(page.getByRole('heading', { name: lang === 'de' ? 'Im Bus dabei' : 'On the bus' })).toBeVisible();
    });

    test(`time now: minutes, a short list, today's session (${lang})`, async ({ page }, info) => {
      const n = t.now;
      await runSetup(
        page,
        lang,
        [
          ['friday', 'evening'],
          ['saturday', 'morning'],
        ],
        ['run', 'yoga'],
      );
      await expect(page.locator('#today-title')).toBeVisible();
      await page.getByRole('button', { name: n.open }).click();
      await expect(page.getByRole('heading', { name: n.ask })).toBeFocused();
      await page.getByRole('button', { name: n.min.replace('{{count}}', '60'), exact: true }).click();
      const list = page.locator('section[aria-labelledby="now-title"] .offers');
      // What is planned for later comes first and is brought forward, not added.
      await expect(list.getByRole('button').first()).toContainText(n.moves.split('. ')[1]!);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await page.locator('#now-title').scrollIntoViewIfNeeded();
      await shot(page, '5u-time-now', info.project.name, lang);
      await list.getByRole('button').first().click();
      await expect(page.getByText(n.taken.split('{{name}}')[0]!.trim())).toBeVisible();
      await expect(page.getByRole('button', { name: n.open })).toBeVisible();
      await page.locator('.cta').filter({ hasText: t.plan.done }).click();
      await expect(page.getByText(t.plan.statusDone).first()).toBeVisible();
      await expect(page.getByText(n.taken.split('{{name}}')[0]!.trim())).toHaveCount(0);
      await shot(page, '5v-time-now-done', info.project.name, lang);
    });

    test(`ten minutes now: a workout is ready and says why it looks like this (${lang})`, async ({ page }, info) => {
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      const n = t.now;
      await runSetup(page, lang, [['saturday', 'morning']], ['yoga']);
      await expect(page.locator('#today-title')).toBeVisible();
      const { id } = await firstRow<{ id: string }>(page, 'profiles');
      // Last week an AMRAP with two rounds, squats swapped twice, and a run yesterday.
      const did = (day: string, workout: object) => ({
        id: day,
        profileId: id,
        start: `${day}T18:00`,
        activityTypeId: 'amrap',
        durationMin: 10,
        status: 'done',
        why: { de: 'Deine eigene Einheit', en: 'Your own session' },
        workout: { templateId: 'amrap', exerciseIds: ['push-up', 'superman'], swapped: ['prisoner-squat'], ...workout },
      });
      await seed(page, {
        plannedSessions: [did('2026-11-10', {}), did('2026-11-12', { rounds: 2 })],
        loggedActivities: [
          {
            id: 'run',
            profileId: id,
            activityTypeId: 'jogging',
            start: '2026-11-17T18:00',
            durationMin: 30,
            source: 'manual',
          },
        ],
      });
      await page.reload();
      await page.getByRole('button', { name: n.open }).click();
      await page.getByRole('button', { name: n.min.replace('{{count}}', '15'), exact: true }).click();
      const list = page.locator('section[aria-labelledby="now-title"] .offers');
      const ready = list.getByRole('button', { name: n.ready.split('{{name}}')[0]!.trim() });
      await expect(ready).toHaveCount(1);
      await page.locator('#now-title').scrollIntoViewIfNeeded();
      await check('46b-ready-workout');
      await page.getByRole('button', { name: n.min.replace('{{count}}', '10'), exact: true }).click();
      await ready.click();
      await expect(page.locator('#workout-title')).toBeFocused();
      const why = page.locator('.mix-why');
      const squat = library.find((e) => e.id === 'prisoner-squat')!.name[lang];
      await expect(why).toContainText(squat);
      await check('46c-ready-why');
      await page.getByRole('button', { name: t.workout.start }).click();
      await expect(page.getByRole('timer').or(page.locator('#workout-current'))).toBeVisible();
    });

    test(`plan a day without usual times: suggested, picked, in the week (${lang})`, async ({ page }, info) => {
      const n = t.now;
      await runSetup(page, lang, [['saturday', 'morning']], ['run', 'yoga']);
      await tab(page, t.nav.week).click();
      // Thursday is tomorrow and has no usual time.
      await page.locator('.strip-day').nth(3).click();
      const day = page.locator('.day');
      await expect(day.locator('.free')).toHaveCount(0);
      await day.getByRole('button', { name: n.openDay }).click();
      await expect(page.getByRole('heading', { name: n.ask })).toBeFocused();
      await expect(day.getByLabel(n.from)).toHaveValue('18:00');
      await day.getByLabel(n.from).fill('19:00');
      await day.getByRole('button', { name: n.min.replace('{{count}}', '30'), exact: true }).click();
      const offer = day.locator('.offers').getByRole('button');
      await expect(offer.first()).toContainText('19:00–19:30');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '5w-plan-a-day', info.project.name, lang);
      await offer.first().click();
      await expect(weekStatus(page)).toContainText(n.takenDay.split('{{name}}')[0]!.trim());
      await expect(day.locator('.session.accepted')).toContainText('19:00–19:30');
      await shot(page, '5x-plan-a-day-done', info.project.name, lang);
      // Moving reaches the days without usual times, too.
      await day.getByRole('button', { name: t.plan.move }).click();
      const others = day.locator('.replan details');
      if ((await others.getAttribute('open')) === null) await others.locator('summary').click();
      const sunday = others.getByRole('button', { name: lang === 'de' ? 'Sonntag' : 'Sunday' });
      await expect(sunday).toContainText('18:00–18:30');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      // It can also come forward to right now (Wednesday, 10:00).
      const rightNow = t.plan.rightNow.replace('{{from}}', '10:00').replace('{{to}}', '10:30');
      await expect(day.getByRole('button', { name: rightNow })).toBeVisible();
      await shot(page, '5y-move-any-day', info.project.name, lang);
      await sunday.click();
      await expect(day.locator('.session.accepted')).toHaveCount(0);
      await page.locator('.strip-day').nth(6).click();
      await expect(day.locator('.session.accepted')).toContainText('18:00–18:30');
      await page.locator('.strip-day').nth(3).click();
      // An own session has a time from the start there, too.
      await day.getByRole('button', { name: t.editor.add }).click();
      await expect(day.getByLabel(t.logEditor.start, { exact: true })).toHaveValue('18:00');
      await page.getByRole('button', { name: t.common.cancel, exact: true }).click();

      // A session of next week comes forward into this one, done right now.
      await page.getByRole('button', { name: t.plan.nextWeek }).click();
      await page.locator('.strip-day').nth(1).click();
      await day.getByRole('button', { name: n.openDay }).click();
      await day.getByRole('button', { name: n.min.replace('{{count}}', '30'), exact: true }).click();
      await offer.first().click();
      await day.getByRole('button', { name: t.plan.move }).click();
      if ((await others.getAttribute('open')) === null) await others.locator('summary').click();
      await expect(others).toContainText(lang === 'de' ? 'Freitag, 20. Nov.' : 'Friday');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '5z-move-next-week', info.project.name, lang);
      await day.getByRole('button', { name: rightNow }).click();
      await expect(day.locator('.session.accepted')).toHaveCount(0);
      await page.getByRole('button', { name: t.plan.thisWeek }).click();
      await page.locator('.strip-day').nth(2).click();
      await expect(day.locator('.session.accepted')).toContainText('10:00–10:30');
      await expect(day.locator('.session.accepted').getByRole('button', { name: t.plan.done })).toBeVisible();
    });

    test(`a session moved from next week stays when that week is planned again (${lang})`, async ({ page }) => {
      await runSetup(page, lang, [['friday', 'evening']], ['run']);
      const day = page.locator('.day');
      const accepted = day.locator('.session.accepted');
      const take = day.locator('.session.proposed').getByText(t.plan.accept, { exact: true });
      await tab(page, t.nav.week).click();
      await page.getByRole('button', { name: t.plan.nextWeek }).click();
      await page.getByRole('button', { name: t.plan.make }).click();
      await page.locator('.strip-day').nth(4).click();
      await take.click();
      await expect(accepted).toHaveCount(1);
      // Into this week, on Thursday.
      await accepted.getByText(t.editor.edit, { exact: true }).click();
      await page.getByLabel(t.manualLog.day, { exact: true }).selectOption('2026-11-19');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(accepted).toHaveCount(0);
      // The freed slot is proposed and accepted again: now there are both.
      await page
        .getByRole('button', { name: t.plan.remake })
        .or(page.getByRole('button', { name: t.plan.make }))
        .click();
      await page.locator('.strip-day').nth(4).click();
      await take.click();
      await expect(accepted).toHaveCount(1);
      await page.getByRole('button', { name: t.plan.thisWeek }).click();
      await page.locator('.strip-day').nth(3).click();
      await expect(accepted).toHaveCount(1);
    });

    test(`friends: ask along, note the answer, open an invitation (${lang})`, async ({ page }, info) => {
      test.setTimeout(60_000);
      const m = t.meet;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      // The share menu belongs to the phone; here it only remembers what it was given.
      await page.addInitScript(() => {
        const shared: string[] = [];
        Object.assign(window, { shared });
        Object.defineProperty(navigator, 'share', {
          configurable: true,
          value: (d: { text: string }) => {
            shared.push(d.text);
            return Promise.resolve();
          },
        });
      });
      const invite = '#/einladung?a=jogging&t=2026-11-20T18%3A30&d=60&o=Tor+2+am+Park&n=Alex';

      // Without a setup an invitation can be read and put into the calendar; there is no plan yet.
      await page.goto(`/${invite}`);
      await expect(page.getByRole('heading', { name: m.inviteTitle })).toBeFocused();
      await expect(page.getByText(m.asks.replace('{{name}}', 'Alex'))).toBeVisible();
      await expect(page.getByRole('button', { name: m.calendar })).toBeVisible();
      await expect(page.getByRole('button', { name: m.add })).toHaveCount(0);
      await check('5p-invite-new');
      await page.goto('/#/einladung?a=nope');
      await expect(page.getByText(m.broken)).toBeVisible();

      await page.goto('/#/');
      await runSetup(
        page,
        lang,
        [
          ['wednesday', 'evening'],
          ['friday', 'evening'],
          ['saturday', 'morning'],
        ],
        ['run'],
      );
      await expect(page.locator('#today-title')).toBeVisible();

      // Asking along: the message goes to the share menu, the answer is noted by hand.
      await page.goto('/#/woche');
      const session = page.locator('.sessions > li').first();
      await session.getByRole('button', { name: new RegExp(`^${m.ask}`) }).click();
      await page.getByLabel(t.manualLog.time, { exact: true }).fill('18:45');
      await page.getByLabel(m.where).fill('Tor 2');
      await expect(page.getByLabel(m.text)).toHaveValue(new RegExp(m.messageWhere.replace('{{where}}', 'Tor 2')));
      await check('5q-ask-along');
      await page.getByRole('button', { name: m.send }).click();
      await expect(page.getByText(m.sent)).toBeVisible();
      await expect(session.getByText(m.open)).toBeVisible();
      const shared = await page.evaluate(() => (window as unknown as { shared: string[] }).shared);
      expect(shared).toHaveLength(1);
      expect(shared[0]).toMatch(/18:45[^]*#\/einladung\?a=jogging&t=2026-11-18T18%3A45/);
      await page.getByLabel(m.who).fill('Kim');
      await page.getByRole('button', { name: m.yes }).click();
      await expect(page.getByText(m.saved)).toBeVisible();
      await expect(session.getByText(m.with.replace('{{name}}', 'Kim'))).toBeVisible();
      await check('5r-date-in-week');

      // Changing a date says to tell the friend.
      await session.getByText(t.editor.edit, { exact: true }).click();
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByText(m.tell)).toBeVisible();

      // A pasted invitation opens the same page and goes into the plan with one tap, once.
      await page.getByText(t.week.more).click();
      await page.getByRole('button', { name: m.pasteOpen }).click();
      await expect(page.getByRole('alert')).toHaveText(m.pasteError);
      await page.getByLabel(m.pasteLabel).fill(`Hi! https://example.org/${invite}`);
      await page.getByRole('button', { name: m.pasteOpen }).click();
      await page.getByRole('button', { name: m.add }).click();
      await expect(page.getByText(m.added)).toBeVisible();
      await expect(page.getByRole('button', { name: m.add })).toHaveCount(0);
      await check('5s-invite-added');
      await page.reload();
      await expect(page.getByText(m.already)).toBeVisible();

      // A fixed weekly date says who is there.
      await page.goto('/#/ich/zeiten');
      await page.getByRole('button', { name: t.fixed.add }).click();
      await page.getByLabel(t.fixed.with).fill('Kim und Lou');
      await check('5t-fixed-with');
      const me = await firstRow<{ fixedDates: { with?: string }[] }>(page, 'profiles');
      expect(me.fixedDates[0]!.with).toBe('Kim und Lou');
      await page.goto('/#/datenschutz');
      await expect(page.getByRole('heading', { name: t.privacy.invite.title })).toBeVisible();
    });

    test(`friends: suggest several times, pick one, and the session moves there (${lang})`, async ({ page }, info) => {
      test.setTimeout(60_000);
      const m = t.meet;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await page.addInitScript(() => {
        const shared: string[] = [];
        Object.assign(window, { shared });
        Object.defineProperty(navigator, 'share', {
          configurable: true,
          value: (d: { text: string }) => {
            shared.push(d.text);
            return Promise.resolve();
          },
        });
      });
      const shared = () => page.evaluate(() => (window as unknown as { shared: string[] }).shared);
      const three = '#/einladung?a=jogging&t=2026-11-19T18%3A30&t=2026-11-20T18%3A30&t=2026-11-21T10%3A00&d=60&n=Alex';

      // A friend without Weekbeat picks a time first; the answer names it.
      await page.goto(`/${three}`);
      await expect(page.getByRole('radio')).toHaveCount(3);
      await page.getByRole('button', { name: m.answerYes }).click();
      await expect(page.getByRole('alert')).toHaveText(m.pickFirst);
      await page.getByRole('radio').nth(2).check();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await check('5u-invite-times');
      await page.getByRole('button', { name: m.answerYes }).click();
      await expect.poll(shared).toHaveLength(1);
      expect((await shared())[0]).toContain('21');
      expect((await shared())[0]).toContain('10:00');

      await page.goto('/#/');
      await runSetup(
        page,
        lang,
        [
          ['wednesday', 'evening'],
          ['friday', 'evening'],
          ['saturday', 'morning'],
        ],
        ['run'],
      );
      await expect(page.locator('#today-title')).toBeVisible();

      // Two more times next to the session's own, each filled in on another day; no more than three.
      await page.goto('/#/woche');
      const session = page.locator('.sessions > li').first();
      await session.getByRole('button', { name: new RegExp(`^${m.ask}`) }).click();
      await page.getByRole('button', { name: m.addTime }).click();
      const second = page.getByRole('group', { name: m.option.replace('{{n}}', '2') });
      const third = page.getByRole('group', { name: m.option.replace('{{n}}', '3') });
      await expect(second).toBeVisible();
      await page.getByRole('button', { name: m.addTime }).click();
      await expect(third).toBeVisible();
      await expect(page.getByRole('button', { name: m.addTime })).toHaveCount(0);
      const daysOf = [second, third].map((g) => g.getByLabel(t.manualLog.day).inputValue());
      expect(new Set(['2026-11-18', ...(await Promise.all(daysOf))]).size).toBe(3);
      await second.getByLabel(t.manualLog.day).selectOption('2026-11-19');
      await second.getByLabel(t.manualLog.time).fill('18:15');
      await expect(page.getByLabel(m.text)).toHaveValue(/18:15/);
      await check('5v-ask-times');
      await third.getByRole('button').click();
      await expect(third).toHaveCount(0);
      await page.getByRole('button', { name: m.send }).click();
      await expect(page.getByText(m.sent)).toBeVisible();
      expect((await shared()).at(-1)).toMatch(/#\/einladung\?a=jogging&t=2026-11-18T[^&]+&t=2026-11-19T18%3A15&d=/);
      await expect(session.getByText(m.openTimes_other.replace('{{count}}', '2'))).toBeVisible();

      // Back with the answer: that comes first now. Which time it is, and the session stands on that day.
      await page.getByRole('button', { name: m.close, exact: true }).click();
      await session.getByRole('button', { name: new RegExp(`^${m.noteAnswer}`) }).click();
      await expect(page.getByText(m.askAgain)).toBeVisible();
      await expect(page.getByLabel(m.text)).toBeHidden();
      await page.getByLabel(m.who).fill('Kim');
      await page.getByRole('button', { name: m.yes }).click();
      await expect(page.getByRole('alert')).toHaveText(m.pickFirst);
      await page.getByRole('radio', { name: m.otherTime }).check();
      await expect(page.locator('.meet-answer').getByLabel(t.manualLog.day, { exact: true })).toBeVisible();
      await page.getByRole('radio', { name: /18:15/ }).check();
      await check('5w-agreed-time');
      await page.getByRole('button', { name: m.yes }).click();
      await expect(page.getByText(m.saved)).toBeVisible();
      const moved = page.locator('.sessions > li').filter({ hasText: m.with.replace('{{name}}', 'Kim') });
      await expect(moved).toContainText('18:15');
      await expect(page.locator('#day-title')).toContainText('19');
      await check('5x-moved-to-agreed');

      // Somebody else's invitation with several times: what is planned stands next to each, one goes into the plan.
      await page.goto(`/${three}`);
      await expect(page.locator('.choice').first()).toContainText('18:15');
      await check('5y-invite-times-busy');
      await page.getByRole('radio').nth(1).check();
      await page.getByRole('button', { name: m.add }).click();
      await expect(page.getByText(m.added)).toBeVisible();
      await expect(page.getByRole('radio')).toHaveCount(0);
      await expect(page.getByRole('button', { name: m.add })).toHaveCount(0);
      await page.reload();
      await expect(page.getByText(m.already)).toBeVisible();
    });

    test(`big goal: set it, see the way, and find the long session in the week (${lang})`, async ({ page }, info) => {
      test.setTimeout(60_000);
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await runSetup(
        page,
        lang,
        [
          ['wednesday', 'evening'],
          ['friday', 'evening'],
          ['saturday', 'morning'],
        ],
        ['run'],
      );
      await expect(page.locator('#today-title')).toBeVisible();
      await page.goto('/#/pfad');
      await goalOf(page).getByRole('button', { name: t.mixer.aim }).click();
      await goalOf(page).getByRole('button', { name: t.crate.big.title }).click();
      await goalOf(page).getByRole('link', { name: t.mixer.setUp }).click();
      await expect(page.getByRole('heading', { name: t.bigGoal.title, level: 2 })).toBeVisible();
      await expect(page.getByLabel(t.bigGoal.activity)).toHaveValue('jogging');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.distanceKm);
      await page.getByLabel(t.bigGoal.km).fill('21');
      await page.getByLabel(t.bigGoal.date).fill('2027-02-20');
      await page.getByLabel(t.bigGoal.fromKm).fill('10');
      await page.getByLabel(t.bigGoal.fromMin).fill('65');
      await page.getByLabel(t.bigGoal.name).fill('Seelauf');
      await expect(page.getByText(t.bigGoal.reaches.replace('{{km}}', '21'))).toBeVisible();
      await check('5g-big-goal-form');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByText(t.bigGoal.saved)).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Seelauf' })).toBeVisible();
      await page.getByText(t.bigGoal.weeks).click();
      await expect(page.locator('.way-list li')).toHaveCount(14);
      await check('5h-big-goal-way');
      await page.getByText(t.bigGoal.weeks).click();
      const me = await firstRow<object>(page, 'profiles');
      for (const look of [
        { theme: 'poster', colour: 'yellow' },
        { theme: 'mixtape', colour: 'pink' },
      ]) {
        await seed(page, { profiles: [{ ...me, look }] });
        await expect(page.locator(`html[data-theme="${look.theme}"]`)).toHaveCount(1);
        await check(`5h-big-goal-way-${look.theme}`);
      }
      await seed(page, { profiles: [me] });
      // Who runs for more than half an hour already needs no plan that leads there (#354).
      await page.goto('/#/mein-ziel');
      await expect(page.locator('#aim-now')).toHaveText('Seelauf');
      await expect(page.getByRole('link', { name: t.aim.toRunPlan })).toHaveCount(0);
      await page.goto('/#/');
      await expect(page.locator('.aim-line')).toContainText('Seelauf');
      await check('5i-big-goal-today');
      // Next week has no plan yet: the long session is part of the first suggestion.
      await page.goto('/#/woche');
      await page.getByRole('button', { name: t.plan.nextWeek }).click();
      await page.getByRole('button', { name: t.plan.make }).click();
      await expect(page.getByText(new RegExp(`, ${t.bigGoal.effort.long}$`)).first()).toBeVisible();
      await check('5j-big-goal-week');

      // Six weeks later with nothing done (#258): it asks instead of building on the old number, in the week and here.
      await page.clock.setFixedTime(new Date(2026, 11, 30, 10, 0));
      await page.reload();
      const since = async () => (await firstRow<{ bigGoal: { since: string } }>(page, 'profiles')).bigGoal.since;
      await page.getByRole('button', { name: t.plan.nextWeek }).click();
      await page.getByRole('button', { name: t.plan.make }).click();
      await expect(page.locator('.notes')).toContainText(lang === 'de' ? 'Trag es unter' : 'Add it under');
      await expect(page.getByText(new RegExp(`, ${t.bigGoal.effort.long}$`))).toHaveCount(0);
      await page.goto('/#/ziel');
      await expect(page.getByText(t.bigGoal.ask)).toBeVisible();
      await expect(page.locator('.way-list')).toHaveCount(0);
      await check('5k-big-goal-ask');
      // Only a new name: the old entry does not become a recent one.
      await page.getByRole('button', { name: t.bigGoal.change }).click();
      await expect(page.getByLabel(t.bigGoal.fromKm)).toHaveValue('');
      await page.getByLabel(t.bigGoal.name).fill('Seerunde');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByRole('heading', { name: 'Seerunde' })).toBeVisible();
      expect(await since()).toBe('2026-11-18');
      await page.getByRole('button', { name: t.bigGoal.askButton }).click();
      await expect(page.getByLabel(t.bigGoal.fromKm)).toBeFocused();
      await check('5k-big-goal-ask-form');
      await page.getByLabel(t.bigGoal.fromKm).fill('6');
      await page.getByLabel(t.bigGoal.fromMin).fill('40');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByText(t.bigGoal.ask)).toHaveCount(0);
      await expect(page.getByText(t.bigGoal.weeks)).toBeVisible();
      expect(await since()).toBe('2026-12-30');
      await page.getByRole('button', { name: t.bigGoal.end }).click();
      await expect(page.getByText(t.bigGoal.ended)).toBeVisible();
      await expect(page.getByLabel(t.bigGoal.km)).toBeVisible();
    });

    test(`your weeks: bars, one week opened, then and now, new sports (${lang})`, async ({ page }, info) => {
      const w = t.weeks;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await quickSetup(page, lang);
      const alex = await firstRow<{ id: string }>(page, 'profiles');
      // Mondays of the last twelve weeks: 31 August to 16 November; the week of 5 October was a pause.
      const done = [3, 2, 4, 3, 1, 0, 2, 4, 3, 0, 5, 1];
      const at = (week: number, day: number) => {
        const d = new Date(2026, 7, 31 + week * 7 + day);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      const logs = done.flatMap((count, week) =>
        Array.from({ length: count }, (_, i) => ({
          id: `w${week}-${i}`,
          profileId: alex.id,
          activityTypeId: i === 1 ? 'mtb' : week > 6 && i === 2 ? 'swimming-laps' : 'yoga',
          start: `${at(week, i)}T18:00`,
          durationMin: i === 1 ? 90 : 45,
          ...(i === 1 ? { distanceKm: 20 + week } : {}),
          ...(week === 10 && i === 1 ? { plannedSessionId: 'with-sam' } : {}),
          source: 'manual',
        })),
      );
      const test = (id: string, on: string, result: object) => ({
        id,
        profileId: alex.id,
        at: `${on}T08:00`,
        source: 'tap',
        test: true,
        ...result,
      });
      await seed(page, {
        profiles: [
          {
            ...alex,
            goals: [{ kind: 'sessions', target: 3 }],
            pauses: [{ from: at(5, 0), to: at(5, 6) }],
          },
        ],
        loggedActivities: logs,
        plannedSessions: [
          {
            id: 'with-sam',
            profileId: alex.id,
            activityTypeId: 'mtb',
            start: `${at(10, 1)}T18:00`,
            durationMin: 90,
            status: 'done',
            why: { de: 'Deine Wahl.', en: 'Your choice.' },
            meet: { with: 'Sam' },
          },
        ],
        practiceSets: [
          test('t1', '2026-09-20', { exerciseId: 'push-up', reps: 8 }),
          test('t2', '2026-11-12', { exerciseId: 'push-up', reps: 14 }),
          test('t3', '2026-10-01', { exerciseId: 'plank', seconds: 50 }),
          test('t4', '2026-11-05', { exerciseId: 'plank', seconds: 40 }),
        ],
      });
      await tab(page, t.nav.me).click();
      await page.getByRole('link', { name: w.link }).click();
      await expect(page).toHaveTitle(title(w.title));
      const rows = page.locator('.history-rows > li');
      await expect(rows).toHaveCount(12);
      await expect(rows.nth(6)).toContainText(w.paused);
      await expect(page.getByRole('button', { name: w.units.sessions, exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await rows.nth(1).getByRole('button').click();
      await expect(rows.nth(1)).toContainText(w.goalMet);
      await expect(rows.nth(1)).toContainText(w.with.replace('{{names}}', 'Sam'));
      // A lower result stands alone, without the better one from before.
      const facts = page.locator('.history-facts > li');
      await expect(facts.nth(0)).toContainText('14');
      await expect(facts.nth(0)).toContainText('8');
      await expect(facts.nth(1)).toContainText('40');
      await expect(facts.nth(1)).not.toContainText('50');
      await expect(page.locator('.history-facts').last().locator('li')).toHaveCount(1);
      await check('38a-weeks');
      await page.getByRole('button', { name: w.units.km, exact: true }).click();
      await expect(rows.nth(1).getByRole('button')).toContainText('30');
      await rows.nth(1).getByRole('button').click();
      await expect(page.locator('.history-open')).toHaveCount(0);
      await check('38b-weeks-km');
      const me = await firstRow<object>(page, 'profiles');
      for (const theme of ['poster', 'mixtape'] as const) {
        await seed(page, { profiles: [{ ...me, look: { theme, colour: theme === 'poster' ? 'yellow' : 'pink' } }] });
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await rows.nth(1).getByRole('button').click();
        await check(`38c-weeks-${theme}`);
      }
    });

    test(`goals that add up: a year and a number, counted only (${lang})`, async ({ page }, info) => {
      test.setTimeout(60_000);
      const c = t.collect;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await quickSetup(page, lang);
      const alex = await firstRow<{ id: string; goals: object[] }>(page, 'profiles');
      const ride = (id: string, day: string, distanceKm: number) => ({
        id,
        profileId: alex.id,
        activityTypeId: 'mtb',
        start: `2026-${day}T18:00`,
        durationMin: 90,
        distanceKm,
        source: 'manual',
      });
      await seed(page, {
        profiles: [{ ...alex, style: 'personal', hobbies: ['mtb', 'yoga'] }],
        loggedActivities: [ride('a', '03-10', 220), ride('b', '11-11', 38), ride('c', '11-16', 30)],
      });
      await page.goto('/#/pfad');
      await goalOf(page).getByRole('button', { name: t.mixer.aim }).click();
      await goalOf(page).getByRole('button', { name: t.crate.year.title }).click();
      await goalOf(page).getByRole('link', { name: t.mixer.setUp }).click();
      await expect(page).toHaveTitle(title(c.title));

      // The amount comes from the last weeks: 288 km so far, and 43 days at 68 km in 56.
      await expect(page.getByLabel(c.target.km)).toHaveValue('340');
      await check('37a-collect-form');
      await page.getByLabel(c.target.km).fill('0');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.collectTarget);
      await page.getByLabel(c.target.km).fill(lang === 'de' ? '1.500' : '1,500');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByText(c.saved)).toBeVisible();
      // From here back to its new pad, already lit.
      await page.getByRole('link', { name: t.mixer.see }).click();
      await expect(goalOf(page).locator('h3')).toContainText('km');
      await expect(goalOf(page)).toContainText(t.mixer.plugged);
      await page.goBack();
      const big = lang === 'de' ? '1.500' : '1,500';
      const so = c.so.km.replace('{{done}}', '288').replace('{{target}}', big);
      await expect(page.getByText(so)).toBeVisible();

      // A number, with sets entered right here; a day counts up to its limit.
      await page.goto('/#/sammeln/zahl');
      await page.getByLabel(c.target.number).fill('1000');
      await check('37b-collect-number');
      await page.getByRole('button', { name: t.common.save }).click();
      const add = async (reps: string) => {
        await page.getByLabel(c.reps).fill(reps);
        await page.getByRole('button', { name: c.add }).click();
      };
      await add('12');
      await expect(page.getByText(c.today.replace('{{done}}', '12').replace('{{max}}', '60'))).toBeVisible();
      await check('37c-collect-goals');
      await add('70');
      await expect(page.getByText(c.todayFull)).toBeVisible();
      await page.getByRole('button', { name: c.undo }).click();
      await expect(page.getByText(c.todayFull)).toHaveCount(0);

      // On the desk each lights what feeds it; the weekly goal is as it was.
      await page.goto('/#/pfad');
      await goalOf(page)
        .getByRole('button', { name: `${big} km` })
        .click();
      await expect(goalOf(page)).toContainText(lang === 'de' ? 'Mountainbiken' : 'Mountain biking');
      await expect(goalOf(page)).not.toContainText('Yoga');
      await expect(spot(page, 'sport')).toHaveClass(/ lit/);
      await check('37d-collect-desk');
      await goalOf(page)
        .getByRole('button', { name: lang === 'de' ? '1.000 ×' : '1,000 ×' })
        .click();
      await expect(goalOf(page)).toContainText(t.mixer.mini);
      const me = await firstRow<{ goals: object[] }>(page, 'profiles');
      expect(me.goals).toEqual(alex.goals);
      for (const theme of ['poster', 'mixtape'] as const) {
        await seed(page, { profiles: [{ ...me, look: { theme, colour: theme === 'poster' ? 'yellow' : 'pink' } }] });
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await check(`37e-collect-desk-${theme}`);
      }

      await page.goto('/#/sammeln');
      await page
        .getByRole('button', { name: new RegExp(`^${c.end}`) })
        .first()
        .click();
      await page.getByRole('button', { name: t.common.removeConfirm }).click();
      await expect(page.getByText(c.ended)).toBeVisible();
      await expect(page.getByText(so)).toHaveCount(0);
    });

    test(`own plan: enter the days, get them in order and go through one (${lang})`, async ({ page }, info) => {
      test.setTimeout(60_000);
      const o = t.ownPlan;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await runSetup(
        page,
        lang,
        [
          ['wednesday', 'evening'],
          ['friday', 'evening'],
          ['saturday', 'morning'],
        ],
        ['home'],
      );
      await expect(page.locator('#today-title')).toBeVisible();
      await page.goto('/#/ich/einstellungen');
      await page.getByRole('link', { name: t.me.links.plan }).click();
      await expect(page.getByRole('heading', { name: o.title, level: 2 })).toBeVisible();
      await page.getByLabel(o.addExercise).selectOption('push-up');
      await page.getByLabel(o.addExercise).selectOption('plank');
      await page.getByRole('textbox', { name: o.day }).fill(lang === 'de' ? 'Oberkörper' : 'Upper body');
      await page.getByLabel(o.note).fill('4 × 6\n3 × 40 s');
      await page.getByRole('button', { name: o.addDay }).click();
      const second = page.locator('.plan-days > li').nth(1);
      await second.getByLabel(o.day).fill('');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.planDayName);
      await second.getByLabel(o.day).fill(lang === 'de' ? 'Beine' : 'Legs');
      await expect(page.getByRole('alert')).toHaveCount(0);
      await second.getByLabel(o.addExercise).selectOption('prisoner-squat');
      await page.getByLabel(o.perWeek).fill('5');
      await expect(page.getByRole('link', { name: o.goalLink })).toBeVisible();
      await check('5k-own-plan-form');
      await page.getByLabel(o.perWeek).fill('2');
      await page.getByRole('button', { name: t.common.save }).click();
      await expect(page.getByText(o.saved)).toBeVisible();
      await check('5l-own-plan-saved');

      // The next week has both days, in the order of the plan.
      await page.goto('/#/woche');
      await page.getByRole('button', { name: t.plan.nextWeek }).click();
      await page.getByRole('button', { name: t.plan.make }).click();
      const upper = lang === 'de' ? 'Oberkörper' : 'Upper body';
      await expect(page.getByText(upper, { exact: true }).first()).toBeVisible();
      await check('5m-own-plan-week');

      // A day that is planned opens as a run-through with the person's own note.
      const programme = await firstRow<{ id: string; profileId: string }>(page, 'programmes');
      const day = {
        id: 'own-day',
        profileId: programme.profileId,
        programmeId: programme.id,
        activityTypeId: 'bodyweight-vigorous',
        planDay: { name: upper, note: '4 × 6\n3 × 40 s' },
        workout: { templateId: 'own-plan', exerciseIds: ['push-up', 'plank'] },
        start: '2026-11-18T18:00',
        durationMin: 45,
        why: {
          de: `${upper} am Mittwoch: Tag 1 von 2 in „Mein Plan“.`,
          en: `${upper} on Wednesday: day 1 of 2 in "My plan".`,
        },
        status: 'accepted',
      };
      await seed(page, { plannedSessions: [day] });
      await page.goto('/#/workout/own-day');
      await expect(page.getByRole('heading', { name: upper, level: 2 })).toBeVisible();
      await check('5n-own-plan-day');
      await page.getByRole('button', { name: t.workout.start }).click();
      await expect(page.getByText('4 × 6')).toBeVisible();
      await check('5o-own-plan-run');

      await page.goto('/#/plan');
      await expect(page.getByRole('textbox', { name: o.day }).first()).toHaveValue(upper);
      await page.getByRole('button', { name: o.remove, exact: true }).click();
      await page.getByRole('button', { name: t.common.removeConfirm }).click();
      await expect(page.getByText(o.removed)).toBeVisible();
    });

    test(`track: the week as a loop, sound after a tap, duet, done (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      // Counts the sounds that are really started, without anything to listen to.
      await page.addInitScript(() => {
        const w = window as unknown as { started: number };
        w.started = 0;
        const start = OscillatorNode.prototype.start;
        OscillatorNode.prototype.start = function (...a) {
          w.started++;
          return start.apply(this, a);
        };
      });
      const started = () => page.evaluate(() => (window as unknown as { started: number }).started);
      await quickSetup(page, lang);
      const alex = await firstRow<{ id: string; householdId: string }>(page, 'profiles');
      const home = await firstRow<{ id: string; memberIds: string[] }>(page, 'households');
      await seed(page, {
        profiles: [{ ...alex, id: 'sam', name: 'Sam' }],
        households: [{ ...home, memberIds: [alex.id, 'sam'], gameMode: 'cooperative' }],
        ...trackWeek(alex.id, 'sam'),
      });

      // Heute shows this week's cover and the way in.
      const played = (done: number) => t.track.played.replace('{{done}}', String(done)).replace('{{count}}', '6');
      const card = page.getByRole('region', { name: t.track.title });
      await openMore(page, lang);
      await expect(card).toContainText(played(3));
      await card.scrollIntoViewIfNeeded();
      await shot(page, '12-today-track', project, lang);
      await card.getByRole('link', { name: t.track.open }).click();
      await expect(page).toHaveTitle(title(t.track.title));

      const day = (d: 'monday' | 'wednesday' | 'saturday') =>
        page.getByRole('button', { name: new RegExp(`, ${DAY_NAMES[lang][d]}: `) });
      await expect(page.locator('.track .hero')).toContainText(played(3));
      await expect(day('wednesday')).toHaveAttribute('aria-pressed', 'true');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12a-track', project, lang);

      // Nothing sounds before the tap; playing and stopping are the same button.
      expect(await started()).toBe(0);
      await page.getByRole('button', { name: t.track.play }).click();
      await expect.poll(started).toBeGreaterThan(0);
      await page.getByRole('button', { name: t.track.stop, exact: true }).click();
      await expect(page.getByRole('button', { name: t.track.play })).toBeVisible();

      // The keyboard reaches every day; a later session can't be ticked off yet.
      await day('saturday').focus();
      await page.keyboard.press('Enter');
      const list = page.locator('.track-notes');
      await expect(list).toContainText(lang === 'de' ? 'Mountainbiken' : 'Mountain biking');
      await expect(list).toContainText(t.track.planned);

      // The duet adds Sam's notes to the ring and the day.
      await day('monday').click();
      await expect(list.locator('li')).toHaveCount(1);
      await page.getByRole('button', { name: t.track.duet.replace('{{names}}', 'Sam') }).click();
      await expect(list.locator('li')).toHaveCount(2);
      await expect(list).toContainText('Sam');
      // Both were active on Monday: a second voice, and the card says so.
      await expect(page.getByText(t.track.secondVoice)).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '12b-track-duet', project, lang);

      // Done today: the sketch becomes music.
      await day('wednesday').click();
      await list.getByRole('button').click();
      await expect(list).toContainText(t.track.done);
      await expect(page.locator('.track .hero')).toContainText(played(4));
    });

    test(`tour: the level with its picture, from the first to the last (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      await quickSetup(page, lang);
      const alex = await firstRow<{ id: string }>(page, 'profiles');
      await tab(page, t.nav.me).click();
      const tour = page.locator('.tour');
      await expect(tour.getByRole('heading')).toHaveText(t.tour.level.replace('{{level}}', '1'));
      await expect(tour).toContainText(t.tour.next.replace('{{next}}', '2').replace('{{left}}', '500'));
      await expect(tour.locator('details')).toHaveCount(0);
      await expect(tour.locator('.joke')).toHaveText(t.jokes.tour.light[0]!);

      // Three sessions in each of the last weeks (today is Wednesday, 18 November 2026).
      const logs = (weeks: number) =>
        Array.from({ length: weeks * 3 }, (_, i) => ({
          id: `log-${i}`,
          profileId: alex.id,
          activityTypeId: 'jogging',
          start: `${new Date(Date.UTC(2026, 10, 16 - (Math.floor(i / 3) + 1) * 7 + (i % 3) * 2)).toISOString().slice(0, 10)}T18:00`,
          durationMin: 60,
          source: 'manual',
        }));
      await seed(page, { loggedActivities: logs(5) });
      await expect(tour.getByRole('heading')).toHaveText(t.tour.level.replace('{{level}}', '3'));
      await expect(tour.locator('details')).toHaveCount(1);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '10t-tour', project, lang);

      await seed(page, { loggedActivities: logs(110) });
      await expect(tour.getByRole('heading')).toContainText(/1\d$/);
      await tour.getByText(t.tour.plan).click();
      await expect(tour.locator('.tour-plan li')).toHaveCount(10);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '10u-tour-world', project, lang);
    });

    test(`patterns, remix and the humour setting (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      await quickSetup(page, lang);
      const alex = await firstRow<{ id: string }>(page, 'profiles');
      // Nothing to say yet: the page explains when it will.
      await page.goto('/#/muster');
      await expect(page.locator('main')).toContainText(t.patterns.early);
      await page.goto('/#/remix');
      await expect(page.locator('main')).toContainText(t.remix.notNow);

      // Eight weeks: Tuesday evenings always, Friday evenings mostly not (today is Wednesday, 18 November 2026).
      const at = (week: number, offset: number) => {
        const d = new Date(Date.UTC(2026, 10, 16 - week * 7 + offset));
        return `${d.toISOString().slice(0, 10)}T18:00`;
      };
      const weeks = [1, 2, 3, 4, 5, 6, 7, 8];
      const session = (id: string, start: string, activityTypeId: string, done: boolean) => ({
        id,
        profileId: alex.id,
        start,
        activityTypeId,
        durationMin: 45,
        status: done ? 'done' : 'missed',
        why: { de: 'Passt.', en: 'Fits.' },
      });
      await seed(page, {
        plannedSessions: weeks.flatMap((w) => [
          session(`t${w}`, at(w, 1), 'weight-training', true),
          session(`f${w}`, at(w, 4), 'yoga', w < 3),
        ]),
        loggedActivities: weeks.map((w) => ({
          id: `lt${w}`,
          profileId: alex.id,
          start: at(w, 1),
          activityTypeId: 'weight-training',
          durationMin: 45,
          source: 'manual',
          plannedSessionId: `t${w}`,
        })),
      });
      const part = t.patterns.parts.evening;
      const slot = (day: string) => t.patterns.slot.replace('{{day}}', day).replace('{{part}}', part);
      const [tuesday, friday] = lang === 'de' ? ['Dienstag', 'Freitag'] : ['Tuesday', 'Friday'];
      const good = t.patterns['slot-good'].title.replace('{{slot}}', slot(tuesday!));
      const bad = t.patterns['slot-bad'].title.replace('{{slot}}', slot(friday!));

      await page.goto('/#/track');
      await page.getByRole('link', { name: t.patterns.open }).click();
      await expect(page).toHaveTitle(title(t.patterns.title));
      await expect(page.getByRole('article', { name: good })).toContainText('8');
      await expect(page.getByRole('article', { name: good }).locator('.joke')).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12f-patterns', project, lang);

      // One change and one "not true": both cards go, only the change is listed and can be taken back.
      await page.getByRole('button', { name: t.patterns['slot-good'].action }).click();
      await expect(page.getByRole('status')).toBeFocused();
      await page.getByRole('button', { name: t.patterns.notTrueLabel.replace('{{title}}', bad) }).click();
      await expect(page.getByRole('article')).toHaveCount(0);
      const followed = page.getByRole('region', { name: t.patterns.followed });
      await expect(followed.getByRole('listitem')).toHaveCount(1);
      await expectAccessible(page);
      await shot(page, '12g-patterns-used', project, lang);
      await followed.getByRole('button').click();
      await expect(page.getByRole('article', { name: good })).toBeVisible();

      // Enough songs now: the question is on the track page. Tapping a direction only plays it.
      await page.getByRole('link', { name: t.patterns.back }).click();
      const remixCard = page.getByRole('region', { name: t.remix.title });
      await remixCard.getByRole('link', { name: t.remix.open }).click();
      await expect(page).toHaveTitle(title(t.remix.title));
      const take = page.getByRole('button', { name: t.remix.take });
      await expect(take).toHaveCount(0);
      const louder = page.getByRole('button', { name: new RegExp(t.remix.louder.name) });
      await louder.click();
      await expect(louder).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.joke')).toHaveText(t.jokes.louder.light[0]!);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12h-remix', project, lang);
      await take.click();
      await expect(remixCard).toContainText(t.remix.louder.name);
      await shot(page, '12i-remix-chosen', project, lang);
      await remixCard.getByRole('button', { name: t.remix.undo }).click();
      await expect(remixCard).toContainText(t.remix.undone);

      // Humour off: the jokes are gone, everything else stays.
      await page.goto('/#/ich/spiel');
      const humour = page.getByRole('group', { name: t.humour.title });
      await expect(humour.getByRole('button', { name: t.humour.light })).toHaveAttribute('aria-pressed', 'true');
      await humour.getByRole('button', { name: t.humour.off, exact: true }).click();
      await humour.scrollIntoViewIfNeeded();
      await expectAccessible(page);
      await page.goto('/#/muster');
      await expect(page.getByRole('article', { name: good })).toBeVisible();
      await expect(page.locator('.joke')).toHaveCount(0);
    });

    test(`the audience: after a session, under "Ich", switched off and in the plain mode (${lang})`, async ({
      page,
    }, info) => {
      test.setTimeout(90_000);
      const project = info.project.name;
      await quickSetup(page, lang);
      const alex = await firstRow<{ id: string; game: object }>(page, 'profiles');
      // Today is Wednesday, 18 November 2026. Seven active weeks, one of them after a long break.
      const log = (on: string, activityTypeId: string) => ({
        id: on,
        profileId: alex.id,
        start: `${on}T08:00`,
        activityTypeId,
        durationMin: 45,
        source: 'manual',
      });
      const applause = page.locator('.applause');
      await expect(applause).toHaveCount(0);
      await seed(page, {
        loggedActivities: [
          ...['2026-09-01', '2026-09-08', '2026-09-15', '2026-10-13', '2026-10-20'].map((d) => log(d, 'jogging')),
          log('2026-11-18', 'swimming-laps'),
        ],
      });
      await page.reload();
      await expect(applause.locator('.fan-says')).toBeVisible();
      await expect(applause).toContainText(t.fans.who.erna.about);
      await expect(applause).toContainText(t.fans.badge);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12j-applause', project, lang);

      await applause.getByRole('link', { name: t.fans.open }).click();
      const audience = page.getByRole('region', { name: t.fans.title });
      await expect(audience.getByRole('heading', { name: t.fans.title })).toBeFocused();
      await expect(audience).toContainText(t.fans.who.bruno.about);
      await expect(audience).toContainText(t.fans.hints.pingu);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12k-audience', project, lang);
      // The other looks draw cards and colours of their own.
      for (const theme of ['poster', 'mixtape']) {
        await seed(page, { profiles: [{ ...alex, look: { theme, colour: theme === 'poster' ? 'yellow' : 'pink' } }] });
        for (const hash of ['#/', '#/ich/publikum']) {
          await page.goto(`/${hash}`);
          await expect(hash === '#/' ? applause : audience).toBeVisible();
          await expectAccessible(page);
          await expectNoHorizontalScroll(page);
          await shot(page, `12${hash === '#/' ? 'j-applause' : 'k-audience'}-${theme}`, project, lang);
        }
      }

      // Off: no fans anywhere, the badges are still said.
      await page.goto('/#/ich/spiel');
      const onOff = page.getByRole('group', { name: t.fans.setting.title });
      await onOff.getByRole('button', { name: t.fans.setting.off, exact: true }).click();
      await expectAccessible(page);
      await shot(page, '12l-audience-off', project, lang);
      await page.goto('/#/');
      await expect(applause).toContainText(t.fans.badge);
      await expect(page.locator('.fan')).toHaveCount(0);
      await page.goto('/#/ich');
      await expect(page.locator('#game-title')).toBeVisible();
      await expect(audience).toHaveCount(0);

      // Plain: one line from the houseplant; with humour off not even that.
      await seed(page, { profiles: [{ ...alex, game: { enabled: false } }] });
      await page.goto('/#/');
      await page.reload();
      await expect(page.locator('.fan-line')).toBeVisible();
      await expect(applause).toHaveCount(0);
      await expectAccessible(page);
      await shot(page, '12m-plain-line', project, lang);
      await seed(page, { profiles: [{ ...alex, game: { enabled: false }, humour: 'off' }] });
      await page.reload();
      await expect(page.locator('.week-goal, .today-goal').first()).toBeVisible();
      await expect(page.locator('.fan')).toHaveCount(0);
    });

    test(`look: five colours, follows the device, each person has their own (${lang})`, async ({ page }, info) => {
      test.setTimeout(60_000);
      const project = info.project.name;
      const root = page.locator('html');
      const shows = (colour: string) => expect(root).toHaveAttribute('data-colour', colour);
      const dark = project === 'narrow-dark';
      await runSetup(page, lang, [
        ['wednesday', 'evening'],
        ['saturday', 'morning'],
      ]);
      const alex = await firstRow<{ id: string; name: string }>(page, 'profiles');
      await seed(page, {
        profiles: [alex, { ...alex, id: 'sam', name: 'Sam' }],
        ...trackWeek(alex.id, 'sam'),
      });
      await shows(dark ? 'dark' : 'blue');

      await page.goto('/#/ich/aussehen');
      const colours = page.getByRole('group', { name: t.look.colours });
      const pick = (c: 'blue' | 'red' | 'silver' | 'dark' | 'contrast') =>
        colours.getByRole('button', { name: t.look.colour[c], exact: true });
      const follow = page.getByRole('checkbox', { name: t.look.follow });
      await expect(pick('blue')).toHaveAttribute('aria-pressed', 'true');
      await expect(follow).toBeChecked();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '34a-look', project, lang);

      // A device in dark or with more contrast shows that version, until the person wants their own colours always.
      await page.emulateMedia({ colorScheme: 'dark' });
      await shows('dark');
      await page.emulateMedia({ colorScheme: 'dark', contrast: 'more' });
      await shows('contrast');
      await follow.uncheck();
      await shows('blue');
      await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light', contrast: 'no-preference' });

      for (const c of ['red', 'silver', 'dark', 'contrast', 'blue'] as const) {
        await page.goto('/#/ich/aussehen');
        await pick(c).click();
        await shows(c);
        for (const [n, where] of [
          ['today', '/#/heute'],
          ['week', '/#/woche'],
          ['discover', '/#/pfad'],
          ['me', '/#/ich'],
        ] as const) {
          await page.goto(where);
          await expect(page.locator('main h2, main h3').first()).toBeVisible();
          await expectAccessible(page);
          await shot(page, `34-${c}-${n}`, project, lang);
        }
      }

      // Kept after opening the app again; Sam still has the first look, and it follows the device.
      await page.goto('/#/ich/aussehen');
      await pick('red').click();
      const saved = () => firstRow<{ look?: { colour: string } }>(page, 'profiles').then((p) => p.look?.colour);
      await expect.poll(saved).toBe('red');
      await page.reload();
      await shows('red');
      await page.getByLabel(t.nav.person).selectOption({ label: 'Sam' });
      await shows(dark ? 'dark' : 'blue');
      await expect(pick('blue')).toHaveAttribute('aria-pressed', 'true');
    });

    for (const theme of ['poster', 'mixtape'] as const)
      test(`look: ${theme} on the screens that are used most, in every colour (${lang})`, async ({ page }, info) => {
        const project = info.project.name;
        const dark = project === 'narrow-dark';
        test.setTimeout(120_000);
        await runSetup(page, lang, [
          ['wednesday', 'evening'],
          ['saturday', 'morning'],
        ]);
        const alex = await firstRow<{ id: string; name: string }>(page, 'profiles');
        await seed(page, {
          profiles: [alex, { ...alex, id: 'sam', name: 'Sam' }],
          ...trackWeek(alex.id, 'sam'),
        });
        const check = async (name: string) => {
          await expect(page.locator('main h2, main h3').first()).toBeVisible();
          await expectAccessible(page);
          await expectNoHorizontalScroll(page);
          await expectTextFitsAt200(page);
          await shot(page, `35-${theme}-${name}`, project, lang);
        };
        await page.goto('/#/ich/aussehen');
        await page
          .getByRole('group', { name: t.look.themes })
          .getByRole('button', { name: t.look.theme[theme], exact: true })
          .click();
        const root = page.locator('html');
        await expect(root).toHaveAttribute('data-theme', theme);
        await page.getByRole('checkbox', { name: t.look.follow }).uncheck();
        const colours = page.getByRole('group', { name: t.look.colours }).getByRole('button');
        await expect(colours).toHaveCount(5);
        await check('look');
        for (const i of dark ? [3] : [0, 1, 2, 3, 4]) {
          await page.goto('/#/ich/aussehen');
          await colours.nth(i).click();
          await expect(colours.nth(i)).toHaveAttribute('aria-pressed', 'true');
          for (const [name, where] of [
            ['today', '/#/heute'],
            ['week', '/#/woche'],
          ] as const) {
            await page.goto(where);
            await check(`${i}-${name}`);
          }
        }
        // The first colour once more, on everything else.
        await page.goto('/#/ich/aussehen');
        await colours.nth(dark ? 3 : 0).click();
        for (const where of [
          'pfad',
          'reise',
          'track',
          'abenteuer',
          'ich',
          'ich/einstellungen',
          'ich/sportarten',
          'ich/band',
          'muster',
        ]) {
          await page.goto(`/#/${where}`);
          await check(where.replace('/', '-'));
        }
      });

    test(`a run logged by hand ticks the planned one off (#288) (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, project, lang);
      };
      await runSetup(page, lang, [['wednesday', 'evening']], ['run']);
      const ask = page.getByRole('region', { name: t.recorded.title });
      const log = async () => {
        await page.getByRole('button', { name: t.manualLog.open }).click();
        await page.getByLabel(t.manualLog.activity).selectOption('jogging');
        await page.getByLabel(t.manualLog.duration).fill('25');
        await page.getByRole('button', { name: t.manualLog.save }).click();
      };
      await page.goto('/#/woche');
      await log();
      await expect(ask).toContainText('25');
      await check('16e-week-was-that-it');
      // No: both stay, and it is not asked again on Heute.
      await ask.getByRole('button', { name: t.recorded.no }).click();
      await expect(ask).toHaveCount(0);
      await page.goto('/#/');
      await expect(page.locator('.week-card')).toBeVisible();
      await expect(ask).toHaveCount(0);
      // Another one, answered on Heute.
      await page.goto('/#/woche');
      await log();
      await expect(ask).toBeVisible();
      await page.goto('/#/');
      await ask.getByRole('button', { name: t.recorded.yes }).click();
      await expect(ask).toHaveCount(0);
      await expect(page.locator('.week-card .week-sum')).toContainText(t.week.sum.done_one.replace('{{count}}', '1'));
      await check('16f-today-ticked-off');
    });

    test(`Heute: a session the watch recorded in three parts is one session (#303) (${lang})`, async ({
      page,
    }, info) => {
      await runSetup(page, lang, [['wednesday', 'evening']], ['run']);
      const alex = await firstRow<{ id: string }>(page, 'profiles');
      const part = (n: number, time: string) => ({
        id: `part-${n}`,
        profileId: alex.id,
        activityTypeId: 'bouldering',
        start: `2026-11-17T${time}`,
        durationMin: 25,
        source: 'garmin',
        sourceRef: `intervals:${n}`,
        device: 'fenix 7',
      });
      await seed(page, {
        plannedSessions: [
          {
            id: 'boulder',
            profileId: alex.id,
            activityTypeId: 'bouldering',
            start: '2026-11-17T18:00',
            durationMin: 90,
            status: 'accepted',
            why: { de: 'Passt.', en: 'Fits.' },
          },
        ],
        loggedActivities: [part(1, '18:05'), part(2, '18:40'), part(3, '19:15')],
      });
      const ask = page.getByRole('region', { name: t.recorded.title });
      await expect(ask).toContainText('18:05');
      await expect(ask).toContainText('19:40');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '16g-today-recorded-parts', info.project.name, lang);
      await ask.getByRole('button', { name: t.recorded.yes }).click();
      await expect(ask).toHaveCount(0);
      await expect(page.locator('.week-card .week-sum')).toContainText(t.week.sum.done_one.replace('{{count}}', '1'));
    });

    test(`something spontaneous: in with a tap, the week makes room, in every mode (#381) (${lang})`, async ({
      page,
    }, info) => {
      const project = info.project.name;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, project, lang);
      };
      test.setTimeout(90_000);
      await runSetup(page, lang, [['wednesday', 'evening']], ['run']);
      const alex = await firstRow<{ id: string; goals: object[] }>(page, 'profiles');
      // Today is Wednesday 18 November: one done, three ahead, and the person wants four a week.
      const plan = (id: string, activityTypeId: string, start: string, status = 'accepted') => ({
        id,
        profileId: alex.id,
        activityTypeId,
        start,
        durationMin: 45,
        status,
        why: { de: 'Passt.', en: 'Fits.' },
      });
      const week = [
        plan('mon', 'yoga', '2026-11-16T18:00', 'done'),
        plan('thu', 'pilates', '2026-11-19T18:00'),
        plan('fri', 'yoga', '2026-11-20T18:00'),
        plan('sat', 'pilates', '2026-11-21T10:00'),
      ];
      const person = {
        ...alex,
        hobbies: ['bouldering', 'yoga'],
        goals: [{ kind: 'sessions', target: 4 }],
        preferredSessionMin: 45,
      };
      const reset = async (over: object, logs: object[] = []) => {
        await clear(page, 'plannedSessions');
        await clear(page, 'loggedActivities');
        await seed(page, { profiles: [{ ...person, ...over }], plannedSessions: week, loggedActivities: logs });
      };
      const sport = lang === 'de' ? 'Bouldern' : 'Bouldering';
      const card = page.locator('.fit-card');
      const button = (name: string) => card.getByRole('button', { name, exact: true });
      const addTomorrow = async () => {
        await page.getByRole('button', { name: t.fit.open }).click();
        await button(t.fit.tomorrow).click();
        await button(sport).click();
        await expect(page.locator('#fit-title')).toBeFocused();
      };
      const status = async (id: string) =>
        (await rows<{ id: string; status: string }>(page, 'plannedSessions')).find((s) => s.id === id)?.status;

      // Smart: the suggestion first, with its reason; taken, undone, and the time changed.
      await page.goto('/#/');
      await reset({ style: 'simple', game: { enabled: true } });
      await page.getByRole('button', { name: t.fit.open }).click();
      await expect(button(sport)).toBeVisible();
      await check('66a-spontaneous-open');
      await button(t.common.cancel).click();
      await addTomorrow();
      await check('66b-spontaneous-smart');
      await card.locator('.offers button').first().click();
      await expect.poll(() => status('thu')).toBe('skipped');
      await button(t.fit.undo).click();
      await expect.poll(() => status('thu')).toBe('accepted');
      await button(t.fit.time).click();
      await card.getByLabel(t.logEditor.start).fill('20:30');
      await button(t.common.save).click();
      await expect(card).toContainText('20:30');
      // Out again: the week is as it was.
      await button(t.fit.out).click();
      await expect(card).toHaveCount(0);
      await expect(page.getByText(t.fit.gone)).toBeVisible();
      expect(await rows(page, 'plannedSessions')).toHaveLength(week.length);

      // Simple: one question.
      await reset({ style: 'simple', game: { enabled: false } });
      await addTomorrow();
      await expect(card.locator('.offers')).toHaveCount(0);
      await check('66c-spontaneous-simple');
      await button(t.fit.yes).click();
      await expect.poll(() => status('thu')).toBe('skipped');
      await button(t.fit.ok).click();
      // The same again is in the plan already.
      await page.getByRole('button', { name: t.fit.open }).click();
      await button(t.fit.tomorrow).click();
      await button(sport).click();
      await expect(button(t.fit.again)).toBeVisible();

      // By hand: where the week stands, and offers only when asked for.
      await reset({ style: 'personal', game: { enabled: true } });
      await addTomorrow();
      await expect(card.locator('.offers')).toHaveCount(0);
      await check('66d-spontaneous-hand');
      await button(t.fit.adjust).click();
      await expect(card.locator('.offers li')).not.toHaveCount(0);
      await button(t.fit.keep).click();
      await expect.poll(() => status('thu')).toBe('accepted');

      // A recording nobody planned asks once.
      await reset({ style: 'simple', game: { enabled: true } }, [
        {
          id: 'watch',
          profileId: alex.id,
          activityTypeId: 'bouldering',
          start: '2026-11-17T18:00',
          durationMin: 60,
          source: 'garmin',
          sourceRef: 'intervals:1',
          device: 'fenix 7',
        },
      ]);
      await expect(card).toContainText('Garmin fenix 7');
      await check('66e-spontaneous-recorded');
      await button(t.fit.keep).click();
      await expect(card).toHaveCount(0);
      await page.reload();
      await expect(page.locator('.week-card').first()).toBeVisible();
      await expect(card).toHaveCount(0);

      // Logged in the week: the same card there.
      await reset({ style: 'simple', game: { enabled: true } });
      await page.goto('/#/woche');
      await page.getByRole('button', { name: t.manualLog.open }).click();
      await page.getByLabel(t.manualLog.activity).selectOption('bouldering');
      await page.getByRole('button', { name: t.manualLog.save }).click();
      await expect(card.locator('.offers button').first()).toBeVisible();
      await check('66f-spontaneous-week');
    });

    test(`exercises for the goal, in a kettlebell session and for yoga (#372) (${lang})`, async ({ page }, info) => {
      test.setTimeout(90_000);
      const [m, w] = [t.means, t.workout];
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await runSetup(page, lang, [['monday', 'evening']], ['run']);
      const me = await firstRow<{ id: string }>(page, 'profiles');
      const why = { de: 'Deine eigene Einheit', en: 'Your own session' };
      const own = { profileId: me.id, durationMin: 25, status: 'accepted', why };
      await seed(page, {
        profiles: [{ ...me, aim: { id: 'run', kind: 'sport', activityTypeId: 'jogging', since: '2026-11-18' } }],
        plannedSessions: [
          { ...own, id: 'kb', activityTypeId: 'kettlebell', start: '2026-11-18T12:00' },
          { ...own, id: 'yo', activityTypeId: 'yoga', start: '2026-11-18T18:00' },
        ],
      });
      // An own kettlebell session: nobody has to pick anything, but there are exercises for it.
      const main = page.getByRole('main');
      await page.goto('/#/workout/kb');
      await expect(page.getByText(m.freeIntro)).toBeVisible();
      const swing = lang === 'de' ? 'Ganzkörper mit Kettlebell' : 'Full body with a kettlebell';
      await expect(page.locator('.workout-choices > li').first()).toContainText(swing);
      await check('12f-means-own');
      await page.getByRole('button', { name: m.takeLabel.replace('{{name}}', swing) }).click();
      await expect(page.getByRole('heading', { name: swing, level: 2 })).toBeVisible();
      await expect(page.locator('.workout-list').locator('..')).toContainText(
        m.goalCount_other.split('{{total}} ')[1]!,
      );
      await expect(page.locator('.workout-list').getByText(m.forGoal).first()).toBeVisible();
      await check('12g-workout-for-goal');

      // The weight is the person's own number and goes on to the next set.
      await page.getByRole('button', { name: w.start }).click();
      await page.locator('#workout-number').fill('12');
      await page.getByLabel(w.kg).fill('0');
      await page.getByRole('button', { name: w.setDone }).click();
      await expect(page.getByRole('alert')).toHaveText(t.errors.kg);
      await page.getByLabel(w.kg).fill('12,5');
      await page.getByRole('button', { name: w.setDone }).click();
      await expect(page.getByText(lang === 'de' ? '× 12,5 kg' : '× 12.5 kg')).toBeVisible();
      await expect(page.getByLabel(w.kg)).toHaveValue(lang === 'de' ? '12,5' : '12.5');
      await check('12h-workout-weight');

      // Yoga stays yoga: a round of stretches with its times, and back to one's own programme.
      await page.goto('/#/workout/yo');
      const round = lang === 'de' ? 'Beweglichkeits-Runde' : 'Mobility round';
      await page.getByRole('button', { name: m.takeLabel.replace('{{name}}', round) }).click();
      await expect(page.locator('.workout-list > li')).toHaveCount(6);
      await expect(page.getByText(w.holds.replace('{{min}}', '30').replace('{{max}}', '120'))).toBeVisible();
      // Stretching trains no muscles, so nothing here claims to be for the running goal.
      await expect(page.locator('.workout-list').getByText(m.forGoal)).toHaveCount(0);
      await check('12i-mobility-round');
      await page.getByRole('button', { name: m.own }).click();
      await expect(main.getByRole('status')).toHaveText(m.chosenOwn);
      await expect(page.getByRole('heading', { name: 'Yoga', level: 2 })).toBeVisible();
    });

    test(`a ticked workout recorded later counts once, and a bouldering goal wants strength (#365) (${lang})`, async ({
      page,
    }, info) => {
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await runSetup(page, lang, [['wednesday', 'evening']], ['run']);
      const alex = await firstRow<{ id: string }>(page, 'profiles');
      const amrap = {
        profileId: alex.id,
        activityTypeId: 'amrap',
        start: '2026-11-17T12:00',
        durationMin: 20,
      };
      await seed(page, {
        plannedSessions: [{ ...amrap, id: 'amrap', status: 'done', why: { de: 'Passt.', en: 'Fits.' } }],
        loggedActivities: [
          { ...amrap, id: 'tick', source: 'manual', plannedSessionId: 'amrap' },
          {
            ...{ ...amrap, id: 'watch', activityTypeId: 'hiit', start: '2026-11-17T15:23' },
            ...{ source: 'garmin', sourceRef: 'intervals:1', device: 'fenix 7' },
          },
        ],
      });
      const sum = page.locator('.week-card .week-sum');
      await expect(sum).toContainText(t.week.sum.done_other.replace('{{count}}', '2'));
      const ask = page.getByRole('region', { name: t.recorded.title });
      await expect(ask).toContainText('15:23');
      await expect(ask).toContainText('12:00');
      await check('16h-today-ticked-and-recorded');
      await ask.getByRole('button', { name: t.recorded.yes }).click();
      await expect(ask).toHaveCount(0);
      await expect(sum).toContainText(t.week.sum.done_one.replace('{{count}}', '1'));

      const aim = { id: 'boulder', kind: 'sport', activityTypeId: 'bouldering', since: '2026-11-18' };
      const goals = [{ kind: 'sessions', target: 3 }];
      const me = await firstRow<object>(page, 'profiles');
      await seed(page, { profiles: [{ ...me, aim, goals, hobbies: ['bouldering', 'jogging'] }] });
      // The AMRAP brought the strength the goal asks for next to the bouldering.
      const bar = page.locator('.aim-box').getByRole('button', { name: new RegExp(t.aim.part.strength) });
      await expect(bar).toContainText('1');
      await check('16i-today-bouldering-goal');
      await page.goto('/#/mein-ziel');
      await expect(page.getByText(t.aim.does.strength)).toBeVisible();
      await check('16j-goal-bouldering');
    });

    test(`the goal: how much in one go, stuck, a look after four weeks, a big day (#372) (${lang})`, async ({
      page,
    }, info) => {
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, info.project.name, lang);
      };
      await runSetup(page, lang, [['wednesday', 'evening']], ['run']);
      const me = await firstRow<{ id: string }>(page, 'profiles');
      const since = '2026-10-20';
      const aim = { id: 'skill', kind: 'skill', journeyId: 'pull-up', since };
      const steps = ['scapula-pull', 'inverted-row', 'jumping-pull-up', 'negative-pull-up'];
      const run = { id: 'run', profileId: me.id, journeyId: 'pull-up', startedOn: since, knownStepIds: steps };
      const sets = ['10', '12', '14', '16'].map((d) => ({
        id: `set${d}`,
        profileId: me.id,
        exerciseId: 'pull-up',
        at: `2026-11-${d}T08:00`,
        reps: 1,
        source: 'tap',
      }));

      // Not one yet: the step before it is a tap away.
      await seed(page, { journeyRuns: [run], profiles: [{ ...me, aim }] });
      await page.goto('/#/heute');
      const early = page.locator('.day-snack');
      await early.getByRole('button', { name: t.daySnack.notYet }).click();
      const negative = library.find((e) => e.id === 'negative-pull-up')!.name[lang];
      await expect(early.getByRole('heading')).toHaveText(negative);
      await check('17-snack-not-yet');

      // Four days with one pull-up: something easier is one tap away.
      await seed(page, { practiceSets: sets });
      await page.reload();
      const snack = page.locator('.day-snack');
      await expect(snack).toContainText(t.daySnack.stuck.before);
      await check('17a-snack-stuck');

      // A planned practice offers the same.
      const plan = { id: 'today', profileId: me.id, exerciseId: 'pull-up', journeyId: 'pull-up', on: '2026-11-18' };
      await seed(page, { plannedSnacks: [plan] });
      const planned = page.locator('.snack-card');
      await planned.getByRole('button', { name: negative }).click();
      await expect(planned.getByRole('heading')).toHaveText(negative);
      await check('17a-practice-easier');
      await seed(page, { plannedSnacks: [{ ...plan, on: '2026-11-17' }] });

      // The look at the goal: easier and harder say what could change, and nothing moves by itself.
      await page.goto('/#/mein-ziel');
      await expect(page.getByText(t.aim.ask.look)).toBeVisible();
      await check('17b-goal-look');
      await page.getByRole('button', { name: t.aim.look.harderButton }).click();
      await expect(page.getByText(t.aim.look.harder.skill)).toBeVisible();
      await check('17c-goal-harder');
      await page.locator('.subcard').getByRole('button', { name: t.aim.adjust }).click();
      const mark = page.getByLabel(t.aim.mark.reps.split(': ')[1]!);
      await mark.fill('0');
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByText(t.errors.mark)).toBeVisible();
      await check('17d-goal-mark');
      await mark.fill('5');
      await page.getByRole('button', { name: t.common.save, exact: true }).click();
      await expect(page.getByText(t.aim.saved)).toBeVisible();
      await expect(page.getByText(t.aim.ask.look)).toHaveCount(0);

      // More than before opens the last step, and the goal still waits for the person's own number.
      await page.goto('/#/heute');
      await snack.getByRole('button', { name: t.snack.set }).first().click();
      await snack.locator('input').fill('2');
      await snack.getByRole('button', { name: t.common.save }).click();
      await expect(snack).toContainText(t.journey.mark.goal.split('{{')[0]!);
      await expect(page.locator('.aim-line')).not.toContainText(t.aim.due.reached);
      await check('17e-snack-mark');

      // The day is over: one question, and a kind word for each answer.
      const day = { id: 'day', kind: 'day', since, until: '2026-11-15', name: 'Seelauf' };
      await seed(page, { profiles: [{ ...me, aim: day }] });
      await expect(page.locator('.aim-line')).toContainText(t.aim.due.went);
      await page.goto('/#/mein-ziel');
      await check('17f-goal-day-over');
      await page.getByRole('button', { name: t.aim.went.partly.button }).click();
      await expect(page.getByText(t.aim.went.partly.text)).toBeVisible();
      await check('17g-goal-day-answered');

      // The way wants to go further than the free times: said, with the way to change them.
      const bigGoal = {
        activityTypeId: 'hiking',
        distanceKm: 25,
        date: '2027-04-10',
        from: { distanceKm: 8, durationMin: 120 },
        since: '2026-11-16',
      };
      const tour = { id: 'tour', kind: 'day', since: '2026-11-16', until: bigGoal.date, activityTypeId: 'hiking' };
      await seed(page, { profiles: [{ ...me, aim: tour, bigGoal, hobbies: ['jogging', 'hiking'] }] });
      await expect(page.getByRole('link', { name: t.bigGoal.toTimes })).toBeVisible();
      await check('17h-goal-free-time');
    });

    test(`Heute: the week in one number, kilometres, a short run, a recorded ride (${lang})`, async ({
      page,
    }, info) => {
      const project = info.project.name;
      const check = async (name: string) => {
        await expectAccessible(page);
        await expectNoHorizontalScroll(page);
        await expectTextFitsAt200(page);
        await shot(page, name, project, lang);
      };
      await runSetup(page, lang, [['wednesday', 'evening']], ['run']);
      const alex = await firstRow<{ id: string }>(page, 'profiles');
      const session = (id: string, start: string, activityTypeId: string, over = {}) => ({
        id,
        profileId: alex.id,
        start,
        activityTypeId,
        durationMin: 60,
        status: 'accepted',
        why: { de: 'Passt.', en: 'Fits.' },
        ...over,
      });
      const today = await firstRow<{ id: string; start: string }>(page, 'plannedSessions');
      await seed(page, {
        plannedSessions: [{ ...today, distanceKm: 5 }, session('tue', '2026-11-17T09:00', 'mtb', { distanceKm: 20 })],
        loggedActivities: [
          {
            id: 'ride',
            profileId: alex.id,
            activityTypeId: 'cycling',
            start: '2026-11-17T14:00',
            durationMin: 80,
            distanceKm: 23.4,
            source: 'garmin',
            sourceRef: 'intervals:1',
          },
        ],
      });

      // Yesterday's ride was recorded at another time: one question, and yes ticks it off.
      const ask = page.getByRole('region', { name: t.recorded.title });
      await expect(ask).toContainText('14:00');
      await check('16a-today-recorded');
      await ask.getByRole('button', { name: t.recorded.yes }).click();
      await expect(ask).toHaveCount(0);
      const week = page.locator('.week-card');
      const count = (done: string) => t.week.sum.done_other.replace('{{count}}', done);
      await expect(week.locator('.week-sum')).toContainText(count('1'));

      // Nobody set a time for the run: "abends", and the reason is right there (#320).
      const hero = page.locator('.hero');
      await expect(hero.locator('.eyebrow')).toHaveText(t.today.at.replace('{{time}}', t.setup.times.parts.evening), {
        ignoreCase: true,
      });
      await expect(hero.locator('.why')).toBeVisible();
      await check('16b-today-calm');

      // It is the only time there is: a short one is offered besides letting it go.
      await hero.getByRole('button', { name: t.today.notToday }).click();
      await expect(page.locator('.replan > .offers li')).toHaveCount(2);
      // The own sport, from the front door (#288).
      await expect(page.locator('.replan > .offers li').first()).toContainText(
        t.plan.fallbackTitle.split(',')[0]!.replace('{{activity}}', lang === 'de' ? 'Joggen' : 'Jogging'),
      );
      await check('16c-today-short');
      await page.getByRole('button', { name: t.common.cancel }).click();

      // Done at once; then its kilometres, filled in with the planned ones.
      await hero.getByRole('button', { name: t.plan.done }).click();
      await expect(week.locator('.week-sum')).toContainText(count('2'));
      const km = hero.getByLabel(t.today.km);
      await expect(km).toHaveValue('5');
      await expect(hero.getByText(t.today.km)).toBeFocused();
      await km.fill('viel');
      await hero.getByRole('button', { name: t.common.save }).click();
      await expect(hero.getByRole('alert')).toHaveText(t.errors.distanceKm);
      await check('16d-today-km');
      await km.fill('6,2');
      await hero.getByRole('button', { name: t.common.save }).click();
      await expect(km).toHaveCount(0);
      await expect(hero).toContainText(lang === 'de' ? '6,2 km' : '6.2 km');

      // The same number on every page, and a day opens in the week (#288).
      const sum = (await week.locator('.week-sum').textContent())!;
      await page.locator('.today-more > summary').click();
      await expectTextFitsAt200(page);
      await page.locator('.today-more .week-strip [data-day="4"] a').click();
      await expect(page).toHaveTitle(title(t.nav.week));
      await expect(page.locator('.week-sum')).toHaveText(sum);
      await expect(page.locator('[aria-pressed="true"]', { hasText: '20' })).toHaveCount(1);
    });

    test(`Sunday says why a session is short and what keeps the week small (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      await runSetup(page, lang, [['monday', 'evening']], ['yoga']);
      const alex = await firstRow<{ id: string }>(page, 'profiles');
      // Yoga on Monday fell through twice, and Monday is the only time there is.
      const fell = (start: string) => ({
        id: `x-${start}`,
        profileId: alex.id,
        start,
        activityTypeId: 'yoga',
        durationMin: 45,
        status: 'missed',
        why: { de: 'Passt.', en: 'Fits.' },
      });
      await seed(page, { plannedSessions: [fell('2026-11-09T18:00'), fell('2026-11-16T18:00')] });
      await page.clock.setFixedTime(new Date(2026, 10, 22, 18, 0));
      await page.goto('/#/sonntag');
      await page.reload();
      const main = page.locator('main');
      const h2 = page.getByRole('heading', { level: 2 });
      for (let i = 0; i < 4 && (await h2.textContent()) !== t.sunday.next.title; i++) {
        await main
          .getByRole('button', { name: new RegExp(`^(${t.common.next}|${t.sunday.skip})$`) })
          .first()
          .click();
      }
      await expect(h2).toHaveText(t.sunday.next.title);
      const row = main.getByRole('listitem').first();
      await expect(row).toContainText(
        lang === 'de' ? /Darum diesmal nur \d+ Minuten\./ : /So only \d+ minutes this time\./,
      );
      const usual = row.getByRole('button');
      await usual.click();
      await expect(usual).toContainText(new RegExp(t.sunday.next.short.replace('{{count}}', '\\d+')));
      await expect(row).not.toContainText(lang === 'de' ? 'Darum diesmal' : 'this time');
      await expect(main.getByRole('link', { name: t.sunday.note.times })).toHaveAttribute('href', '#/ich/zeiten');
      await expect(main.getByRole('link', { name: t.sunday.note.goal })).toHaveAttribute('href', '#/ich/band');
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '19g-week-change-short', project, lang);
      await page.getByRole('button', { name: t.sunday.next.take }).click();
      await expect(h2).toHaveText(t.sunday.end.title);
      const saved = await page.evaluate(
        () =>
          new Promise<{ start: string; durationMin: number }[]>((res) => {
            const r = indexedDB.open('weekbeat');
            r.onsuccess = () => {
              const all = r.result.transaction('plannedSessions').objectStore('plannedSessions').getAll();
              all.onsuccess = () => res(all.result as { start: string; durationMin: number }[]);
            };
          }),
      );
      expect(saved.find((s) => s.start.startsWith('2026-11-23'))!.durationMin).toBeGreaterThan(15);
    });

    test(`the week change on Sunday (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      await quickSetup(page, lang);
      const alex = await firstRow<{ id: string }>(page, 'profiles');
      // Eight weeks before: Tuesday evenings always, Friday evenings mostly not. This week: one done, two still open.
      const day = (offset: number) => new Date(Date.UTC(2026, 10, 16 + offset)).toISOString().slice(0, 10);
      const session = (id: string, start: string, activityTypeId: string, status: string) => ({
        id,
        profileId: alex.id,
        start,
        activityTypeId,
        durationMin: 45,
        status,
        why: { de: 'Passt.', en: 'Fits.' },
      });
      const log = (id: string, start: string) => ({
        id: `l-${id}`,
        profileId: alex.id,
        start,
        activityTypeId: 'weight-training',
        durationMin: 45,
        source: 'manual',
        plannedSessionId: id,
      });
      const weeks = [1, 2, 3, 4, 5, 6, 7, 8];
      await seed(page, {
        plannedSessions: [
          ...weeks.flatMap((w) => [
            session(`t${w}`, `${day(1 - 7 * w)}T18:00`, 'weight-training', 'done'),
            session(`f${w}`, `${day(4 - 7 * w)}T18:00`, 'yoga', w < 3 ? 'done' : 'missed'),
          ]),
          session('now-done', `${day(1)}T18:00`, 'weight-training', 'done'),
          session('now-thu', `${day(3)}T18:00`, 'weight-training', 'accepted'),
          session('now-sat', `${day(5)}T11:00`, 'yoga', 'accepted'),
        ],
        loggedActivities: [log('now-done', `${day(1)}T18:00`)],
      });
      const card = page.getByRole('region', { name: t.sunday.title });
      const h2 = page.getByRole('heading', { level: 2 });
      // Wednesday: no offer, and the page says when it is there.
      await page.goto('/#/');
      await openMore(page, lang);
      await expect(page.getByRole('region', { name: t.track.title })).toBeVisible();
      await expect(card).toHaveCount(0);
      await page.goto('/#/sonntag');
      await expect(page.locator('main')).toContainText(t.sunday.notNow);

      await page.clock.setFixedTime(new Date(2026, 10, 22, 18, 0));
      await page.goto('/#/');
      await page.reload();
      await expect(card).toContainText(t.sunday.cardText);
      await expectAccessible(page);
      await shot(page, '19a-week-change-offer', project, lang);
      await card.getByRole('link', { name: t.sunday.open }).click();
      await expect(page).toHaveTitle(title(t.sunday.title));

      // 1: what is still open. One done, one not (and back, and not again).
      const stepText = (n: number) => t.sunday.step.replace('{{n}}', String(n)).replace('{{of}}', '4');
      await expect(h2).toHaveText(t.sunday.catch.title);
      await expect(page.getByText(stepText(1))).toBeAttached();
      await expect(page.getByRole('button', { name: t.sunday.catch.later })).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '19b-week-change-open', project, lang);
      const main = page.locator('main');
      await main.getByRole('listitem').nth(0).getByRole('button', { name: t.sunday.catch.done }).click();
      const second = main.getByRole('listitem').nth(1);
      await second.getByRole('button', { name: t.sunday.catch.not }).click();
      await second.getByRole('button', { name: t.sunday.catch.undo }).click();
      await second.getByRole('button', { name: t.sunday.catch.not }).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click();

      // 2: the week as a song, with the session just ticked off in it. Mostly drums, so the name is from that list.
      await expect(h2).toHaveText(t.track.songs.drums[47 % t.track.songs.drums.length]!);
      await expect(h2).toBeFocused();
      await expect(page.locator('.hero')).toContainText(t.track.notes_other.replace('{{count}}', '2'));
      await expect(main).toContainText(t.sunday.song.quiet_other.replace('{{count}}', '5'));
      await page.getByRole('button', { name: t.sunday.song.listen }).click();
      await expect(page.getByRole('button', { name: t.track.stop })).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '19c-week-change-song', project, lang);
      await page.getByRole('button', { name: t.common.next, exact: true }).click();

      // 3: one question; the answer is confirmed before it goes on.
      await expect(h2).toHaveText(t.sunday.question.title);
      await expect(page.getByRole('article')).toHaveCount(1);
      await expect(page.getByRole('button', { name: t.sunday.skip })).toBeVisible();
      await expectAccessible(page);
      await shot(page, '19d-week-change-question', project, lang);
      await page.getByRole('article').getByRole('button').first().click();
      await expect(page.getByRole('status')).toBeFocused();
      await page.getByRole('button', { name: t.common.next, exact: true }).click();

      // 4: next week. Adjusting by hand opens the week with the proposal; taking it saves it.
      await expect(h2).toHaveText(t.sunday.next.title);
      await expect(main.getByRole('listitem').first()).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '19e-week-change-next', project, lang);
      // A trip next week is said right here, and the proposal follows; then everything back to usual.
      await page.getByRole('button', { name: t.other.titleNext }).click();
      const other = page.locator('.other-week');
      await expect(other.locator('.slot')).toHaveCount(21);
      for (let on = other.locator('.slot[aria-pressed="true"]'); (await on.count()) > 0;) await on.first().click();
      await other.getByRole('button', { name: t.other.save }).click();
      await expect(main).toContainText(t.other.saved);
      await expect(main).toContainText(t.sunday.next.empty);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await shot(page, '19h-week-change-different', project, lang);
      await other.getByRole('button', { name: t.other.reset }).click();
      await expect(main.locator('.sunday-week li').first()).toBeVisible();
      await page.getByRole('link', { name: t.sunday.next.adjust }).click();
      await expect(h2).toHaveText(t.week.title.replace('{{week}}', '48'));
      await expect(page.locator('.strip-day', { hasText: t.plan.proposed }).first()).toBeVisible();
      // Back in: nothing is open any more, so it starts with the song; the next pattern is asked, passed over here.
      await page.goto('/#/sonntag');
      await expect(h2).toHaveText(t.track.songs.drums[47 % t.track.songs.drums.length]!);
      await page.getByRole('button', { name: t.common.next, exact: true }).click();
      await page.getByRole('button', { name: t.sunday.skip }).click();
      await page.getByRole('button', { name: t.sunday.next.take }).click();
      await expect(h2).toHaveText(t.sunday.end.title);
      await expect(page.locator('.joke')).toBeVisible();
      // The accepted week as a calendar file, with the reminder chosen here.
      const toCalendar = page.getByRole('region', { name: t.toCalendar.title });
      await toCalendar.getByLabel(t.toCalendar.remind).selectOption({ label: t.toCalendar.before['30'] });
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        toCalendar.getByRole('button', { name: t.toCalendar.save }).click(),
      ]);
      expect(file.suggestedFilename()).toBe('weekbeat-2026-11-23.ics');
      const calendar = readFileSync(await file.path(), 'utf8');
      expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(1);
      expect(calendar).toContain('TRIGGER:-PT30M');
      await expect(toCalendar.getByRole('status')).toHaveText(t.toCalendar.saved);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '19f-week-change-end', project, lang);
      await page.getByRole('link', { name: t.sunday.end.today }).click();
      await expect(card).toContainText(t.sunday.cardPlanned);

      // With enough songs the question is where the sound should go. On Monday the offer is gone: the week stands.
      await seed(page, { loggedActivities: weeks.map((w) => log(`t${w}`, `${day(1 - 7 * w)}T18:00`)) });
      await card.getByRole('link', { name: t.sunday.again }).click();
      await page.getByRole('button', { name: t.common.next, exact: true }).click();
      await expect(h2).toHaveText(t.remix.title);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await page.getByRole('button', { name: new RegExp(t.remix.keep.name) }).click();
      await page.getByRole('button', { name: t.remix.take }).click();
      await expect(h2).toHaveText(t.sunday.next.title);
      await expect(main).toContainText(t.sunday.next.standing);
      await page.clock.setFixedTime(new Date(2026, 10, 23, 8, 0));
      await page.goto('/#/');
      await page.reload();
      await openMore(page, lang);
      await expect(page.getByRole('region', { name: t.track.title })).toBeVisible();
      await expect(card).toHaveCount(0);
    });

    test(`season mix: a finished season in one go, with both stories (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      await quickSetup(page, lang);
      const alex = await firstRow<{ id: string; householdId: string }>(page, 'profiles');
      const home = await firstRow<{ id: string; memberIds: string[] }>(page, 'households');
      const log = (profileId: string, start: string, activityTypeId: string) => ({
        id: `m-${profileId}-${start}`,
        profileId,
        start,
        activityTypeId,
        durationMin: 40,
        source: 'manual',
      });
      await seed(page, {
        profiles: [{ ...alex, id: 'sam', name: 'Sam' }],
        households: [{ ...home, memberIds: [alex.id, 'sam'], gameMode: 'cooperative' }],
        loggedActivities: [
          log(alex.id, '2026-06-24T18:00', 'mtb'),
          log(alex.id, '2026-07-06T18:00', 'weight-training'),
          log(alex.id, '2026-07-08T18:00', 'bodyweight-circuit'),
          log('sam', '2026-07-08T19:00', 'yoga'),
          log('sam', '2026-07-15T19:00', 'swimming-laps'),
          log(alex.id, '2026-10-20T18:00', 'yoga'),
          log(alex.id, '2026-10-27T18:00', 'yoga'),
        ],
      });
      await page.goto('/#/track');
      // Autumn still runs, so only the summer has a mix.
      const open = page.getByRole('link', { name: t.season.open });
      await expect(open).toHaveCount(1);
      await open.click();
      await expect(page).toHaveTitle(title(t.season.title));
      const hero = page.locator('.track .hero');
      await expect(hero).toContainText(t.season.songs_other.replace('{{count}}', '3'));
      await expect(hero.getByRole('button', { name: t.finale.previous })).toBeDisabled();
      await hero.getByRole('button', { name: t.finale.next }).click();
      await expect(hero).toContainText('Yoga');
      const shared = t.season.together.replace('{{days}}', DAY_NAMES[lang].wednesday);
      await expect(hero).toContainText(shared);
      await expect(page.locator('.mix-story li')).toHaveCount(3);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12e-season-mix', project, lang);
      await hero.getByRole('button', { name: t.finale.play }).click();
      await hero.getByRole('button', { name: t.track.stop, exact: true }).click();
      await expect(hero.getByRole('button', { name: t.finale.play })).toBeVisible();

      // A season that still runs has none yet.
      await page.goto('/#/saison/autumn-2026');
      await expect(page.locator('main')).toContainText(t.season.notYet);
    });

    test(`track album: past weeks as songs, open one, back to this week (${lang})`, async ({ page }, info) => {
      const project = info.project.name;
      await quickSetup(page, lang);
      const alex = await firstRow<{ id: string }>(page, 'profiles');
      const log = (start: string, activityTypeId: string) => ({
        id: `a-${start}`,
        profileId: alex.id,
        start,
        activityTypeId,
        durationMin: 40,
        source: 'manual',
      });
      await page.goto('/#/track');
      const albums = page.getByRole('region', { name: t.track.albumTitle });
      await expect(albums).toContainText(t.track.albumEmpty);

      // Three autumn weeks, one in summer, one in spring; the week of 2 November had nothing and is not mentioned.
      await seed(page, {
        loggedActivities: [
          log('2026-11-09T18:00', 'weight-training'),
          log('2026-11-11T19:00', 'yoga'),
          log('2026-11-12T18:00', 'bodyweight-circuit'),
          log('2026-10-28T18:00', 'bouldering'),
          log('2026-10-20T19:00', 'yoga'),
          log('2026-10-24T11:00', 'mtb'),
          log('2026-10-25T11:00', 'mtb'),
          log('2026-07-08T18:00', 'swimming-laps'),
          log('2026-04-15T18:00', 'jogging'),
        ],
      });
      const season = (key: 'autumn' | 'summer' | 'spring') => t.track.season[key].replace('{{years}}', '2026');
      await expect(albums.getByRole('heading', { level: 4 })).toHaveText([season('autumn'), season('summer')]);
      await expect(albums.locator('.cover')).toHaveCount(4);
      await albums.getByRole('button', { name: t.track.olderAlbums }).click();
      await expect(albums.getByRole('heading', { name: season('spring') })).toBeVisible();
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, '12c-track-album', project, lang);

      // Week 46: mostly drums, so its name comes from that list. It opens on the disc and plays.
      const name = t.track.songs.drums[46 % t.track.songs.drums.length]!;
      const cover = albums.getByRole('button', {
        name: t.track.songLabel.replace('{{name}}', name).replace('{{week}}', '46'),
      });
      await cover.click();
      await expect(page.getByRole('heading', { level: 2 })).toHaveText(name);
      await expect(page.getByRole('heading', { level: 2 })).toBeFocused();
      await expect(cover).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.track .hero')).toContainText(t.track.notes_other.replace('{{count}}', '3'));
      await expect(page.locator('.track-notes')).toContainText(t.track.done);
      await page.getByRole('button', { name: t.track.stop, exact: true }).click();
      await expectAccessible(page);
      await shot(page, '12d-track-song', project, lang);

      await page.getByRole('button', { name: t.track.current }).click();
      await expect(page.getByRole('heading', { level: 2 })).toHaveText(t.track.title);
      await expect(cover).toHaveAttribute('aria-pressed', 'false');
    });
  });
}

for (const lang of ['de', 'en'] as const) {
  const t = T[lang];

  test(`journey: start, own test, beat it on a later day, next step opens (${lang})`, async ({ page }, info) => {
    const project = info.project.name;
    await quickSetup(page, lang);
    await page.goto('/#/reise');
    const card = page.getByRole('region', { name: t.journey.title });
    const node = (exerciseId: string) =>
      card.locator('.journey-node').filter({
        has: page.getByText(library.find((e) => e.id === exerciseId)!.name[lang], { exact: true }),
      });
    const button = (name: string) => card.getByRole('button', { name, exact: true });
    const all = t.journey.all.replace('{{count}}', '31');
    await shot(page, '13r-journey-choose', project, lang);
    // "Pick one for me" shows another journey that needs nothing the household lacks.
    const shown = card.locator('h4').first();
    // Nothing is picked for the person: a few that fit, the rest behind one tap.
    await expect(shown).toHaveCount(0);
    await expect(card.locator('.journey-few button')).toHaveCount(3);
    await expect(card).toContainText(t.journey.inWeek);
    await card.getByText(all).click();
    await expect(card.locator('.journey-picks button')).toHaveCount(31);
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13s-journey-all', project, lang);
    await card.locator('.journey-few button').first().click();
    await expect(shown).toBeFocused();
    const before = (await shown.textContent())!;
    await button(t.journey.surprise).click();
    await expect(shown).not.toHaveText(before);
    await expect(shown).toBeFocused();
    await expect(card).toContainText(t.journey.notStarted);
    const plank = lang === 'de' ? 'Plank-Reise' : 'Plank journey';
    await button(plank).click();

    // Before the start nothing can be logged.
    await expect(card).toContainText(t.journey.notStarted);
    await expect(button(t.journey.addSet)).toHaveCount(0);
    await button(t.journey.start.replace('{{name}}', plank)).click();
    await expect(card).toContainText(t.journey.firstTest);

    // The first own test is only the mark to beat: the step stays open the same day.
    const saveTest = async (seconds: string) => {
      await button(t.journey.test).click();
      await card.getByLabel(t.journey.heldSeconds).fill(seconds);
      await button(t.journey.saveTest).click();
    };
    await saveTest('0');
    await expect(card.getByText(t.errors.seconds)).toBeVisible();
    await card.getByLabel(t.journey.heldSeconds).fill('20');
    await button(t.journey.saveTest).click();
    await expect(card.getByText(t.journey.testSaved)).toBeVisible();
    await expect(node('cat-plank')).toContainText(t.journey.state.now);
    await button(t.journey.addSet).click();
    await expect(card).toContainText(t.journey.setsToday_one.replace('{{count}}', '1'));
    await button(t.practice.undo).click();
    await expect(button(t.practice.undo)).toHaveCount(0);

    // As if that test and the start were last week's.
    const run = await firstRow<{ id: string }>(page, 'journeyRuns');
    const set = await firstRow<{ id: string }>(page, 'practiceSets');
    await seed(page, {
      journeyRuns: [{ ...run, startedOn: '2026-11-09' }],
      practiceSets: [{ ...set, at: '2026-11-10T18:00' }],
    });
    await saveTest('25');
    await expect(card.getByText(t.journey.unlocked.replace('{{sound}}', 'Shaker'))).toBeVisible();
    await expect(node('cat-plank')).toContainText(t.journey.state.done);
    await expect(node('plank')).toContainText(t.journey.state.now);

    // A locked step can be read and heard, not logged.
    await node('side-plank').click();
    await expect(card).toContainText(t.journey.locked);
    await expect(button(t.journey.addSet)).toHaveCount(0);

    // "I can already do this" opens the next one and can be taken back.
    await node('plank').click();
    await button(t.journey.markKnown).click();
    await expect(node('side-plank')).toContainText(t.journey.state.now);
    await expect(node('side-plank')).toHaveAttribute('aria-pressed', 'true');
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13-journey', project, lang);
    await node('plank').click();
    await button(t.journey.unmarkKnown).click();
    await expect(node('plank')).toContainText(t.journey.state.now);

    // The Pfad shows where this journey stands and logs a set right there.
    await tab(page, t.nav.path).click();
    await showSkill(page);
    const here = page.getByRole('region', { name: library.find((e) => e.id === 'plank')!.name[lang], exact: true });
    await expect(here).toContainText(plank);
    await expect(here).toContainText(t.journey.firstTest);
    const lcd = display(page);
    await lcd.getByRole('button', { name: t.journey.addSet, exact: true }).click();
    await expect(lcd).toContainText(t.journey.setsToday_one.replace('{{count}}', '1'));
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13-path-journey', project, lang);
    await lcd.getByRole('button', { name: t.practice.undo }).click();
    await expect(lcd.getByRole('button', { name: t.practice.undo })).toHaveCount(0);
    await here.getByRole('link', { name: t.journey.now.open }).click();
    await expect(page).toHaveTitle(title(t.journey.title));

    // A repetition exercise can become an Übungsblock from its step, already chosen on the block page.
    const pushUp = lang === 'de' ? 'Liegestütz' : 'Push-up';
    await card.getByText(t.journey.chooseOther).click();
    await button(pushUp).click();
    await button(t.journey.start.replace('{{name}}', pushUp)).click();
    await card.getByRole('link', { name: t.practice.start }).click();
    await expect(page.getByLabel(t.practice.exercise, { exact: true })).toHaveValue('incline-push-up');
    await expectAccessible(page);
  });

  test(`desk and crate: goal, week, stage, and what else there is (${lang})`, async ({ page }, info) => {
    const project = info.project.name;
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, project, lang);
    };
    await quickSetup(page, lang);
    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const on = (id: string, day: string, activityTypeId: string) => ({
      id,
      profileId: alex.id,
      activityTypeId,
      start: `2026-11-${day}T18:00`,
      durationMin: 60,
      source: 'manual',
    });
    const basics = lang === 'de' ? 'Kraft-Grundlagen' : 'Strength basics';
    const bridge = lang === 'de' ? 'Brücke' : 'Bridge';
    const ride = lang === 'de' ? 'Mountainbiken' : 'Mountain biking';
    await seed(page, {
      profiles: [
        {
          ...alex,
          style: 'personal',
          hobbies: ['mtb', 'yoga', 'bodyweight-circuit'],
          goals: [
            { kind: 'sessions', target: 2, activityTypeIds: ['mtb'], lead: true },
            { kind: 'sessions', target: 1, categories: ['strength'] },
          ],
          bigGoal: {
            activityTypeId: 'mtb',
            name: 'Seerunde',
            distanceKm: 60,
            date: '2027-02-20',
            from: { distanceKm: 25, durationMin: 100 },
            since: '2026-11-02',
          },
          adventures: [{ storyId: 'bandtour', startedAt: '2026-11-16T08:00', at: 0, picks: [] }],
        },
      ],
      loggedActivities: [on('a', '16', 'mtb'), on('b', '17', 'bodyweight-circuit')],
      journeyRuns: [
        {
          id: 'run',
          profileId: alex.id,
          journeyId: 'push-up',
          startedOn: '2026-10-26',
          knownStepIds: ['incline-push-up', 'knee-push-up'],
        },
      ],
      pathEnrollments: [{ id: 'e', profileId: alex.id, pathId: 'strength-basics', startedOn: '2026-11-02' }],
    });
    await page.goto('/#/pfad');
    const lcd = display(page);
    const push = library.find((e) => e.id === 'push-up')!.name[lang];

    // The goal is the concert, and what plays this week stands below it.
    await expect(signOf(page)).toContainText('Seerunde');
    await expect(spot(page, 'sport')).toContainText(ride);
    await expect(spot(page, 'skill')).toContainText(push);
    await expect(spot(page, 'guest')).toHaveClass(/ plays/);
    // The names of the places are never broken inside a word.
    const oneLine = async () => {
      const lines = await page
        .locator('.stage-spot strong')
        .evaluateAll((all) => all.map((e) => Math.round(e.clientHeight / parseFloat(getComputedStyle(e).lineHeight))));
      expect(new Set(lines)).toEqual(new Set([1]));
    };
    await oneLine();
    // Without small goals it starts in the first room and leads to them.
    await expect(roomOf(page)).toContainText(t.tour.stops.rehearsal);
    await expect(roomOf(page).getByRole('link', { name: t.setList.offer.music })).toBeVisible();
    await page.locator('.stage-how summary').click();
    await expect(page.locator('.stage-how dl > div')).toHaveCount(5);
    await check('36a-desk');

    // What the person learns; with the routine it opens a new direction.
    await showSkill(page);
    await expect(shownPad(page, 'skill')).toHaveText(push);
    await expect(lcd).toBeInViewport();
    await expect(page.locator('.journey-now')).toBeVisible();
    await check('36b-desk-skill');
    await lcd.getByRole('button', { name: t.mixer.direction }).click();
    await expect(shownPad(page, 'fork')).toBeFocused();
    await expect(lcd).toContainText(t.mixer.about.fork.replace('{{name}}', basics));
    await expect(page.locator('.journey-now')).toHaveCount(0);
    await check('36e-desk-fork');

    // What the repetitions open next has a name; the skill and yoga open an extra together.
    await onStage(page, 'short', t.mixer.mini);
    await lcd.getByRole('button', { name: t.mixer.sound }).click();
    await expect(lcd).toContainText(t.mixer.about.find.sound);
    await onStage(page, 'guest', 'Yoga');
    await lcd.getByRole('button', { name: t.pairs.names['strong-calm'] }).click();
    await expect(lcd).toContainText(t.pairs.how);
    for (const place of ['guest', 'skill'] as const) await expect(spot(page, place)).toHaveClass(/ lit/);
    await check('36f-desk-pair');

    // The other goals: one tap, and it says what feeds them. Only what does is lit.
    await goalOf(page)
      .getByRole('button', { name: new RegExp(ride) })
      .click();
    await expect(goalOf(page).locator('h3')).toBeFocused();
    await expect(goalOf(page).locator('.lamps > *')).toHaveCount(2);
    await expect(goalOf(page).locator('.lamps > .on')).toHaveCount(1);
    await expect(spot(page, 'sport')).toHaveClass(/ lit/);
    await expect(spot(page, 'skill')).not.toHaveClass(/ lit/);

    // The shelves: one for each place, each record once. An instrument leaves only its own.
    const crate = crateOf(page);
    await expect(crate.locator('.shelf')).toHaveCount(6);
    const names = await crate.locator('.crate-cover strong').allInnerTexts();
    expect(new Set(names).size).toBe(names.length);
    await spot(page, 'sport').click();
    await expect(crate.locator('.shelf')).toHaveCount(1);
    await expect(shelfOf(page, 'only').locator('h3')).toContainText(ride);
    await check('36c-crate-sport');
    // The other looks draw it in their own way.
    for (const theme of ['poster', 'mixtape'] as const) {
      const me = await firstRow<object>(page, 'profiles');
      await seed(page, { profiles: [{ ...me, look: { theme, colour: theme === 'poster' ? 'yellow' : 'pink' } }] });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await onStage(page, 'sport', ride);
      await oneLine();
      await check(`36d-desk-${theme}`);
      await lcd.getByRole('button', { name: t.stage.toCrate }).click();
    }
    await openRecord(page, lang, bridge);
    await expect(page).toHaveTitle(title(t.journey.title));
    await expect(page.getByRole('button', { name: t.journey.start.replace('{{name}}', bridge) })).toBeVisible();
  });

  test(`crate by hand: pull a record onto the stage, a surprise, and the stage to listen to (${lang})`, async ({
    page,
  }, info) => {
    const project = info.project.name;
    await quickSetup(page, lang);
    const crate = crateOf(page);
    await page.goto('/#/pfad');
    // What plays on the stage can be heard, only after a tap.
    await expect(crate.locator('.crate-cover')).not.toHaveCount(0);
    const listen = page.getByRole('button', { name: t.stage.listen, exact: true });
    await expect(listen).toBeVisible();
    const cover = shelfOf(page, 'goal').locator('.crate-cover').first();
    const name = await cover.locator('strong').innerText();
    const stage = page.locator('.stage');
    const middle = async (of: Locator) => {
      const b = (await of.boundingBox())!;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };

    // With a finger: a swipe scrolls the page and pulls nothing.
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
    await cover.scrollIntoViewIfNeeded();
    const top = () => page.evaluate(() => window.scrollY);
    const before = await top();
    let at = await middle(cover);
    await touch('touchStart', at);
    for (let i = 1; i <= 8; i++) await touch('touchMove', { x: at.x, y: at.y + i * 20 });
    await touch('touchEnd');
    await expect.poll(top).toBeLessThan(before);
    await expect(page.locator('.crate-ghost')).toHaveCount(0);
    await expect(crate.locator('.crate-asked')).toHaveCount(0);

    // The swipe has to end first: while the page still moves, the browser takes the next touch as a scroll too.
    await page.evaluate(async () => {
      let last = window.scrollY;
      for (let still = 0; still < 10; last = window.scrollY) {
        await new Promise(requestAnimationFrame);
        still = window.scrollY === last ? still + 1 : 0;
      }
    });
    // Held, it comes out and the page stays; at the edge the page moves along until the stage is there.
    await cover.scrollIntoViewIfNeeded();
    at = await middle(cover);
    await touch('touchStart', at);
    await expect(page.locator('.crate-ghost')).toBeVisible();
    await expect(stage).toHaveClass(/ target/);
    await expect(page.locator('.stage-spot.maybe')).not.toHaveCount(0);
    await touch('touchMove', { x: at.x, y: 40 });
    await expect.poll(async () => (await middle(stage)).y).toBeGreaterThan(60);
    // Away from the edge the page stands still again.
    await touch('touchMove', { x: at.x, y: 200 });
    const over = await middle(stage);
    await touch('touchMove', over);
    await expect(stage).toHaveClass(/ over/);
    await shot(page, '38g-record-in-hand', project, lang);
    // The full-page picture may have moved the page.
    await touch('touchMove', { x: over.x, y: 300 });
    await touch('touchMove', await middle(stage));
    await expect(stage).toHaveClass(/ over/);
    await touch('touchEnd');
    await expect(crate.locator('.crate-asked h4')).toBeFocused();
    await expect(crate.locator('.crate-asked')).toContainText(name);
    // Only asked for: nothing is plugged in yet.
    expect(await rows(page, 'journeyRuns')).toEqual([]);

    // With a mouse: let go elsewhere, or Escape, and it is back in the crate; the click after it opens nothing.
    await crate.getByRole('button', { name: t.crate.putBack }).click();
    for (const how of ['drop', 'escape'] as const) {
      await cover.scrollIntoViewIfNeeded();
      const from = await middle(cover);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 14, from.y, { steps: 3 });
      await expect(page.locator('.crate-ghost')).toBeVisible();
      if (how === 'escape') await page.keyboard.press('Escape');
      await page.mouse.up();
      await expect(page.locator('.crate-ghost')).toHaveCount(0);
      await expect(crate.locator('.crate-asked')).toHaveCount(0);
    }
    await cover.click();
    await expect(crate.locator('.crate-asked')).toContainText(name);
    await crate.getByRole('button', { name: t.crate.putBack }).click();

    // A surprise opens a record too, never the same twice in a row.
    const surprise = crate.getByRole('button', { name: t.crate.surprise });
    await surprise.click();
    const first = await crate.locator('.crate-asked h4').innerText();
    await expect(crate.locator('.crate-asked h4')).toBeFocused();
    await crate.getByRole('button', { name: t.crate.putBack }).click();
    await surprise.click();
    await expect(crate.locator('.crate-asked h4')).not.toHaveText(first);
    expect(await rows(page, 'journeyRuns')).toEqual([]);
    await crate.getByRole('button', { name: t.crate.putBack }).click();

    // With a bike ride in the week the sport has its part, and it moves with the sound.
    const { id } = await firstRow<{ id: string }>(page, 'profiles');
    await seed(page, {
      loggedActivities: [
        { id: 'a', profileId: id, activityTypeId: 'mtb', start: '2026-11-16T18:00', durationMin: 60, source: 'manual' },
      ],
    });
    await expect(listen).toBeVisible();
    await listen.click();
    const stop = page.getByRole('button', { name: t.stage.stop, exact: true });
    await expect(stop).toBeFocused();
    await expect(spot(page, 'sport')).toHaveClass(/ beat/);
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '38h-listen', project, lang);
    await stop.click();
    await expect(listen).toBeVisible();
    await expect(page.locator('.stage-spot.beat')).toHaveCount(0);
  });

  test(`the goal in front: on top of every page, changed, waiting, and the questions once more (${lang})`, async ({
    page,
  }, info) => {
    const project = info.project.name;
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, project, lang);
    };
    await quickSetup(page, lang);
    const line = page.locator('.aim-line');
    const wish = (kind: keyof typeof de.aim.kinds) => page.getByRole('radio', { name: t.aim.kinds[kind].name });
    const save = () => page.getByRole('button', { name: t.common.save, exact: true }).click();
    const planned = await rows(page, 'plannedSessions');
    await expect(line).toContainText(t.aim.open);
    await line.getByRole('link').click();
    await expect(page).toHaveTitle(title(t.aim.page));

    // A sport with its own dates can lead.
    await page.getByRole('button', { name: t.aim.choose, exact: true }).click();
    await expect(page.getByRole('heading', { name: t.aim.ask.first })).toBeFocused();
    await wish('sport').check();
    await save();
    await expect(page.getByRole('alert')).toHaveText(t.errors.activity);
    await page.getByLabel(t.aim.which.sport).selectOption('tennis');
    await save();
    await expect(page.getByRole('status').first()).toHaveText(t.aim.saved);
    const tennis = t.aim.title.sport.replace('{{what}}', 'Tennis');
    for (const [name, at] of [
      ['41a-goal-today', t.nav.today],
      ['41b-goal-week', t.nav.week],
      ['41c-goal-discover', t.nav.path],
    ] as const) {
      await tab(page, at).click();
      await expect(at === t.nav.path ? signOf(page) : line).toContainText(tennis);
      await check(name);
    }

    // Another one in front; the first waits and comes back with one tap.
    await roomOf(page).getByRole('link').click();
    await page.getByRole('button', { name: t.aim.other }).click();
    await wish('number').check();
    await page.getByLabel(t.aim.which.target).fill('50');
    await page.locator('summary', { hasText: t.aim.moreWith }).click();
    await page.getByLabel(t.aim.withLabel).fill('Kim');
    await check('41d-goal-form');
    await save();
    const waiting = page.getByRole('region', { name: t.aim.waiting });
    await expect(waiting).toContainText(tennis);
    await expect(waiting.getByRole('listitem')).toHaveCount(1); // "not yet" is no goal that waits
    await check('41e-goal-page');
    await waiting.getByRole('button', { name: t.aim.frontLabel.replace('{{name}}', tennis) }).click();
    await expect(page.locator('#aim-now')).toHaveText(tennis);
    await expect(waiting).toContainText('50');

    // Ending the number ends the goal that counts by it, and says so first (#322).
    await page.goto('/#/sammeln');
    await page.getByRole('button', { name: t.collect.end, exact: false }).first().click();
    await expect(page.getByText(t.collect.endsAim)).toBeVisible();
    await check('41e-goal-number-end');
    await page.getByRole('button', { name: t.common.removeConfirm }).click();
    await expect(page.getByText(t.collect.ended)).toBeVisible();
    await page.goto('/#/mein-ziel');
    await expect(page.locator('#aim-now')).toHaveText(tennis);
    await expect(waiting).toHaveCount(0);
    await page.locator('summary', { hasText: t.aim.past }).click();
    await expect(page.locator('details', { hasText: t.aim.past })).toContainText('50');
    await check('41e-goal-past');

    // A big day that moves on its own page moves here too, and stays moved (#321).
    await page.getByRole('button', { name: t.aim.other }).click();
    await wish('day').check();
    await page.getByLabel(t.aim.which.day).fill('2027-02-20');
    await page.getByLabel(t.aim.which.dayWith).selectOption('jogging');
    await save();
    await page.getByRole('link', { name: t.aim.addDistance }).click();
    await page.getByLabel(t.bigGoal.km).fill('21');
    await page.getByLabel(t.bigGoal.fromKm).fill('10');
    await page.getByLabel(t.bigGoal.fromMin).fill('65');
    await save();
    await page.getByRole('button', { name: t.bigGoal.change }).click();
    await page.getByLabel(t.bigGoal.date).fill('2027-03-20');
    await save();
    await page.goto('/#/mein-ziel');
    await expect(page.locator('#aim-now')).toBeVisible();
    await page.getByRole('button', { name: t.aim.adjust }).click();
    await expect(page.getByLabel(t.aim.which.day)).toHaveValue('2027-03-20');
    await page.getByLabel(t.aim.which.name).fill('Seelauf');
    await save();
    const moved = await firstRow<{ aim: { until: string }; bigGoal: { date: string; name: string } }>(page, 'profiles');
    expect([moved.aim.until, moved.bigGoal.date, moved.bigGoal.name]).toEqual(['2027-03-20', '2027-03-20', 'Seelauf']);
    await page.getByRole('button', { name: t.aim.frontLabel.replace('{{name}}', tennis) }).click();
    await expect(page.locator('#aim-now')).toHaveText(tennis);

    // The questions once more: everything filled in, and only the change is saved.
    const before = await firstRow<object>(page, 'profiles');
    await page.getByRole('link', { name: t.aim.questions }).click();
    await expect(page.getByRole('heading', { name: t.aim.ask.first })).toBeVisible();
    await expect(wish('sport')).toBeChecked();
    const next = page.getByRole('button', { name: t.common.next, exact: true });
    await next.click();
    await expect(page.getByRole('button', { name: 'Tennis', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await next.click();
    await expect(slot(page, lang, 'monday', 'evening')).toHaveAttribute('aria-pressed', 'true');
    await next.click();
    await page.getByRole('radio', { name: new RegExp(`^${t.setup.wishes.plan.auto.name}`) }).check();
    await check('41f-questions-again');
    await page.getByRole('button', { name: t.setup.again.save, exact: true }).click();
    await expect(page).toHaveTitle(title(t.aim.page));
    expect(await firstRow(page, 'profiles')).toEqual({ ...before, autoPlan: true });
    expect(await rows(page, 'plannedSessions')).toEqual(planned);
  });

  test(`the goal leads the week: its parts, three challenges and records that say why (${lang})`, async ({
    page,
  }, info) => {
    const project = info.project.name;
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, project, lang);
    };
    await quickSetup(page, lang);
    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const aim = { id: 'aim', kind: 'fitter', since: '2026-11-16' };
    const me = { ...alex, hobbies: ['hiking', 'mtb'], goals: [{ kind: 'sessions', target: 3 }], aim };
    const why = { de: 'Deine Wahl.', en: 'Your choice.' };
    const log = { id: 'l', profileId: alex.id, activityTypeId: 'bodyweight-moderate', start: '2026-11-16T18:00' };
    const hike = { id: 'h', profileId: alex.id, activityTypeId: 'hiking', start: '2026-11-21T10:00' };
    await seed(page, {
      profiles: [me],
      loggedActivities: [{ ...log, durationMin: 30, source: 'manual' }],
      plannedSessions: [{ ...hike, durationMin: 90, source: 'manual', status: 'accepted', why }],
    });
    await page.goto('/#/');
    const parts = page.getByRole('list', { name: t.aim.week });
    const bar = (name: string) => parts.getByRole('button', { name: new RegExp(`^${name}`) });
    await expect(bar(t.aim.part.endurance)).toContainText(t.aim.bar.planned);
    await expect(bar(t.aim.part.strength)).toContainText(t.aim.bar.done);
    // A tap says which sessions bring it.
    await bar(t.aim.part.endurance).click();
    await expect(page.locator('.aim-detail')).toContainText(lang === 'de' ? 'Wandern (Sa' : 'Hiking (Sat');

    // Three for the week, with nothing to join and nothing to lose.
    await check('41g-goal-fitter-today');

    // They open right here on Heute (#384).
    const challenges = page.locator('.week-challenges');
    await challenges.locator('summary').click();
    await expect(challenges.getByRole('listitem')).toHaveCount(3);
    await check('41g-challenges-today');

    // Entdecken shows what the goal needs, and every record in front says what it is good for.
    await tab(page, t.nav.path).click();
    await expect(spot(page, 'endurance')).toHaveClass(/ plays/);
    await expect(spot(page, 'strength')).toHaveClass(/ plays/);
    const crate = crateOf(page);
    await spot(page, 'strength').click();
    await expect(display(page).getByRole('link', { name: t.journey.challenge.source })).toHaveAttribute(
      'href',
      /^https/,
    );
    const cover = crate.locator('.crate-cover').first();
    await expect(cover.locator('.crate-for')).toHaveText(t.crate.for.goal.replace('{{name}}', t.aim.part.strength));
    await check('41h-goal-fitter-discover');
    await cover.click();
    await expect(crate.locator('.crate-asked')).toContainText(t.crate.why.title);
    await check('41i-record-why');

    // A goal sport without a place can't be planned: the line says so and leads to the places.
    await seed(page, { profiles: [{ ...me, aim: { ...aim, kind: 'sport', activityTypeId: 'bouldering' } }] });
    await tab(page, t.nav.today).click();
    await page.getByRole('link', { name: t.aim.part.place }).click();
    await expect(page).toHaveURL(/#\/orte$/);
  });

  test(`a set list on the way to the goal: suggested, taken, changed, played and an encore (${lang})`, async ({
    page,
  }, info) => {
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, info.project.name, lang);
    };
    await quickSetup(page, lang);
    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const run = { profileId: alex.id, activityTypeId: 'jogging', durationMin: 40, distanceKm: 6, source: 'manual' };
    const runs = (days: string[]) => days.map((on) => ({ ...run, id: on, start: `${on}T18:00` }));
    await seed(page, {
      profiles: [
        {
          ...alex,
          hobbies: ['jogging', 'weight-training'],
          aim: { id: 'n', kind: 'number', since: '2026-11-02', collectId: 'c' },
          collectGoals: [
            { id: 'c', kind: 'total', unit: 'km', target: 100, since: '2026-11-02', activityTypeIds: ['jogging'] },
          ],
        },
      ],
      loggedActivities: runs(['2026-11-10', '2026-11-12']),
    });

    // Heute leads to the suggestion; nothing counts before it is taken.
    await tab(page, t.nav.today).click();
    await page.getByRole('link', { name: t.setList.offer.music }).click();
    const list = page.locator('.set-list');
    await expect(list.getByRole('heading', { name: t.setList.title.music })).toBeVisible();
    await check('41m-set-list-offer');
    await list.getByRole('button', { name: t.setList.take }).click();
    await expect(list.locator('.songs > .now')).toHaveCount(1);

    // Another amount and one in their own words.
    await list.getByRole('button', { name: t.setList.edit, exact: true }).click();
    await list.locator('.songs input').first().fill('0');
    await list.getByRole('button', { name: t.common.save, exact: true }).click();
    await expect(list.getByRole('alert')).toHaveText(t.errors.collectTarget);
    await list.locator('.songs input').first().fill('12');
    await list.getByLabel(t.setList.own).fill('Stadtlauf');
    await check('41n-set-list-edit');
    await list.getByRole('button', { name: t.common.save, exact: true }).click();
    await expect(list.locator('.songs > li').first()).toContainText('12');
    await list.getByRole('button', { name: t.setList.tickLabel.replace('{{name}}', 'Stadtlauf') }).click();
    await expect(list.getByRole('button', { name: /Stadtlauf/ })).toHaveCount(0);
    await check('41o-set-list');

    // A run this week finishes the first song; every page says so in the same line.
    const planned = { profileId: alex.id, activityTypeId: 'jogging', durationMin: 40, status: 'accepted' };
    await seed(page, {
      loggedActivities: runs(['2026-11-16']),
      plannedSessions: [{ ...planned, id: 'w', start: '2026-11-18T18:00', why: { de: 'x', en: 'x' } }],
    });
    await tab(page, t.nav.today).click();
    // Today's session says which small goal it counts for.
    await expect(page.locator('.song-for')).toContainText(lang === 'de' ? '3 Wochen mit Joggen' : '3 weeks with');
    await expect(page.locator('.set-line .set-fresh').first()).toContainText('Stadtlauf');
    await check('41p-set-list-today');
    await tab(page, t.nav.week).click();
    await expect(page.locator('.set-line')).toHaveCount(1);
    await shot(page, '41q-set-list-week', info.project.name, lang);
    await tab(page, t.nav.path).click();
    // Two small goals are done, so the stage is in the third room, and the next song opens the fourth.
    await expect(roomOf(page).locator('h4')).toHaveText(t.tour.stops.cellar);
    await expect(roomOf(page).locator('.room-fresh')).toContainText('Stadtlauf');
    await expect(roomOf(page)).toContainText(t.tour.stops.town);
    await roomOf(page).getByText(t.room.way).click();
    await expect(roomOf(page).locator('.room-way li.done')).toHaveCount(2);
    await expect(roomOf(page).locator('.room-way li.now')).toHaveCount(1);
    await expect(roomOf(page).locator('.room-way li').last()).toContainText(t.room.end.music);
    await check('41r-set-list-discover');

    const me = await firstRow<{ aim: object }>(page, 'profiles');
    for (const theme of ['poster', 'mixtape'] as const) {
      await seed(page, { profiles: [{ ...me, look: { theme, colour: theme === 'poster' ? 'yellow' : 'pink' } }] });
      await page.goto('/#/mein-ziel');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(list.locator('.songs > li').first()).toBeVisible();
      await check(`41s-set-list-${theme}`);
      await page.goto('/#/');
      await expect(page.locator('.song-for')).toBeVisible();
      await check(`41t-set-list-today-${theme}`);
    }

    // All played: an encore brings new ones.
    const songs = [{ id: 'x', kind: 'own', text: 'Stadtlauf', doneOn: '2026-11-17' }];
    await seed(page, { profiles: [{ ...me, aim: { ...me.aim, songs } }] });
    await page.goto('/#/mein-ziel');
    await expect(list).toContainText(t.setList.all.music);
    await list.getByRole('button', { name: t.setList.encore.music }).click();
    await expect(list.locator('.songs > .now')).toHaveCount(1);
  });

  test(`a goal in the person's own size: the amount, what it means for a week, and days for a skill (${lang})`, async ({
    page,
  }, info) => {
    const project = info.project.name;
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, project, lang);
    };
    await quickSetup(page, lang);
    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const days = ['2026-09-30', '2026-10-07', '2026-10-14', '2026-10-21', '2026-10-28', '2026-11-04', '2026-11-11'];
    const run = { profileId: alex.id, activityTypeId: 'jogging', durationMin: 40, distanceKm: 6, source: 'manual' };
    await seed(page, { loggedActivities: days.map((on) => ({ ...run, id: on, start: `${on}T18:00` })) });
    await page.goto('/#/mein-ziel');
    const wish = (kind: keyof typeof de.aim.kinds) => page.getByRole('radio', { name: t.aim.kinds[kind].name });
    const save = () => page.getByRole('button', { name: t.common.save, exact: true }).click();
    await page.getByRole('button', { name: t.aim.choose, exact: true }).click();
    await wish('number').check();
    await page.getByLabel(t.aim.which.counts).selectOption('km');
    await page.getByLabel(t.collect.about).selectOption('activity:jogging');

    // The suggestion comes from their own weeks, and one tap takes it.
    const target = page.getByLabel(t.aim.which.target);
    await page.locator('.aim-offer button').click();
    await expect(target).not.toHaveValue('');
    await expect(page.locator('.aim-pace .actions')).toHaveCount(0);
    // More than lately: it says so and offers two ways, and the person's number stays.
    await target.fill('300');
    await expect(page.locator('.aim-pace')).toContainText(t.aim.pace.more);
    await expect(target).toHaveValue('300');
    await check('41j-goal-own-amount');
    await page.locator('.aim-pace .actions button').first().click();
    await expect(page.locator('.aim-pace .actions')).toHaveCount(0);
    await save();
    await expect(page.locator('#aim-now')).toContainText(lang === 'de' ? 'Joggen' : 'Jogging');
    await tab(page, t.nav.today).click();
    await expect(page.locator('.aim-stands')).toContainText('42');
    await check('41k-goal-number-today');

    // A skill gets its days right on the goal's page.
    const me = await firstRow<object>(page, 'profiles');
    await page.goto('/#/mein-ziel');
    await page.getByRole('button', { name: t.aim.other }).click();
    await wish('skill').check();
    await page.getByLabel(t.aim.which.skill).selectOption('push-up');
    await save();
    await tab(page, t.nav.today).click();
    await page.getByRole('link', { name: t.aim.skill.days }).click();
    await check('41l-goal-skill-days');
    await page.getByRole('button', { name: t.aim.skill.put }).click();
    await expect(page.getByRole('status').first()).toHaveText(t.aim.skill.saved);
    expect(await rows(page, 'plannedSnacks')).not.toHaveLength(0);

    // Only the person's own dates bring handball: no "not this time", but where to enter them.
    await seed(page, {
      profiles: [{ ...me, aim: { id: 'h', kind: 'sport', since: '2026-11-18', activityTypeId: 'handball' } }],
    });
    await tab(page, t.nav.today).click();
    await expect(page.getByText(t.aim.ownDates)).toBeVisible();
    await check('41m-goal-own-dates');
  });

  test(`the week: one row per record, what it brings, and one gap with a suggestion (${lang})`, async ({
    page,
  }, info) => {
    const project = info.project.name;
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, project, lang);
    };
    await quickSetup(page, lang);
    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const aim = { id: 'aim', kind: 'fitter', since: '2026-11-16' };
    const hobbies = ['hiking', 'mtb', 'stretching', 'bodyweight-moderate'];
    const why = { de: 'Deine Wahl.', en: 'Your choice.' };
    const plan = { profileId: alex.id, source: 'manual', status: 'accepted', why };
    const hike = { ...plan, id: 'h', activityTypeId: 'hiking', start: '2026-11-21T10:00', durationMin: 90 };
    const stretch = { ...plan, id: 's', activityTypeId: 'stretching', start: '2026-11-19T18:00', durationMin: 20 };
    const log = { id: 'l', profileId: alex.id, activityTypeId: 'mtb', start: '2026-11-17T18:00', source: 'manual' };
    await seed(page, {
      profiles: [{ ...alex, hobbies, goals: [{ kind: 'sessions', target: 4 }], aim }],
      loggedActivities: [{ ...log, durationMin: 60 }],
      plannedSessions: [hike, stretch],
      plannedSnacks: [{ id: 'b', profileId: alex.id, on: '2026-11-20', routineId: 'brisk-walk' }],
    });
    await page.goto('/#/woche');
    const parts = page.getByRole('list', { name: t.aim.week });
    await expect(parts.getByRole('button', { name: t.aim.part.strength })).toContainText(t.aim.bar.missing);
    const lane = (name: string) => page.locator('.pad-name').filter({ hasText: name });
    const forGoal = t.crate.for.goal.replace('{{name}}', t.aim.part.endurance);
    await expect(lane(lang === 'de' ? 'Wandern' : 'Hiking')).toContainText(forGoal);
    await expect(lane(lang === 'de' ? 'Dehnen' : 'Stretching')).toContainText(t.crate.for.guest);

    // The week is heard day by day, and nothing stays lit after it stops (#384).
    await page.getByRole('button', { name: t.week.play }).click();
    const stop = page.getByRole('button', { name: t.stage.stop, exact: true });
    await expect(stop).toBeFocused();
    await expect(page.locator('.week-pads .beat')).toHaveCount(1);
    await check('43f-week-plays');
    await stop.click();
    await expect(page.locator('.week-pads .beat')).toHaveCount(0);

    // The one thing that is missing, with one suggestion; the next tap shows another one.
    const gap = page.locator('.gap-card');
    await expect(gap.getByRole('heading')).toHaveText(t.gap.title.replace('{{name}}', t.aim.part.strength));
    const idea = await gap.locator('.gap-idea').innerText();
    await check('43c-week-gap');
    // The other looks have the same rows, drawn in their own way (#359).
    const me = await firstRow<object>(page, 'profiles');
    for (const theme of ['poster', 'mixtape'] as const) {
      await seed(page, { profiles: [{ ...me, look: { theme, colour: theme === 'poster' ? 'yellow' : 'pink' } }] });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(lane(lang === 'de' ? 'Wandern' : 'Hiking')).toContainText(forGoal);
      await check(`43e-week-rows-${theme}`);
    }
    await seed(page, { profiles: [me] });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'drum');
    await gap.getByRole('button', { name: t.gap.other }).click();
    await expect(gap.locator('.gap-idea')).not.toHaveText(idea);
    const before = (await rows(page, 'plannedSessions')).length;
    await gap.locator('.actions button').first().click();
    await expect(page.getByText(t.plan.accepted_one)).toBeVisible();
    expect(await rows(page, 'plannedSessions')).toHaveLength(before + 1);
    // The week has its four sessions: nothing is missing any more, whatever the goal could still use.
    await expect(gap).toHaveCount(0);
    await check('43d-week-gap-taken');
  });

  test(`records that fit: one in the first look, what is missing, and someone to ask (${lang})`, async ({
    page,
  }, info) => {
    const project = info.project.name;
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, project, lang);
    };
    await quickSetup(page, lang);
    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const next = { ...{ id: 'next', profileId: alex.id, activityTypeId: 'bouldering' }, start: '2026-11-24T18:00' };
    const why = { de: 'Deine Wahl.', en: 'Your choice.' };
    await seed(page, {
      profiles: [{ ...alex, style: 'simple', hobbies: ['bouldering', 'jogging'] }],
      plannedSessions: [{ ...next, durationMin: 60, source: 'manual', status: 'accepted', why }],
    });
    await page.goto('/#/pfad');
    const asked = page.locator('.crate-asked');

    // In sight without scrolling: something that goes with a sport and works with what is at home.
    const pick = page.locator('.guide-picks button').first();
    const surefooted = surefootedFile.name[lang];
    await expect(pick).toContainText(t.guide.tip);
    // The best ones take turns by week (#320); in this one it is the bridge, for the run.
    await expect(pick).toContainText(bridgeFile.name[lang]);
    await expect(pick).toContainText(lang === 'de' ? 'passt zu Joggen' : 'goes with Jogging');
    // The stage marks the place, and what is next starts in sight below it.
    const box = (await page.locator('.guide-eyebrow').boundingBox())!;
    const bar = (await tab(page, t.nav.path).boundingBox())!;
    if (project === 'phone') expect(box.y + box.height).toBeLessThan(bar.y);
    await check('40a-first-look');
    await pick.click();
    await expect(asked.locator('h4')).toBeFocused();
    await expect(pick).toHaveCount(0);
    await asked.getByRole('button', { name: t.crate.putBack }).click();
    await expect(pick).toBeVisible();

    // The one for climbing stays in front and says what is missing.
    const grip = gripFile.name[lang];
    const needs = t.crate.needs.replace('{{gear}}', t.equipment.pullUpBar);
    const first = shelfOf(page, 'goal').locator('.crate-cover').first();
    await expect(first).toContainText(grip);
    await expect(first).toContainText(needs);
    await first.click();
    await expect(asked).toContainText(t.crate.missing.replace('{{gear}}', t.equipment.pullUpBar));
    await check('40b-missing-gear');
    await asked.getByRole('link', { name: t.gear.link }).click();
    await expect(page.locator('main')).toContainText(t.gear.intro);
    await page.goBack();
    await pullRecord(page, surefooted);

    // "Jemanden fragen" goes straight to the session, also in another week.
    await pullRecord(page, t.crate.meet.title);
    await asked.getByRole('link').click();
    await expect(page.getByRole('heading', { name: t.meet.ask })).toBeFocused();
    await expect(page.locator('main')).toContainText('Boulder');
    await check('40c-ask-someone');
    await page.getByRole('button', { name: t.meet.close, exact: true }).click();
    await expect(page.getByRole('heading', { name: t.meet.ask })).toHaveCount(0);
  });

  test(`the next step in Discover: what the goal lacks, one after the other, and by hand only when asked (${lang})`, async ({
    page,
  }, info) => {
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, info.project.name, lang);
    };
    await quickSetup(page, lang);
    const me = await firstRow<{ id: string }>(page, 'profiles');
    const why = { de: 'Deine Wahl.', en: 'Your choice.' };
    await seed(page, {
      profiles: [{ ...me, hobbies: ['mtb'], aim: { id: 'a', kind: 'fitter', since: '2026-11-16' } }],
      plannedSessions: [
        {
          ...{ id: 'ride', profileId: me.id, activityTypeId: 'mtb', start: '2026-11-21T10:00', durationMin: 90 },
          ...{ source: 'manual', status: 'accepted', why },
        },
      ],
    });
    await page.goto('/#/pfad');
    const guide = page.locator('.guide');
    const heading = guide.locator('h3');
    const lacks = t.guide.quiet.title.replace('{{name}}', t.aim.part.strength);

    // First the instrument that is still quiet: up to three to choose from, and its place on the stage is marked.
    await expect(spot(page, 'strength')).toHaveClass(/ next/);
    await expect(heading).toHaveText(lacks);
    await expect(guide.locator('.guide-tip')).toHaveCount(1);
    await check('40d-guide-gap');
    // The other looks draw the stage and the next step in their own way (#359).
    const mine = await firstRow<object>(page, 'profiles');
    for (const theme of ['poster', 'mixtape'] as const) {
      const colour = theme === 'poster' ? 'yellow' : 'pink';
      await seed(page, { profiles: [{ ...mine, look: { theme, colour } }] });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await check(`40d-guide-gap-${theme}`);
    }
    await seed(page, { profiles: [mine] });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'drum');
    // The record opens right there, above the crate, and putting it back leads back.
    await guide.locator('.guide-picks button').first().click();
    const asked = page.locator('.crate-asked');
    await expect(asked.locator('h4')).toBeFocused();
    await expect(crateOf(page).locator('.crate-asked')).toHaveCount(0);
    const y = async (l: Locator) => (await l.boundingBox())!.y;
    expect(await y(asked)).toBeLessThan(await y(crateOf(page)));
    await expect(asked.locator('h4')).toBeInViewport();
    await asked.getByRole('button', { name: t.crate.putBack }).click();
    await expect(heading).toBeFocused();

    // "Not now" goes on with the next one, also after a look at another page.
    await guide.getByRole('button', { name: t.guide.skip }).click();
    await expect(heading).toHaveText(t.guide.skill.title);
    await expect(heading).toBeFocused();
    await tab(page, t.nav.week).click();
    await expect(page.locator('.guide')).toHaveCount(0);
    await tab(page, t.nav.path).click();
    await expect(heading).toHaveText(t.guide.skill.title);
    await expect(spot(page, 'skill')).toHaveClass(/ next/);

    // Plugged in, it is ticked off, and that is all there is to choose.
    await guide.locator('.guide-picks button').first().click();
    await asked.getByRole('button', { name: t.mixer.plugIn }).click();
    await display(page).getByRole('button', { name: t.guide.on, exact: true }).click();
    await expect(spot(page, 'skill')).toHaveClass(/ plays/);
    await expect(heading).toHaveText(t.guide.later.title);
    await check('40e-guide-done');

    // By hand nothing is suggested until asked for.
    const now = await firstRow<object>(page, 'profiles');
    await seed(page, { profiles: [{ ...now, style: 'personal' }] });
    await page.reload();
    const askFor = page.getByRole('button', { name: t.guide.ask });
    await expect(askFor).toBeVisible();
    await expect(guide).toHaveCount(0);
    await check('40f-by-hand');
    await askFor.click();
    await expect(heading).toBeFocused();
  });

  test(`sports in the crate: less, normal or more, and out again (${lang})`, async ({ page }, info) => {
    const project = info.project.name;
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, project, lang);
    };
    await quickSetup(page, lang);
    const lcd = display(page);
    const crate = crateOf(page);
    const c = t.crate.sport;
    const [yoga, tennis] = ['Yoga', 'Tennis'];
    const me = () => firstRow<{ hobbies: string[]; activityMix?: object[] }>(page, 'profiles');
    await page.goto('/#/pfad');
    await check('39a-crate-sports');

    // Every sport by name. One Weekbeat never suggests says so and asks for no amount.
    const pick = async (name: string) => {
      await crate.getByLabel(c.all).selectOption({ label: name });
      await crate.getByRole('button', { name: t.crate.look.replace('{{name}}', name) }).click();
      await expect(crate.locator('.crate-asked h4')).toBeFocused();
    };
    await pick(tennis);
    await expect(crate).toContainText(c.never);
    await expect(crate.getByRole('radio')).toHaveCount(0);
    await crate.getByRole('button', { name: t.crate.putBack }).click();

    // How much of it, then in; nothing is saved before that, and without a day the week stays.
    await pick(yoga);
    const calendar = t.when.calendar.split('{{')[0]!;
    await expect(crate).toContainText(calendar);
    await crate.locator('.when summary').click();
    const idea = crate.locator('.when-days').getByRole('button', { pressed: true });
    await expect(idea).toHaveCount(1);
    await idea.click();
    await expect(crate).toContainText(c.hint);
    await expect(spot(page, 'sport')).toHaveClass(/ maybe/);
    await expect(crate.getByRole('radio', { name: t.mix.normal, exact: true })).toBeChecked();
    await crate.getByRole('radio', { name: t.mix.more, exact: true }).check();
    await check('39b-sport-out');
    expect((await me()).hobbies).not.toContain('yoga');
    const planned = await rows(page, 'plannedSessions');
    await crate.getByRole('button', { name: t.mixer.plugIn }).click();
    await expect(shownPad(page, 'sport:yoga')).toBeFocused();
    await expect(lcd).toContainText(t.stage.joins.replace('{{name}}', t.stage.place.sport));
    await expect(spot(page, 'sport')).toHaveClass(/ plays/);
    expect((await me()).activityMix).toEqual([{ activityTypeId: 'yoga', amount: 'more' }]);
    expect(await rows(page, 'plannedSessions')).toEqual(planned);
    await check('39c-sport-plugged');

    // Changed on the stage, saved at once; out, and undo brings it back as it was.
    await lcd.getByRole('radio', { name: t.mix.less, exact: true }).click();
    await expect(lcd.getByRole('radio', { name: t.mix.less, exact: true })).toBeChecked();
    await onStage(page, 'sport', yoga);
    await lcd.getByRole('button', { name: t.mixer.unplug }).click();
    await expect(lcd).toContainText(c.off.replace('{{name}}', yoga));
    await lcd.getByRole('button', { name: t.mixer.undo }).click();
    await expect(shownPad(page, 'sport:yoga')).toBeFocused();
    expect((await me()).activityMix).toEqual([{ activityTypeId: 'yoga', amount: 'less' }]);
  });

  test(`two things that go together on the stage (${lang})`, async ({ page }, info) => {
    const project = info.project.name;
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, project, lang);
    };
    await quickSetup(page, lang);
    const me = await firstRow<{ id: string }>(page, 'profiles');
    await seed(page, { profiles: [{ ...me, hobbies: ['mtb'] }] });
    const ride = lang === 'de' ? 'Mountainbiken' : 'Mountain biking';
    const lcd = display(page);
    const pairs = page.getByRole('group', { name: t.stage.pairs });
    await page.goto('/#/pfad');
    await expect(pairs).toHaveCount(0);

    // The sport says what goes with it; a tap only pulls that record out.
    await onStage(page, 'sport', ride);
    await lcd.getByRole('group', { name: t.stage.mates }).getByRole('button').first().click();
    const crate = crateOf(page);
    await expect(crate.locator('.crate-asked h4')).toBeFocused();
    expect(await rows(page, 'journeyRuns')).toEqual([]);
    await crate.getByRole('button', { name: t.mixer.plugIn }).click();
    await expect(shownPad(page, 'skill')).toBeFocused();

    // Both are there: its name on the stage says how far they are.
    const pair = pairs.getByRole('button', { name: t.pairs.names['trunk-wheels'] });
    await expect(pair).toBeVisible();
    await expect(lcd.getByRole('group', { name: t.stage.mates })).toHaveCount(0);
    await pair.click();
    await expect(lcd).toContainText(t.pairs.how);
    for (const place of ['sport', 'skill'] as const) await expect(spot(page, place)).toHaveClass(/ lit/);
    await check('39d-together');
  });

  test(`plug in: a skill onto a free place, another instead, and out again (${lang})`, async ({ page }, info) => {
    const project = info.project.name;
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, project, lang);
    };
    await quickSetup(page, lang);
    const m = t.mixer;
    const lcd = display(page);
    const crate = crateOf(page);
    const basics = lang === 'de' ? 'Kraft-Grundlagen' : 'Strength basics';
    const [push, bridge] = lang === 'de' ? ['Liegestütz', 'Brücke'] : ['Push-up', 'Bridge'];
    const rest = async () =>
      (await rows<{ journeyId: string; resting?: boolean }>(page, 'journeyRuns')).filter((r) => r.resting).length;
    await page.goto('/#/pfad');

    // A free place says what it is for and leaves only its records in the crate.
    await spot(page, 'guest').click();
    await expect(display(page)).toContainText(t.stage.why.guest);
    await expect(crate.locator('.shelf')).toHaveCount(1);
    await check('38a-free-place');
    await crate.getByRole('button', { name: t.crate.only.all }).click();
    await expect(page.locator('.stage-title')).toBeFocused();

    // Pulled out: it says what it asks and brings along, and the stage shows where; nothing starts before the tap.
    await pullRecord(page, push!);
    await expect(crate.locator('.crate-asked h4')).toBeFocused();
    await expect(crate).toContainText(t.journey.withRhythm.replace('{{name}}', basics));
    await expect(spot(page, 'skill')).toHaveClass(/ maybe/);
    expect(await rows(page, 'journeyRuns')).toEqual([]);
    await check('38b-record-out');
    await crate.getByRole('button', { name: t.crate.putBack }).click();
    await expect(page.locator('.stage-spot.maybe')).toHaveCount(0);
    await pullRecord(page, push!);
    // The calendar suggests days (#342); who wants others opens the next seven, today (Wednesday) and Friday; Friday goes, Saturday comes.
    await crate.locator('.when summary').click();
    const when = crate.locator('.when-days');
    const day = (n: number) => when.getByRole('button').nth(n);
    await expect(when.getByRole('button')).toHaveCount(7);
    await expect(when.getByRole('button', { pressed: true })).toHaveCount(2);
    await expect(day(0)).toHaveAttribute('aria-pressed', 'true');
    await day(2).click();
    await day(3).click();
    await crate.getByRole('button', { name: m.plugIn }).click();
    await expect(shownPad(page, 'skill')).toBeFocused();
    const days = lang === 'de' ? 'Mittwoch und Samstag' : 'Wednesday and Saturday';
    await expect(lcd).toContainText(t.stage.joins.replace('{{name}}', t.stage.place.skill));
    await expect(lcd).toContainText(t.stage.onDays.replace('{{days}}', days));
    expect((await rows<{ on: string }>(page, 'plannedSnacks')).map((s) => s.on).sort()).toEqual([
      '2026-11-18',
      '2026-11-21',
    ]);
    await expect(lcd).toBeInViewport();
    await expect(crate).toBeHidden();
    await expect(spot(page, 'skill')).toHaveClass(/ plays/);
    await check('38c-plugged');
    // Taken back at once: nothing is left in the week, and it can go in again with the suggestion.
    await lcd.getByRole('button', { name: m.undo }).click();
    await expect(page.locator('.stage-title')).toBeFocused();
    expect(await rows(page, 'plannedSnacks')).toEqual([]);
    await pullRecord(page, push!);
    await crate.getByRole('button', { name: m.plugIn }).click();
    await expect(shownPad(page, 'skill')).toBeFocused();

    // Out and back in: it rests and its days are free, and undo brings back what was there.
    await showSkill(page);
    await lcd.getByRole('button', { name: m.unplug }).click();
    await expect(lcd).toContainText(m.freed);
    expect(await rows(page, 'plannedSnacks')).toEqual([]);
    await expect(lcd.getByRole('button', { name: m.undo })).toBeFocused();
    await expect(spot(page, 'skill')).toContainText(t.stage.quiet);
    expect(await rest()).toBe(1);
    await check('38d-unplugged');
    await lcd.getByRole('button', { name: m.undo }).click();
    await expect(shownPad(page, 'skill')).toBeFocused();
    expect(await rest()).toBe(0);

    // Another one instead: it says what makes room.
    await lcd.getByRole('button', { name: t.stage.toCrate }).click();
    await expect(page.locator('.stage-title')).toBeFocused();
    await pullRecord(page, bridge!);
    await expect(crate).toContainText(m.rests.replace('{{name}}', push!));
    await expect(crate).toContainText(m.restsDays);
    await crate.getByRole('button', { name: m.plugIn }).click();
    await expect(shownPad(page, 'skill')).toBeFocused();
    expect(await rest()).toBe(1);

    // The routine goes off the same way, and comes back with its old start.
    await onStage(page, 'sport', basics);
    await lcd.getByRole('button', { name: m.unplug }).click();
    expect((await rows<{ endedOn?: string }>(page, 'pathEnrollments')).every((e) => e.endedOn)).toBe(true);
    await lcd.getByRole('button', { name: m.undo }).click();
    await expect(shownPad(page, 'rhythm')).toBeFocused();

    // The resting one is offered first, and its page goes on with it too.
    await page.goto('/#/reise/push-up');
    await expect(page.getByText(t.journey.resting)).toBeVisible();
    await page.getByRole('button', { name: t.journey.goOn.replace('{{name}}', push!) }).click();
    await expect(page.getByText(t.journey.resting)).toHaveCount(0);
  });

  test(`something new on Heute: last week as a record, then a thing to try, and the shelf (${lang})`, async ({
    page,
  }, info) => {
    const project = info.project.name;
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, project, lang);
    };
    await runSetup(page, lang, [['wednesday', 'evening']], ['mtb']);
    const news = page.locator('.news-card');
    await expect(page.locator('.day-snack')).toBeVisible();
    await expect(news).toHaveCount(0);
    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const log = (id: string, start: string, activityTypeId: string) => ({
      id,
      profileId: alex.id,
      activityTypeId,
      start,
      durationMin: 60,
      source: 'manual',
    });
    await seed(page, {
      loggedActivities: [log('a', '2026-11-10T18:00', 'mtb'), log('b', '2026-11-12T18:00', 'yoga')],
    });
    // Wednesday: last week is a finished record.
    await expect(news).toContainText(t.news.record.eyebrow);
    await check('41a-news-record');
    await news.getByRole('button', { name: t.news.close }).click();
    await expect(page.getByText(t.news.away)).toBeFocused();
    await expect(news).toHaveCount(0);

    // The next visit has something to try; it opens on "Entdecken", where "When?" is asked.
    await page.reload();
    await expect(news).toContainText(t.news.try.eyebrow);
    const name = (await news.getByRole('heading').textContent())!;
    await check('41b-news-try');
    await news.getByRole('link', { name: t.news.try.open }).click();
    await expect(page.locator('.crate-asked [data-shown]')).toBeFocused();
    await expect(page.locator('.crate-asked')).toContainText(name);
    await check('41c-news-opened');

    // Below the crate: what was tried. And nothing more on Heute this week.
    await page.goto('/#/pfad');
    const shelf = page.locator('.crate-tried');
    await shelf.locator('summary').click();
    await expect(shelf.getByRole('listitem')).toHaveCount(2);
    await check('41d-crate-tried');
    await page.goto('/#/');
    await page.reload();
    await expect(page.locator('.week-card, .day-snack').first()).toBeVisible();
    await expect(news).toHaveCount(0);
  });

  test(`breaks and sports in the week: picked days, one tap for done, and undo (${lang})`, async ({ page }, info) => {
    test.setTimeout(60_000);
    const project = info.project.name;
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, project, lang);
    };
    const [m, w, b] = [t.mixer, t.when, t.breakCard];
    const crate = crateOf(page);
    const lcd = display(page);
    const breaks = lang === 'de' ? 'Bewegte Pause' : 'Active breaks';
    const stretch = lang === 'de' ? 'Im Stehen dehnen' : 'Stretch standing';
    const planned = async () =>
      (await rows<{ on: string; routineId?: string }>(page, 'plannedSnacks'))
        .map((s) => `${s.routineId} ${s.on}`)
        .sort();
    await quickSetup(page, lang);
    const sessions = await rows(page, 'plannedSessions');

    // Which break, when: the routine's first step asks for three days, so three are suggested.
    await page.goto('/#/pfad');
    await pullRecord(page, breaks);
    await crate.locator('.when summary').click();
    const days = crate.locator('.when-days');
    await expect(days.getByRole('button', { pressed: true })).toHaveCount(3);
    await crate.getByRole('radio', { name: stretch }).check();
    await days.getByRole('button').nth(4).click();
    await crate.getByLabel(w.part).selectOption('noon');
    await check('42a-breaks-when');
    await crate.getByRole('button', { name: m.plugIn }).click();
    await expect(lcd).toContainText(t.stage.onDays.split('{{')[0]!);
    expect(await planned()).toEqual(['stretch-standing 2026-11-18', 'stretch-standing 2026-11-20']);
    // More days later on, or one less.
    await lcd.getByRole('button', { name: w.more }).click();
    await lcd.locator('.when-days').getByRole('button').nth(1).click();
    await lcd.getByRole('button', { name: t.snack.confirm }).click();
    await expect(lcd.locator('.break-days li')).toHaveCount(4);
    await check('42b-breaks-stage');
    await lcd.locator('.break-days').getByRole('button').last().click();
    await expect(lcd.locator('.break-days li')).toHaveCount(3);

    // In the week and on "Heute", done with one tap; it stays a break, not a session.
    await tab(page, t.nav.week).click();
    const inWeek = page.locator('.day .snack-days');
    await expect(inWeek).toContainText(b.short.replace('{{name}}', stretch));
    await check('42c-breaks-week');
    await inWeek.getByRole('button').first().click();
    await expect(inWeek).toContainText(t.today.dayState.done);
    await tab(page, t.nav.today).click();
    const card = page.locator('.break-card');
    await expect(card.getByRole('status')).toHaveText(b.done);
    await card.getByLabel(b.minutes).selectOption('5');
    await expect
      .poll(async () => (await rows<{ durationMin: number }>(page, 'loggedActivities')).map((l) => l.durationMin))
      .toEqual([5]);
    await check('42d-break-done');
    await card.getByRole('button', { name: t.practice.undo }).click();
    await expect(card.getByRole('button', { name: b.set.split(' ·')[0]! })).toBeVisible();
    await check('42e-break-today');
    expect(await rows(page, 'plannedSessions')).toEqual(sessions);

    // A sport comes with a free day (#332); it can be another one, and a picked one says when.
    await tab(page, t.nav.path).click();
    await crate.getByLabel(t.crate.sport.all).selectOption('yoga');
    await crate.getByRole('button', { name: t.crate.look.replace('{{name}}', 'Yoga') }).click();
    const when = crate.getByRole('group', { name: w.title });
    await when.locator('summary').click();
    await expect(when.getByRole('button', { pressed: true })).toHaveCount(1);
    await when.getByRole('button', { pressed: true }).click();
    await when.getByRole('button').nth(3).click();
    await expect(when.getByRole('status')).toContainText(lang === 'de' ? 'Samstag um' : 'Saturday at');
    await check('42f-sport-when');
    await crate.getByRole('button', { name: m.plugIn }).click();
    await expect(lcd).toContainText(t.stage.onDays.replace('{{days}}', lang === 'de' ? 'Samstag' : 'Saturday'));
    expect(await rows(page, 'plannedSessions')).toHaveLength(sessions.length + 1);
    await lcd.getByRole('button', { name: m.undo }).click();
    await expect(page.locator('.stage-title')).toBeFocused();
    expect(await rows(page, 'plannedSessions')).toEqual(sessions);
  });

  test(`a full week: a short exercise moves, and asking brings ideas for free days (${lang})`, async ({
    page,
  }, info) => {
    const project = info.project.name;
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, project, lang);
    };
    await quickSetup(page, lang);
    const me = await firstRow<{ id: string }>(page, 'profiles');
    const session = (id: string, activityTypeId: string, start: string, status: string) => ({
      ...{ id, profileId: me.id, activityTypeId, start, durationMin: 45, status },
      why: { de: 'Eigene Einheit', en: 'Your own session' },
    });
    await seed(page, {
      profiles: [
        {
          ...me,
          goals: [{ kind: 'sessions', target: 3 }],
          hobbies: ['bouldering', 'bodyweight-vigorous', 'stretching'],
        },
      ],
      plannedSessions: [
        session('a', 'brisk-walking', '2026-11-16T18:00', 'accepted'),
        session('b', 'bouldering', '2026-11-18T07:00', 'done'),
        session('c', 'bodyweight-vigorous', '2026-11-18T08:30', 'done'),
        session('d', 'bodyweight-vigorous', '2026-11-19T18:00', 'accepted'),
      ],
      plannedSnacks: [{ id: 'k', profileId: me.id, exerciseId: 'plank', on: '2026-11-18' }],
    });
    await page.goto('/#/woche');
    const day = page.locator('.day');

    // The short exercise goes to tomorrow, and nothing is lost.
    await day.getByRole('button', { name: t.snack.move }).click();
    await expect(day.getByRole('group', { name: t.snack.moveTo })).toBeVisible();
    await check('43a-move-snack');
    await day.getByRole('button', { name: t.snack.tomorrow, exact: true }).click();
    await expect(day.locator('.snack-days')).toHaveCount(0);
    expect(await rows(page, 'plannedSnacks')).toMatchObject([{ exerciseId: 'plank', on: '2026-11-19' }]);

    // The goal is planned, so ideas come only when asked, first what is on the list and not in the week.
    const stretching = lang === 'de' ? 'Dehnen und Mobilität' : 'Stretching and mobility';
    await expect(page.locator('.plan-answer')).toHaveCount(0);
    await page.getByRole('button', { name: t.plan.more, exact: true }).click();
    await expect(page.locator('.plan-answer')).toContainText(t.plan.ideasOpen);
    await expect(page.locator('.plan-answer')).toContainText(stretching);
    expect(await rows(page, 'plannedSessions')).toHaveLength(4);
    await check('43b-ideas');
    await page.getByRole('button', { name: new RegExp(lang === 'de' ? '^Freitag' : '^Friday') }).click();
    await day.getByRole('button', { name: t.plan.accept, exact: false }).first().click();
    await expect(weekStatus(page)).toContainText(t.plan.accepted_one);
    expect(await rows(page, 'plannedSessions')).toHaveLength(5);
  });

  test(`skill that moves on: a set, how many, and more on another day opens the next step (${lang})`, async ({
    page,
  }, info) => {
    const project = info.project.name;
    await quickSetup(page, lang);
    const { id } = await firstRow<{ id: string }>(page, 'profiles');
    await seed(page, {
      journeyRuns: [{ id: 'run', profileId: id, journeyId: 'push-up', startedOn: '2026-11-09' }],
      practiceSets: [
        { id: 's', profileId: id, exerciseId: 'incline-push-up', at: '2026-11-16T18:00', reps: 8, source: 'tap' },
      ],
    });
    const name = (exerciseId: string) => library.find((e) => e.id === exerciseId)!.name[lang];
    await page.goto('/#/');
    const snack = page.locator('.day-snack');
    // What is missing for the next step stands there before anything is done.
    await expect(snack).toContainText(t.journey.beat.split('{{')[0]!);
    await snack.getByRole('button', { name: new RegExp(`${t.snack.set}.*: ${name('incline-push-up')}`) }).click();
    // The set is in; the number of last time stands there, one more is a tap.
    const howMany = snack.getByLabel(t.setDone.reps);
    await expect(howMany).toHaveValue('8');
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await snack.scrollIntoViewIfNeeded();
    await shot(page, '39a-how-many', project, lang);
    await howMany.fill('0');
    await snack.getByRole('button', { name: t.common.save }).click();
    await expect(snack.getByRole('alert')).toHaveText(t.errors.reps);
    await howMany.fill('8');
    await snack.getByRole('button', { name: t.setDone.more, exact: true }).click();
    await snack.getByRole('button', { name: t.common.save }).click();
    await expect(snack).toContainText(t.setDone.can.replace('{{name}}', name('incline-push-up')));
    await expect(snack).toContainText(t.setDone.opened.replace('{{name}}', name('knee-push-up')));
    await expect(howMany).toHaveCount(0);
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await shot(page, '39b-step-opened', project, lang);
    // "Entdecken" stands at the new step and says what the person can do already.
    await page.goto('/#/pfad');
    await showSkill(page);
    await expect(page.locator('.journey-now')).toContainText(
      t.journey.now.can.replace('{{names}}', name('incline-push-up')),
    );
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await shot(page, '39c-now-can', project, lang);
    // Taken back, the step is open again.
    await page.goto('/#/');
    await snack.getByRole('button', { name: t.practice.undo }).click();
    await expect(snack).toContainText(name('incline-push-up'));
  });

  test(`journey fork: skill and rhythm open it, take a direction, change it (${lang})`, async ({ page }, info) => {
    const project = info.project.name;
    await quickSetup(page, lang);
    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const run = { id: 'run', profileId: alex.id, journeyId: 'push-up', startedOn: '2026-10-26' };
    await seed(page, { journeyRuns: [run] });
    const f = t.journey.fork;
    const card = page.getByRole('region', { name: t.journey.title });

    const push = journeyFile.fork.branches;

    // A riddle with two keys: nothing says yet where the directions lead.
    await page.goto('/#/reise');
    const riddle = card.getByRole('region', { name: f.hidden });
    await expect(riddle.locator('.fork-key.met')).toHaveCount(0);
    for (const b of push) await expect(card).not.toContainText(b.name[lang]);
    const basics = lang === 'de' ? 'Kraft-Grundlagen' : 'Strength basics';
    const takeRhythm = t.path.rhythm.take.replace('{{name}}', basics);
    await expect(riddle.getByRole('button', { name: takeRhythm })).toBeVisible();

    // The skill alone is not enough: the Pfad says what is missing.
    const knownStepIds = ['incline-push-up', 'knee-push-up', 'push-up'];
    await seed(page, { journeyRuns: [{ ...run, knownStepIds }] });
    await expect(riddle.locator('.fork-key.met')).toHaveCount(1);
    await riddle.scrollIntoViewIfNeeded();
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13d-fork-hidden', project, lang);
    await tab(page, t.nav.path).click();
    await showSkill(page);
    await expect(page.getByRole('button', { name: takeRhythm })).toBeVisible();
    await expect(page.getByRole('region', { name: f.hidden })).toContainText(f.waiting.split('„')[0]!.split('“')[0]!);
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await shot(page, '13e-path-fork-waiting', project, lang);

    // Two weeks with two strength days on the path: now both are there.
    const log = (day: string) => ({
      id: `log-${day}`,
      profileId: alex.id,
      activityTypeId: 'bodyweight-moderate',
      start: `${day}T18:00`,
      durationMin: 30,
      source: 'manual',
    });
    await seed(page, {
      pathEnrollments: [{ id: 'walk', profileId: alex.id, pathId: 'strength-basics', startedOn: '2026-11-02' }],
      loggedActivities: ['2026-11-02', '2026-11-04', '2026-11-09', '2026-11-11'].map(log),
    });
    await showSkill(page);
    const found = page.getByRole('region', { name: f.discovered });
    await expect(found).toContainText(f.choose);
    await found.getByRole('link', { name: f.see }).click();
    await expect(found.locator('.fork-branches li')).toHaveCount(2);
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13f-fork-open', project, lang);

    const name = (id: string) => push.find((b) => b.id === id)!.name[lang];
    const take = (id: string) => card.getByRole('button', { name: f.takeLabel.replace('{{name}}', name(id)) });
    await take('handstand').click();
    await expect(card.getByText(f.taken.replace('{{name}}', name('handstand')))).toBeVisible();
    const now = card.locator('.journey-map .now');
    const exercise = (id: string) => library.find((e) => e.id === id)!.name[lang];
    await expect(now).toContainText(exercise('pike-hold'));
    await expect(now.getByRole('button')).toBeFocused();
    await expect(card.locator('.journey-map > li')).toHaveCount(6);

    // The other direction stays open.
    await card.getByText(f.see, { exact: true }).click();
    await expectAccessible(page);
    await shot(page, '13g-fork-taken', project, lang);
    await take('power').click();
    await expect(now).toContainText(exercise('close-grip-push-up'));
  });

  test(`hidden milestones: collected repetitions bring up a sound, an exercise and a direction (${lang})`, async ({
    page,
  }, info) => {
    const project = info.project.name;
    await quickSetup(page, lang);
    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const f = t.journey.finds;
    const set = (i: number, reps: number) => {
      const day = new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10);
      return {
        id: `s${i}`,
        profileId: alex.id,
        exerciseId: 'incline-push-up',
        at: `${day}T10:00`,
        source: 'tap',
        reps,
      };
    };
    const wide = library.find((e) => e.id === 'wide-push-up')!.name[lang];
    await seed(page, {
      journeyRuns: [{ id: 'run', profileId: alex.id, journeyId: 'push-up', startedOn: '2026-10-01' }],
      practiceSets: [set(0, 60), set(1, 36)],
    });
    await page.goto('/#/reise');
    const finds = page.getByRole('region', { name: f.title });
    await expect(finds).toContainText(`${f.next}${f.sound}`);
    await expect(finds).toContainText(f.hidden);
    await expect(finds).toContainText(t.game.ofTarget.replace('{{done}}', '96').replace('{{target}}', '100'));
    await expect(finds).not.toContainText(wide);

    // The field offers the own last number; a set with it finds the sound.
    const card = page.locator('.card.journey');
    await expect(card.getByLabel(t.journey.setReps)).toHaveValue('36');
    await card.getByLabel(t.journey.setReps).fill('8');
    await card.getByRole('button', { name: t.journey.addSet, exact: true }).click();
    await expect(card.getByRole('status')).toContainText(f.new);
    await expect(finds.locator('li')).toContainText(f.sound);
    await expect(finds).toContainText(`${f.next}${f.exercise.replace('{{name}}', wide)}`);
    await finds.scrollIntoViewIfNeeded();
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13l-finds', project, lang);
    await finds.getByRole('link', { name: f.hear }).click();
    await expect(page.locator('.song .hero')).toContainText(t.song.special);

    // The Pfad's one-tap set repeats the last number and says so.
    await tab(page, t.nav.path).click();
    await showSkill(page);
    const here = display(page);
    await expect(here).toContainText(f.new);
    await here
      .getByRole('button', { name: `${t.journey.addSet} · ${t.journey.short.reps.replace('{{value}}', '8')}` })
      .click();
    await expect(here).toContainText(t.journey.setsToday_other.replace('{{count}}', '2'));
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await shot(page, '13m-path-find', project, lang);

    // A long way on, all three are there and the way leads to another journey.
    await seed(page, { practiceSets: Array.from({ length: 20 }, (_, i) => set(i, 60)) });
    await page.goto('/#/reise');
    await expect(finds.locator('li')).toHaveCount(3);
    await expect(finds).toContainText(wide);
    await expect(finds.getByRole('progressbar')).toHaveCount(0);
    await expectAccessible(page);
    await shot(page, '13n-finds-all', project, lang);
    await finds.getByRole('button', { name: f.look }).click();
    await expect(card.locator('h4').first()).toBeFocused();
    await expect(card.locator('h4').first()).toHaveText(journeyDip.name[lang]);
  });

  test(`two things together: a skill and an activity open a badge and a bell (${lang})`, async ({ page }, info) => {
    const project = info.project.name;
    await quickSetup(page, lang);
    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const p = t.pairs;
    const ride = (day: string) => ({
      id: day,
      profileId: alex.id,
      activityTypeId: 'mtb',
      start: `${day}T07:00`,
      durationMin: 60,
      source: 'manual',
    });
    const run = { id: 'run', profileId: alex.id, journeyId: 'trunk', startedOn: '2026-10-01' };
    await seed(page, {
      profiles: [{ ...alex, hobbies: ['mtb'] }],
      journeyRuns: [{ ...run, knownStepIds: ['reverse-crunch', 'superman'] }],
      loggedActivities: ['2026-10-20', '2026-10-27', '2026-11-10'].map(ride),
    });
    await page.goto('/#/reise');
    const pairs = page.getByRole('region', { name: p.title });
    await expect(pairs).toContainText(p.names['trunk-wheels']);
    await expect(pairs.locator('.fork-key.met')).toHaveCount(1);
    await pairs.scrollIntoViewIfNeeded();
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13r-pair', project, lang);

    // The fourth week with a ride: open for good, and the mixer says so.
    await seed(page, { loggedActivities: [ride('2026-11-17')] });
    await expect(pairs).toContainText(p.bell.replace('{{what}}', p.with['trunk-wheels']));
    await tab(page, t.nav.path).click();
    await showSkill(page);
    await display(page).getByRole('button', { name: p.names['trunk-wheels'] }).click();
    await expect(display(page)).toContainText(p.new);
    await expectAccessible(page);
    await shot(page, '13s-pair-open', project, lang);
    await display(page).getByRole('link').click();
    await page.locator('.disc-day').nth(1).click();
    await expect(page.getByText(t.track.bell)).toBeVisible();
    await expectAccessible(page);
    await tab(page, t.nav.me).click();
    await expect(page.locator('.card.game .badges')).toContainText(p.names['trunk-wheels']);
  });

  test(`big challenge: shows only when ready, done brings a badge and a fanfare (${lang})`, async ({ page }, info) => {
    const project = info.project.name;
    await quickSetup(page, lang);
    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const c = t.journey.challenge;
    const set = (day: string, reps: number) => ({
      id: `s${day}`,
      profileId: alex.id,
      exerciseId: 'push-up',
      at: `${day}T07:00`,
      source: 'tap',
      reps,
    });
    const knownStepIds = ['incline-push-up', 'knee-push-up', 'push-up'];
    const run = { id: 'run', profileId: alex.id, journeyId: 'push-up', startedOn: '2026-11-01', branchId: 'power' };
    await seed(page, {
      journeyRuns: [{ ...run, knownStepIds }],
      practiceSets: [set('2026-11-09', 40), set('2026-11-11', 40)],
    });
    // Two days that came close are not enough, and nothing hints at a challenge.
    await page.goto('/#/reise');
    const card = page.locator('.card.journey');
    await expect(card.getByRole('region', { name: t.journey.finds.title })).toBeVisible();
    await expect(page.getByText(c.title)).toHaveCount(0);

    await seed(page, { practiceSets: [set('2026-11-13', 40), set('2026-11-18', 38)] });
    const challenge = card.getByRole('region', { name: c.title });
    const fifty = c.reps_other.replace('{{count}}', '50');
    await expect(challenge).toContainText(fifty);
    await expect(challenge).toContainText(c.today.replace('{{done}}', '38').replace('{{target}}', '50'));
    await challenge.getByText(c.why).click();
    await challenge.scrollIntoViewIfNeeded();
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13o-challenge', project, lang);
    await tab(page, t.nav.path).click();
    await showSkill(page);
    await expect(page.locator('.journey-now')).toContainText(fifty);
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await shot(page, '13p-path-challenge', project, lang);

    // The set that reaches it.
    await page.goto('/#/reise');
    await card.locator('.journey-node').nth(2).click();
    await card.getByLabel(t.journey.setReps).fill('12');
    await card.getByRole('button', { name: t.journey.addSet, exact: true }).click();
    await expect(card.getByRole('status')).toContainText(c.new);
    await expect(challenge).toContainText(c.sound);
    await expect(challenge.getByRole('progressbar')).toHaveCount(0);
    await expectAccessible(page);
    await shot(page, '13q-challenge-done', project, lang);
    await tab(page, t.nav.me).click();
    await expect(page.locator('.card.game .badges')).toContainText(fifty);
  });

  test(`journey song: grows with the journey, plays in the chosen genre (${lang})`, async ({ page }, info) => {
    const project = info.project.name;
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await quickSetup(page, lang);
    await page.goto('/#/song');
    await expect(page.getByText(t.song.none)).toBeVisible();

    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const set = (day: string, exerciseId: string, over = {}) => ({
      id: `${day}${exerciseId}`,
      profileId: alex.id,
      exerciseId,
      at: `${day}T10:00`,
      source: 'tap',
      ...over,
    });
    await seed(page, {
      journeyRuns: [
        { id: 'run', profileId: alex.id, journeyId: 'push-up', startedOn: '2026-10-05' },
        { id: 'plank', profileId: alex.id, journeyId: 'plank', startedOn: '2026-10-01', knownStepIds: ['cat-plank'] },
      ],
      practiceSets: [
        set('2026-10-05', 'incline-push-up', { test: true, reps: 8 }),
        set('2026-10-07', 'incline-push-up'),
        set('2026-10-09', 'incline-push-up', { test: true, reps: 10 }),
        // A break of more than two weeks becomes a quiet part.
        set('2026-10-28', 'knee-push-up', { test: true, reps: 6 }),
        set('2026-10-30', 'knee-push-up', { test: true, reps: 7 }),
        set('2026-11-02', 'push-up'),
      ],
    });
    const parts = page.locator('.song-parts li');
    await expect(parts).toHaveCount(3);
    await expect(parts.nth(1)).toContainText(t.song.quiet);
    await expect(parts.nth(2)).toContainText(t.song.growing);
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13h-song', project, lang);

    // The genre is kept and changes the length; the song plays only after a tap and stops again.
    const before = await parts.first().innerText();
    // Saved first, then shown: click and wait instead of check().
    await page.getByRole('radio', { name: t.song.genres.house.name }).click();
    await expect(page.getByRole('radio', { name: t.song.genres.house.name })).toBeChecked();
    await expect(parts.first()).not.toHaveText(before, { useInnerText: true });
    await page.reload();
    await expect(page.getByRole('radio', { name: t.song.genres.house.name })).toBeChecked();
    await parts.nth(1).getByRole('button').click();
    await expect(parts.nth(1).getByRole('button')).toHaveAttribute('aria-current', 'true');
    await expectAccessible(page);
    await page.getByRole('button', { name: t.track.stop }).click();
    await expect(page.getByRole('button', { name: t.song.play })).toBeVisible();
    await expect(page.locator('.song-parts [aria-current]')).toHaveCount(0);

    await page.getByRole('button', { name: plankFile.name[lang] }).click();
    await expect(parts).toHaveCount(1);
    await tab(page, t.nav.path).click();
    await page.getByRole('link', { name: t.song.title }).click();
    await expect(page.getByRole('radio', { name: t.song.genres.house.name })).toBeChecked();
    expect(errors).toEqual([]);
  });

  test(`journey mix: the story with and without sound, own pictures (${lang})`, async ({ page }, info) => {
    const project = info.project.name;
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await quickSetup(page, lang);
    const alex = await firstRow<{ id: string }>(page, 'profiles');
    const f = t.finale;
    const days = ['10-05', '10-07', '10-09', '10-28', '10-30', '11-02'];
    const steps = toesFile.steps.concat(toesFile.fork.branches[0]!.steps);
    const run = { id: 'run', profileId: alex.id, journeyId: 'forward-fold', startedOn: '2026-10-05', branchId: 'toes' };
    await seed(page, {
      journeyRuns: [{ ...run, knownStepIds: steps.slice(2, 3).map((s) => s.id) }],
      practiceSets: days.map((d, i) => ({
        id: d,
        profileId: alex.id,
        exerciseId: steps[Math.floor(i / 3)]!.exerciseId,
        at: `2026-${d}T10:00`,
        source: 'tap',
      })),
    });
    await page.goto('/#/mix/run');
    await expect(page.getByText(f.notYet)).toBeVisible();

    await seed(page, { journeyRuns: [{ ...run, knownStepIds: steps.slice(2).map((s) => s.id) }] });
    await tab(page, t.nav.path).click();
    await showSkill(page);
    await page.getByRole('link', { name: f.open }).click();
    const chapter = page.locator('.mix-chapter');
    await expect(chapter).toContainText(f.start);
    const previous = page.getByRole('button', { name: f.previous, exact: true });
    const next = page.getByRole('button', { name: f.next, exact: true });
    await expect(previous).toBeDisabled();
    await next.click();
    const name = library.find((e) => e.id === steps[0]!.exerciseId)!.name[lang];
    await expect(chapter).toContainText(name);

    // An own picture: a wrong file says so, a real one is made smaller and shown on the stage.
    const input = page.locator('.mix-story input[type="file"]').first();
    await input.setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('no picture') });
    await expect(page.getByText(t.errors.picture)).toBeVisible();
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 2000;
      c.height = 1000;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#0c5f58';
      ctx.fillRect(0, 0, 2000, 1000);
      ctx.fillStyle = '#ffb26b';
      ctx.fillRect(700, 200, 600, 600);
      return c.toDataURL('image/png').split(',')[1]!;
    });
    await input.setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    const alt = f.pictureAlt.replace('{{name}}', name);
    const stage = page.locator('.mix-stage').getByRole('img', { name: alt });
    await expect(stage).toBeVisible();
    expect(await stage.evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth))).toBe(1280);
    await expect(page.getByText(t.errors.picture)).toHaveCount(0);
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13i-mix', project, lang);

    // The music turns the pages; stopping stays on the page.
    await previous.click();
    await page.getByRole('button', { name: f.play }).click();
    await next.click();
    await expect(chapter).toContainText(name);
    await page.getByRole('button', { name: t.track.stop }).click();
    await expect(chapter).toContainText(name);
    await page.getByRole('button', { name: f.pictureRemoveLabel.replace('{{name}}', name) }).click();
    await expect(page.getByRole('img', { name: alt })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test(`learning to swim: days in the water, no sets at home (${lang})`, async ({ page }, info) => {
    const project = info.project.name;
    await quickSetup(page, lang);
    await page.goto('/#/reise');
    const swim = lang === 'de' ? 'Kraulen lernen' : 'Learn front crawl';
    const glide = lang === 'de' ? 'Gleiten' : 'Gliding';
    const p = t.journey.pool;
    const card = page.getByRole('region', { name: t.journey.title });
    await card.getByText(t.journey.all.replace('{{count}}', '31')).click();
    await card.getByRole('button', { name: swim, exact: true }).click();
    await expect(card).toContainText(p.safe);
    await card.getByText(p.sources).click();
    await expect(card.getByRole('link', { name: 'DLRG' })).toBeVisible();
    await card.getByRole('button', { name: t.journey.start.replace('{{name}}', swim), exact: true }).click();
    await expect(card).toContainText(p.practise_other.replace('{{done}}', '0').replace('{{count}}', '2'));
    // Neither sets nor quick practice days: it happens in the pool.
    await expect(card.getByRole('button', { name: t.snack.plan, exact: true })).toHaveCount(0);
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '35a-swimming', project, lang);

    await card.getByRole('button', { name: p.add, exact: true }).click();
    await expect(card).toContainText(p.today);
    await expect(card.getByRole('button', { name: p.add, exact: true })).toHaveCount(0);
    expect(await firstRow(page, 'practiceSets')).toMatchObject({ exerciseId: 'crawl-glide' });

    // A swim is a normal session, with swimming already chosen.
    await card.getByRole('button', { name: p.plan }).click();
    await expect(card.getByLabel(t.editor.what, { exact: true })).toHaveValue('activity:swimming-laps');
    await card.getByLabel(t.logEditor.start, { exact: true }).fill('18:00');
    await card.getByLabel(t.logEditor.end, { exact: true }).fill('18:40');
    await expectAccessible(page);
    await shot(page, '35b-swimming-plan', project, lang);
    await card.getByRole('button', { name: t.common.save, exact: true }).click();
    await expect(card).toContainText(t.editor.added);
    expect(await firstRow(page, 'plannedSessions')).toMatchObject({ activityTypeId: 'swimming-laps', durationMin: 40 });

    await tab(page, t.nav.week).click();
    await expect(page.getByRole('region', { name: glide, exact: true })).toContainText(
      t.week.journeyDays_one.replace('{{count}}', '1'),
    );
    await tab(page, t.nav.path).click();
    await showSkill(page);
    await expect(display(page)).toContainText(p.today);
    await shot(page, '35c-swimming-discover', project, lang);

    // Where the texts come from.
    await page.goto('/#/uebungen/crawl-glide');
    await expect(page.getByText(t.exercises.byWeekbeat)).toBeVisible();
    await expectAccessible(page);
  });

  test(`journey in the week: suggested days and workout, nothing saved before accepting (${lang})`, async ({
    page,
  }, info) => {
    const project = info.project.name;
    await quickSetup(page, lang);
    await page.goto('/#/reise');
    const squat = library.find((e) => e.id === squatFile.steps[0]!.exerciseId)!;
    const name = squatFile.name[lang];
    const card = page.getByRole('region', { name: t.journey.title });
    await card.getByText(t.journey.all.replace('{{count}}', '31')).click();
    await card.getByRole('button', { name, exact: true }).click();
    // The matching weekly rhythm comes with the journey; the Pfad shows both as one.
    const balance = lang === 'de' ? 'Kraft-Grundlagen' : 'Strength basics';
    await expect(card).toContainText(t.journey.withRhythm.replace('{{name}}', balance));
    await card.getByRole('button', { name: t.journey.start.replace('{{name}}', name), exact: true }).click();
    await expect(card.getByRole('button', { name: t.snack.plan, exact: true })).toBeVisible();
    expect(await firstRow(page, 'pathEnrollments')).toMatchObject({ pathId: 'strength-basics' });
    await tab(page, t.nav.path).click();
    await showSkill(page);
    await expect(page.getByRole('region', { name: squat.name[lang], exact: true })).toContainText(balance);
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13k-path-journey-rhythm', project, lang);

    // Heute offers one set of the step in the open; it counts for the journey and can be taken back.
    await tab(page, t.nav.today).click();
    const micro = page.locator('.day-snack');
    await expect(micro).toContainText(squat.name[lang]);
    await micro.getByRole('button', { name: `${t.snack.set}: ${squat.name[lang]}` }).click();
    await expect(micro).toContainText(t.daySnack.doneTitle);
    expect(await firstRow(page, 'practiceSets')).toMatchObject({ exerciseId: squat.id });
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await micro.scrollIntoViewIfNeeded();
    await shot(page, '13j-today-own-step', project, lang);
    await micro.getByRole('button', { name: t.practice.undo }).click();
    await expect(micro).not.toContainText(t.daySnack.doneTitle);

    await tab(page, t.nav.week).click();
    const line = page.getByRole('region', { name: squat.name[lang], exact: true });
    await expect(line).toContainText(t.week.journeyNone);
    await expect(line).toContainText(t.week.journeyHint.replace('{{button}}', t.plan.make));
    await page.getByRole('button', { name: t.plan.make }).click();
    const proposed = page
      .locator('.session.proposed')
      .filter({ hasText: t.snack.inWeek.replace('{{name}}', squat.name[lang]) });
    await expect(proposed).toContainText(t.snack.suggested.replace('{{journey}}', name));
    await expect(line).toContainText(t.week.journeySuggested_other.replace('{{count}}', '2'));
    expect(await firstRow(page, 'plannedSnacks')).toBeUndefined();
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13e-week-journey', project, lang);
    await page.getByRole('button', { name: t.plan.acceptAll }).click();
    await expect(page.locator('.day .snack-days')).toContainText(squat.name[lang]);
    await expect(line).toContainText(t.week.journeyDays_other.replace('{{count}}', '2'));
    await expect(page.locator('.session.proposed')).toHaveCount(0);
  });

  test(`journey snacks: plan, see on Heute and in the week, done, workout (${lang})`, async ({ page }, info) => {
    const project = info.project.name;
    await quickSetup(page, lang);
    await page.goto('/#/reise');
    const card = page.getByRole('region', { name: t.journey.title });
    const button = (name: string) => card.getByRole('button', { name, exact: true });
    const plank = lang === 'de' ? 'Plank-Reise' : 'Plank journey';
    const catPlank = library.find((e) => e.id === 'cat-plank')!.name[lang];
    await card.getByText(t.journey.all.replace('{{count}}', '31')).click();
    await button(plank).click();
    await button(t.journey.start.replace('{{name}}', plank)).click();

    // Today (Wednesday) and Friday are ticked; nothing is planned before the person confirms.
    await button(t.snack.plan).click();
    const boxes = card.getByRole('checkbox');
    await expect(boxes).toHaveCount(5);
    await expect(boxes.nth(0)).toBeChecked();
    await expect(boxes.nth(2)).toBeChecked();
    expect(await firstRow(page, 'plannedSnacks')).toBeUndefined();
    await boxes.nth(0).uncheck();
    await boxes.nth(2).uncheck();
    await button(t.snack.confirm).click();
    await expect(card.getByText(t.snack.pickDay)).toBeVisible();
    await boxes.nth(0).check();
    await boxes.nth(2).check();
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await shot(page, '13a-journey-snacks', project, lang);
    await button(t.snack.confirm).click();
    await expect(card.getByText(t.snack.planned_other.replace('{{count}}', '2'))).toBeVisible();
    await expect(card.locator('.snack-days li')).toHaveCount(2);

    // One full workout, chosen for the step; the person picks day and time.
    await button(t.snack.workout).click();
    await expect(card.getByLabel(t.editor.what, { exact: true })).toHaveValue('workout:core-round');
    await card.getByLabel(t.logEditor.start, { exact: true }).fill('18:00');
    await card.getByLabel(t.logEditor.end, { exact: true }).fill('18:25');
    await button(t.common.save).click();
    await expect(card.getByText(t.editor.added)).toBeVisible();
    await expectAccessible(page);

    // The week knows the journey (#177) and shows the snack on its day.
    await tab(page, t.nav.week).click();
    await expect(page.getByRole('region', { name: catPlank })).toContainText(
      t.week.journeyDays_other.replace('{{count}}', '2'),
    );
    await expect(page.locator('.day .snack-days')).toContainText(catPlank);
    await expectAccessible(page);
    await shot(page, '13b-week-snack', project, lang);

    // The track shows today's open snack as planned; it has no session to mark done (#173).
    await page.goto('/#/track');
    await expect(page.locator('.track-notes li')).toContainText(t.track.planned);
    await page.goto('/#/');

    // Heute says what it is, why and how; one tap and it is done.
    await tab(page, t.nav.today).click();
    const snack = page.getByRole('region', { name: catPlank });
    await expect(snack).toContainText(plank);
    // It stands where the idea of the day stands on other days.
    await expect(page.locator('.day-snack')).toHaveCount(0);
    await snack.scrollIntoViewIfNeeded();
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    await expectTextFitsAt200(page);
    await shot(page, '13c-today-snack', project, lang);
    await snack.getByRole('button', { name: `${t.snack.set}: ${catPlank}` }).click();
    await expect(snack).toContainText(t.snack.done);
    await openMore(page, lang);
    await expect(page.getByRole('region', { name: t.track.title })).toContainText(
      t.track.played.replace('{{done}}', '1').replace('{{count}}', '3'),
    );
  });

  test(`a routine goes from the shelf into the week and Heute, and waits there without days (${lang})`, async ({
    page,
  }, info) => {
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, info.project.name, lang);
    };
    const flexible = lang === 'de' ? 'Beweglich bleiben' : 'Stay flexible';
    const stretching = lang === 'de' ? 'Dehnen' : 'Stretching';
    const belongs = t.routine.of.replace('{{name}}', flexible);
    const crate = crateOf(page);
    await runSetup(page, lang, [['monday', 'evening']], ['run']);
    await page.goto('/#/pfad');
    await pullRecord(page, flexible);
    const plug = crate.getByRole('button', { name: t.mixer.plugIn });
    await expect(plug).toBeEnabled();
    // It says which days before anything is saved.
    await expect(crate.locator('.when-says')).toBeVisible();
    await expect(crate.locator('.when [role="status"]')).toContainText(stretching);
    expect((await rows<{ activityTypeId: string }>(page, 'plannedSessions')).length).toBe(0);
    await check('42a-routine-out');
    await plug.click();
    await expect(display(page)).toContainText(t.stage.onDays.split('{{')[0]!);

    // The same record in the week and on Heute.
    await tab(page, t.nav.week).click();
    await expect(page.locator('.lane-routine')).toHaveText(belongs);
    await check('42b-routine-week');
    await tab(page, t.nav.today).click();
    await expect(page.locator('main')).toContainText(belongs);
    await check('42c-routine-today');

    // Plugged in earlier, without days: both pages ask, and one yes puts it there.
    await clear(page, 'plannedSessions');
    await page.reload();
    const waits = page.locator('.routine-waits');
    await expect(waits).toContainText(flexible);
    await check('42d-routine-waits-today');
    await tab(page, t.nav.week).click();
    await expect(waits).toContainText(stretching);
    await check('42e-routine-waits-week');
    await waits.getByRole('button', { name: t.week.lane.takeLabel.replace('{{name}}', flexible) }).click();
    await expect(waits).toHaveCount(0);
    await expect(page.locator('.lane-routine')).toHaveText(belongs);

    // Or it goes again, and nothing asks any more.
    await clear(page, 'plannedSessions');
    await page.reload();
    await waits.getByRole('button', { name: t.mixer.unplug }).click();
    await expect(waits).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: flexible })).toBeVisible();
    await page.reload();
    await expect(page.locator('.week-pads')).toBeVisible();
    await expect(waits).toHaveCount(0);
  });

  test(`a workout plan goes from its shelf into the week, brings its workouts and ends (${lang})`, async ({
    page,
  }, info) => {
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, info.project.name, lang);
    };
    const plan = lang === 'de' ? 'Sechs Wochen stärker' : 'Six weeks stronger';
    const short = lang === 'de' ? 'Kurz und rund' : 'Short and complete';
    const crate = crateOf(page);
    await runSetup(page, lang, [['monday', 'evening']], ['run']);
    await clear(page, 'plannedSessions');
    await page.goto('/#/pfad');
    await page.reload();
    await expect(page.locator('[data-shelf="plan"] .crate-cover')).toHaveCount(3);
    await pullRecord(page, plan);
    // All of its weeks, and this week's days with their workout, before anything is saved.
    await expect(crate.locator('.plan-weeks > li')).toHaveCount(4);
    await expect(crate.locator('.when [role="status"]')).toContainText(short);
    const plug = crate.getByRole('button', { name: t.mixer.plugIn });
    await expect(plug).toBeEnabled();
    expect((await rows<object>(page, 'plannedSessions')).length).toBe(0);
    await check('45a-plan-out');
    await plug.click();
    await expect(display(page)).toContainText(t.plans.week.replace('{{n}}', '1').replace('{{count}}', '6'));
    await check('45b-plan-on-stage');
    const planned = await rows<{ start: string; durationMin: number; workout?: { exerciseIds: string[] } }>(
      page,
      'plannedSessions',
    );
    expect(planned.map((s) => [s.durationMin, s.workout?.exerciseIds.length])).toEqual([
      [15, 3],
      [15, 3],
    ]);
    expect(planned.every((s) => s.start < '2026-11-23')).toBe(true);
    await tab(page, t.nav.week).click();
    await expect(page.locator('.lane-routine')).toHaveText(t.routine.of.replace('{{name}}', plan));
    await expect(page.locator('.lane-kinds')).toContainText(short);
    await check('45c-plan-week');

    // The first week is done: the next one waits for its days, with other workouts.
    const { id } = await firstRow<{ id: string }>(page, 'profiles');
    const log = (day: string) => ({
      id: `log-${day}`,
      profileId: id,
      activityTypeId: 'bodyweight-moderate',
      start: `${day}T18:00`,
      durationMin: 20,
      source: 'manual',
    });
    await clear(page, 'plannedSessions');
    await seed(page, { loggedActivities: ['2026-11-18', '2026-11-20'].map(log) });
    await page.clock.setFixedTime(new Date(2026, 10, 23, 9, 0));
    await page.reload();
    const waits = page.locator('.routine-waits');
    await expect(waits).toContainText(
      t.plans.next.split('{{title}}')[0]!.replace('{{n}}', '2').replace('{{count}}', '6'),
    );
    await expect(waits.getByRole('status')).toContainText(lang === 'de' ? 'Ganzkörper ohne alles' : 'nothing needed');
    await check('45d-plan-next-week');
    await waits.getByRole('button', { name: t.week.lane.takeLabel.replace('{{name}}', plan) }).click();
    await expect(waits).toHaveCount(0);

    // After the last week it says that it is over and is put away.
    await clear(page, 'plannedSessions');
    await seed(page, {
      loggedActivities: ['11-24', '11-26', '12-01', '12-03', '12-08', '12-10', '12-15', '12-17', '12-22', '12-24'].map(
        (d) => log(`2026-${d}`),
      ),
    });
    await page.clock.setFixedTime(new Date(2026, 11, 28, 9, 0));
    await page.reload();
    await expect(waits).toContainText(t.plans.overTitle.replace('{{name}}', plan));
    await check('45e-plan-over');
    await waits.getByRole('button', { name: t.plans.away }).click();
    await expect(waits).toHaveCount(0);
  });

  test(`from walking to running: the goal points to the plan, a run has its clock (#354) (${lang})`, async ({
    page,
  }, info) => {
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, info.project.name, lang);
    };
    const plan = lang === 'de' ? 'Vom Gehen zum Laufen' : 'From walking to running';
    const crate = crateOf(page);
    await runSetup(page, lang, [['monday', 'evening']], ['run']);
    await clear(page, 'plannedSessions');
    const me = await firstRow<{ id: string }>(page, 'profiles');
    await seed(page, {
      profiles: [{ ...me, aim: { id: 'run', kind: 'sport', activityTypeId: 'jogging', since: '2026-11-18' } }],
    });
    await page.goto('/#/mein-ziel');
    await page.reload();
    await check('48a-run-goal');
    await page.getByRole('link', { name: t.aim.toRunPlan }).click();
    await expect(crate.locator('.plan-weeks > li')).toHaveCount(8);
    const plug = crate.getByRole('button', { name: t.mixer.plugIn });
    await expect(plug).toBeEnabled();
    await check('48b-run-plan');
    await plug.click();
    await expect(display(page)).toContainText(plan);
    const planned = await rows<{ id: string; durationMin: number; workout: object }>(page, 'plannedSessions');
    expect(planned.length).toBeGreaterThan(0);
    expect(planned.every((s) => s.durationMin === 29)).toBe(true);

    // In the fourth week: what the run is, an easier one for today, and the clock.
    const session = {
      ...planned[0]!,
      durationMin: 32,
      workout: { templateId: 'walk-run', exerciseIds: [], run: { week: 4, turn: 1 } },
    };
    await seed(page, { plannedSessions: [session] });
    await page.goto(`/#/workout/${session.id}`);
    await page.reload();
    await expect(page.locator('.run-plan > li')).toHaveCount(3);
    await check('48c-run-session');
    await page.getByRole('button', { name: t.intervals.easierWeek.replace('{{week}}', '3') }).click();
    await expect(page.getByRole('status').filter({ hasText: '3' })).toBeVisible();
    await expect(page.locator('.run-plan')).toContainText('4');
    await page.getByRole('button', { name: t.workout.start, exact: true }).click();
    await expect(page.locator('#interval-now')).toHaveText(t.intervals.warmUp);
    await page.clock.setFixedTime(new Date(2026, 10, 18, 10, 6));
    await expect(page.locator('#interval-now')).toHaveText(t.intervals.run);
    await check('48d-run-clock');
  });

  test(`two more skills: strong while sitting, up from the floor (#354) (${lang})`, async ({ page }, info) => {
    const check = async (name: string) => {
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
      await expectTextFitsAt200(page);
      await shot(page, name, info.project.name, lang);
    };
    await runSetup(page, lang, [['wednesday', 'evening']], ['run']);
    const me = await firstRow<{ id: string }>(page, 'profiles');
    // Whoever does a wheelchair sport gets the skill made for sitting as the next step.
    await seed(page, { profiles: [{ ...me, hobbies: ['handbike'] }] });
    await page.goto('/#/pfad');
    await page.reload();
    const name = lang === 'de' ? 'Stark im Sitzen' : 'Strong while sitting';
    await expect(page.locator('main')).toContainText(name);
    await check('49a-seated-discover');

    // The first step down to the floor, on the exercise page and as today's practice.
    const since = '2026-11-18';
    await seed(page, {
      journeyRuns: [{ id: 'run', profileId: me.id, journeyId: 'floor-get-up', startedOn: since }],
      profiles: [{ ...me, aim: { id: 'floor', kind: 'skill', journeyId: 'floor-get-up', since } }],
    });
    await page.goto('/#/heute');
    await page.reload();
    const first = library.find((e) => e.id === 'one-knee-and-up')!;
    await expect(page.locator('.day-snack').getByRole('heading')).toHaveText(first.name[lang]);
    await check('49b-floor-today');
  });
}
