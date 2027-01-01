import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WeekbeatDB } from '../core/model/db.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { planWeek, type Weekday } from '../core/index.ts';
import { humourOf } from './humour.ts';
import {
  DRAFT_ID,
  changedWindows,
  choicesOf,
  coachDaysFit,
  draftInput,
  firstWeek,
  goalOf,
  endsAfter,
  hobbiesOf,
  hoursInUse,
  moveOptions,
  needsOf,
  openSlots,
  otherSport,
  partOf,
  saveSetup,
  setupGoal,
  simpleGoal,
  starterPlaces,
  startsOf,
  updateSetup,
  withAimSport,
  weekSummary,
  windowsOf,
  withCoachDays,
  withSession,
  type SetupChoices,
} from './setupPlan.ts';

const MON = '2026-11-23'; // date -d 2026-11-23 +%A → Monday
const base = { weekStart: MON, notBefore: `${MON}T00:00`, catalogue: activityCatalogue, rules: knowledgeRules };
const choices = (over: Partial<SetupChoices> = {}): SetupChoices => ({
  lang: 'de',
  tiles: ['mtb', 'home'],
  slots: ['1-evening', '3-evening', '5-evening', '6-morning', '6-noon'],
  frequency: 3,
  ...over,
});

describe('setup choices', () => {
  it('maps tiles to catalogue activities, and nothing picked to sessions at home', () => {
    expect(hobbiesOf(['walk', 'mtb', 'freeletics'])).toEqual(['brisk-walking', 'mtb']);
    expect(hobbiesOf([])).toEqual(['bodyweight-moderate']);
    expect(hobbiesOf(['freeletics'])).toEqual(['bodyweight-moderate']);
    const ids = new Set(activityCatalogue.map((a) => a.id));
    for (const tile of ['mtb', 'run', 'yoga', 'swim', 'gym', 'home', 'walk'] as const) {
      expect(hobbiesOf([tile]).every((id) => ids.has(id))).toBe(true);
    }
  });

  it('names what still has to be set up under "Ich"', () => {
    expect(needsOf(['mtb'])).toEqual({ coach: false, place: false });
    expect(needsOf(['freeletics', 'gym'])).toEqual({ coach: true, place: true });
    expect(needsOf(['swim'])).toEqual({ coach: false, place: true });
  });

  it('turns grid cells into time windows', () => {
    expect(windowsOf(['6-noon', '1-evening', '6-morning'])).toEqual([
      { day: 1, from: '17:30', to: '21:00' },
      // From nine at the weekend, which runs into midday (#230).
      { day: 6, from: '09:00', to: '14:00' },
    ]);
    expect(windowsOf(['5-morning', '7-morning'])).toEqual([
      { day: 5, from: '06:00', to: '09:00' },
      { day: 7, from: '09:00', to: '12:00' },
    ]);
  });

  it('splits the WHO weekly minimum over the sessions', () => {
    expect(goalOf(2, [], knowledgeRules)).toEqual({ sessions: 2, sessionMin: 75 });
    expect(goalOf(3, [], knowledgeRules)).toEqual({ sessions: 3, sessionMin: 50 });
    expect(goalOf(4, [], knowledgeRules)).toEqual({ sessions: 4, sessionMin: 38 });
    // One session alone is as long as one of two, not as long as the whole week.
    expect(goalOf(1, [], knowledgeRules)).toEqual({ sessions: 1, sessionMin: 75 });
    expect(setupGoal(choices({ frequency: 1, regular: false }), knowledgeRules)).toEqual({
      sessions: 1,
      sessionMin: 30,
    });
  });

  it('keeps a goal of two with one free day, and one when the person picks it', () => {
    const one = { slots: ['1-evening' as const] };
    expect(setupGoal(choices({ ...one, frequency: 'auto' }), knowledgeRules).sessions).toBe(2);
    expect(setupGoal(choices({ ...one, frequency: 1 }), knowledgeRules).sessions).toBe(1);
    expect(simpleGoal([{ kind: 'sessions', target: 1 }])).toBe(true);
  });

  it('"Weekbeat wählt" takes one session per free day, 2 or 3, so other days stay free', () => {
    expect(goalOf('auto', ['1-morning', '1-evening'], knowledgeRules).sessions).toBe(2);
    expect(goalOf('auto', ['1-evening', '3-evening', '5-evening'], knowledgeRules).sessions).toBe(3);
    const all = ([1, 2, 3, 4, 5, 6, 7] as const).map((d) => `${d}-evening` as const);
    expect(goalOf('auto', all, knowledgeRules)).toEqual({ sessions: 3, sessionMin: 50 });
  });
});

describe('more of the person in the setup', () => {
  const week = (over: Partial<SetupChoices>) => firstWeek(draftInput(choices(over), base)).sessions;

  it('plans any sport of the catalogue, with a place to start from when it needs one', () => {
    const c = { tiles: [], sports: ['cycling', 'indoor-cycling-class'], slots: choices().slots };
    expect(new Set(week(c).map((s) => s.activityTypeId))).toEqual(new Set(c.sports));
    expect(starterPlaces([], 'de', c.sports).map((p) => [p.name, p.categories])).toEqual([
      ['Studio oder Halle', ['cycling']],
    ]);
    // The gym tile's place already covers what else happens there.
    expect(starterPlaces(['gym'], 'de', ['weight-training-vigorous'])).toHaveLength(1);
    expect(starterPlaces([], 'de', ['handball', 'cycling'])).toEqual([]);
  });

  it('does not leave the week empty for a sport with its own dates', () => {
    expect(hobbiesOf([], [], ['handball'])).toEqual(['bodyweight-moderate', 'handball']);
    expect(hobbiesOf(['mtb'], [], ['handball'])).toEqual(['handball', 'mtb']);
    expect(week({ tiles: [], sports: ['handball'] }).length).toBeGreaterThan(0);
  });

  it('keeps to the person’s own hours, also when a session moves', () => {
    const hours = { morning: { from: '05:00', to: '07:00' }, evening: { from: '20:00', to: '22:30' } };
    const c = choices({ tiles: ['home'], slots: ['1-morning', '3-evening', '5-evening'], hours, frequency: 2 });
    const input = draftInput(c, base);
    expect(input.availability[0]!.windows).toEqual([
      { day: 1, from: '05:00', to: '07:00' },
      { day: 3, from: '20:00', to: '22:30' },
      { day: 5, from: '20:00', to: '22:30' },
    ]);
    const { sessions } = firstWeek(input);
    const within = (start: string) =>
      input.availability[0]!.windows.some((w) => start.slice(11) >= w.from && start.slice(11) < w.to);
    expect(sessions.length).toBe(2);
    const moves = sessions.flatMap((_, i) => moveOptions(input, sessions, i).map((m) => m.session));
    expect(moves.length).toBeGreaterThan(0);
    expect([...sessions, ...moves].every((s) => within(s.start))).toBe(true);
    // Late that evening, after the usual end of an evening, there is still time.
    expect(openSlots({ ...input, notBefore: '2026-11-27T21:30' })).toEqual(['5-evening']);
  });

  it('only offers hours that stay in their part of the day', () => {
    for (const x of startsOf('morning')) expect(partOf(x)).toBe('morning');
    for (const x of startsOf('noon')) expect(partOf(x)).toBe('noon');
    for (const x of startsOf('evening')) expect(partOf(x)).toBe('evening');
    expect(endsAfter('22:00')).toEqual(['22:30', '23:00', '23:30']);
    expect(hoursInUse(['6-morning', '2-evening'])).toEqual(['weekend', 'evening']);
  });

  it('takes the usual length, and up to six sessions', () => {
    const six = { frequency: 6 as const };
    expect(setupGoal(choices({ ...six, regular: true }), knowledgeRules)).toEqual({ sessions: 6, sessionMin: 25 });
    // New to exercise: 60 minutes a week to begin with, but no session shorter than 15 (#288).
    expect(setupGoal(choices(six), knowledgeRules)).toEqual({ sessions: 6, sessionMin: 15 });
    expect(setupGoal(choices({ frequency: 2 }), knowledgeRules)).toEqual({ sessions: 2, sessionMin: 30 });
    expect(setupGoal(choices({ frequency: 5, length: 60 }), knowledgeRules)).toEqual({ sessions: 5, sessionMin: 60 });
    const five = week({
      tiles: ['home', 'run'],
      frequency: 5,
      length: 60,
      slots: ([1, 2, 3, 4, 5, 6] as const).map((d) => `${d}-evening` as const),
    });
    expect(five).toHaveLength(5);
    expect(five.every((s) => s.durationMin === 60)).toBe(true);
  });
});

describe('fixed dates in the setup (#230)', () => {
  const training = { id: 'f1', activityTypeId: 'handball', day: 2 as const, time: '19:00', durationMin: 90 };
  const c = choices({ sports: ['handball'], fixedDates: [training] });
  const input = draftInput(c, base);
  const { sessions } = firstWeek(input);
  const at = sessions.findIndex((s) => s.activityTypeId === 'handball');

  it('stand in the first week as they are, with the rest around them', () => {
    expect(sessions[at]).toMatchObject({ start: '2026-11-24T19:00', durationMin: 90 });
    expect(sessions).toHaveLength(3);
    expect(moveOptions(input, sessions, at)).toEqual([]);
    expect(otherSport(input, sessions, at)).toBeUndefined();
    // Moving another session never doubles the date.
    const moves = sessions.flatMap((_, i) => moveOptions(input, sessions, i).map((m) => m.session));
    expect(moves.some((s) => s.activityTypeId === 'handball')).toBe(false);
  });

  it('count as days of their own when Weekbeat picks how often', () => {
    const auto = (over: object) =>
      setupGoal(choices({ frequency: 'auto', slots: ['5-evening'], ...over }), knowledgeRules);
    expect(auto({}).sessions).toBe(2);
    expect(auto({ slots: ['5-evening', '6-morning'], fixedDates: [training] }).sessions).toBe(3);
    const daily = ([1, 2, 3, 4] as const).map((day) => ({ ...training, id: `f${day}`, day }));
    expect(auto({ fixedDates: daily }).sessions).toBe(4);
  });

  it('are saved with the person, and the next proposal knows the date is answered', async () => {
    const own = new WeekbeatDB('fixed-dates');
    const id = await saveSetup(own, c, knowledgeRules, sessions, { today: MON, flagged: false });
    const saved = (await own.profiles.get(id))!;
    expect(saved.fixedDates).toEqual([training]);
    const anchors = await own.plannedSessions.toArray();
    const plan = planWeek({ ...input, profiles: [saved], availability: [], places: [], anchors });
    expect(plan.proposals.filter((p) => p.session.activityTypeId === 'handball')).toEqual([]);
    await own.delete();
  });
});

describe('Freeletics Coach days (#220)', () => {
  const all = ([1, 2, 3, 4, 5, 6] as const).map((d) => `${d}-evening` as const);
  const coached = (over: Partial<SetupChoices> = {}) =>
    choices({ tiles: ['mtb', 'freeletics'], coachDays: [4, 2], slots: all, frequency: 'auto', ...over });
  const coachDates = (c: SetupChoices, notBefore = base.notBefore) =>
    firstWeek(draftInput(c, { ...base, notBefore }))
      .sessions.filter((s) => s.programmeId)
      .map((s) => s.start.slice(0, 10));

  it('takes 2 to 5 days, or none for now', () => {
    expect([[], [1], [1, 2], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6]].map((d) => coachDaysFit(d as Weekday[]))).toEqual([
      true,
      false,
      true,
      true,
      false,
    ]);
  });

  it('gives a day without a time the evening', () => {
    expect(withCoachDays(['2-morning'], [2, 4])).toEqual(['2-morning', '4-evening']);
  });

  it.each([
    [['mtb', 'freeletics']],
    [['freeletics']],
    [['freeletics', 'gym', 'home']],
    [['freeletics', 'run', 'yoga', 'box', 'hiit']],
  ] as const)('puts Freeletics on exactly those days with %j', (tiles) => {
    for (const coachDays of [
      [2, 4],
      [1, 3, 5],
      [1, 2, 3, 4, 5],
      [5, 6],
    ] as Weekday[][]) {
      const dates = coachDates(coached({ tiles: [...tiles], coachDays }));
      expect(dates).toEqual(coachDays.map((d) => `2026-11-${22 + d}`));
    }
  });

  it('counts through the plan in the reasons, not through the weekly goal (#320)', () => {
    const whys = firstWeek(draftInput(coached({ coachDays: [2, 6], slots: all, frequency: 3 }), base)).sessions;
    expect(whys.flatMap((s) => /Tag (\d) von 2/.exec(s.why.de)?.[1] ?? [])).toEqual(['1', '2']);
    expect(whys.some((s) => s.why.de.includes('Wochenziel'))).toBe(false);
  });

  it('does not make up Coach days already gone', () => {
    expect(coachDates(coached(), '2026-11-25T10:00')).toEqual(['2026-11-26']);
    expect(coachDates(coached(), '2026-11-27T10:00')).toEqual([]);
  });

  it('plans nothing else when Freeletics is all the person picked', () => {
    const c = coached({ tiles: ['freeletics'], coachDays: [1, 3, 5] });
    expect(setupGoal(c, knowledgeRules).sessions).toBe(3);
    expect(firstWeek(draftInput(c, base)).sessions.every((s) => s.programmeId)).toBe(true);
  });

  it('ignores the days once Freeletics is not picked', () => {
    expect(coachDates(coached({ tiles: ['mtb'] }))).toEqual([]);
  });
});

describe('first week', () => {
  const input = draftInput(choices(), base);

  it('plans up to the goal inside the chosen windows, from the hobbies', () => {
    const { sessions } = firstWeek(input);
    expect(sessions).toHaveLength(3);
    expect(sessions.every((s) => s.profileId === DRAFT_ID && s.durationMin === 20)).toBe(true);
    expect([...sessions].sort((a, b) => a.start.localeCompare(b.start))).toEqual(sessions);
    expect(sessions.every((s) => s.why.de.length > 0)).toBe(true);
  });

  it('is the same for the same choices', () => {
    expect(firstWeek(input)).toEqual(firstWeek(input));
  });

  const slots = (xs: { slot: string }[]) => xs.map((x) => x.slot);

  it('moves a session to any other time of the person that is still free, and nothing else changes', () => {
    const { sessions } = firstWeek(input);
    const taken = sessions.map((s) => s.start.slice(0, 10));
    const options = moveOptions(input, sessions, 0);
    // Saturday has two times; days with a session are out.
    const free = openSlots(input).filter((x) => !taken.includes(`2026-11-${22 + Number(x[0])}`));
    const sameDay = openSlots(input).filter((x) => taken[0] === `2026-11-${22 + Number(x[0])}`);
    expect(slots(options).length).toBeGreaterThan(0);
    expect([...free, ...sameDay]).toEqual(expect.arrayContaining(slots(options)));
    for (const { slot, session } of options) {
      expect(session.activityTypeId).toBe(sessions[0]!.activityTypeId);
      expect(session.durationMin).toBe(sessions[0]!.durationMin);
      expect(`${Number(session.start.slice(8, 10)) - 22}-${partOf(session.start.slice(11))}`).toBe(slot);
      const moved = withSession(sessions, 0, session);
      expect(moved).toHaveLength(3);
      for (const s of sessions.slice(1)) expect(moved).toContainEqual(s);
      expect(new Set(moved.map((s) => s.id)).size).toBe(3);
    }
  });

  it('offers no time that is over, and none when every day is taken', () => {
    const late = draftInput(choices(), { ...base, notBefore: '2026-11-25T21:30' });
    expect(openSlots(late)).toEqual(['5-evening', '6-morning', '6-noon']);
    const tight = draftInput(choices({ slots: ['1-evening', '3-evening'], frequency: 2 }), base);
    const { sessions } = firstWeek(tight);
    expect(sessions).toHaveLength(2);
    expect(moveOptions(tight, sessions, 0)).toEqual([]);
    expect(moveOptions(tight, sessions, 7)).toEqual([]);
  });

  it('changes the sport at the same time, round and round, with home as the last one', () => {
    const only = draftInput(choices({ tiles: ['run', 'yoga'] }), base);
    let { sessions } = firstWeek(only);
    const start = sessions[0]!;
    const seen = [start.activityTypeId];
    for (let i = 0; i < 3; i++) {
      const next = otherSport(only, sessions, 0)!;
      expect(next.start.slice(0, 10)).toBe(start.start.slice(0, 10));
      expect(partOf(next.start.slice(11))).toBe(partOf(start.start.slice(11)));
      sessions = withSession(sessions, 0, next);
      seen.push(next.activityTypeId);
    }
    expect(seen.slice(0, 3).sort()).toEqual(['bodyweight-moderate', 'jogging', 'yoga']);
    expect(seen[3]).toBe(seen[0]);
  });

  it('keeps the only sport there is, and a Coach day', () => {
    const home = draftInput(choices({ tiles: [] }), base);
    expect(otherSport(home, firstWeek(home).sessions, 0)).toBeUndefined();
    const c = draftInput(choices({ tiles: ['mtb', 'freeletics'], coachDays: [1, 3] }), base);
    const { sessions } = firstWeek(c);
    const i = sessions.findIndex((s) => s.programmeId);
    expect(otherSport(c, sessions, i)).toBeUndefined();
    // Moving it is fine: it stays a Coach session.
    const options = moveOptions(c, sessions, i);
    expect(options.length).toBeGreaterThan(0);
    expect(options.every((o) => o.session.programmeId === sessions[i]!.programmeId)).toBe(true);
  });
});

describe('a calm first week (#190)', () => {
  const daysOf = (xs: { start: string }[]) => xs.map((s) => s.start.slice(0, 10));
  const midweek = { ...base, notBefore: '2026-11-25T10:00' };

  it('never plans two sessions on one day, and says that the goal starts on Monday', () => {
    const input = draftInput(choices({ tiles: ['mtb', 'yoga'], slots: ['1-evening', '6-morning', '6-noon'] }), midweek);
    const { sessions, notes } = firstWeek(input);
    expect(daysOf(sessions)).toEqual(['2026-11-28']);
    expect(notes.map((n) => n.text.de)).toEqual([
      'Ein ruhiger Start mit höchstens einer Einheit am Tag. Dein Ziel von 3 Einheiten gilt ab Montag.',
    ]);
    // The other time that day is the only one left to move to.
    expect(moveOptions(input, sessions, 0).map((o) => o.slot[0])).toEqual(['6']);
  });

  it('spreads a full week over the free days, without a note', () => {
    const { sessions, notes } = firstWeek(draftInput(choices(), base));
    expect(new Set(daysOf(sessions)).size).toBe(3);
    expect(notes).toEqual([]);
  });

  it('asks for more free days when a full week has too few of them', () => {
    const { sessions, notes } = firstWeek(draftInput(choices({ slots: ['1-evening', '6-morning'] }), base));
    expect(sessions).toHaveLength(2);
    expect(notes[0]!.text.de).toContain('Mit mehr freien Tagen');
  });
});

describe('week summary', () => {
  it('counts moderate-equivalent minutes and strength days against the WHO target', () => {
    const at = (day: string, activityTypeId: string, durationMin: number) => ({
      id: `${day}-${activityTypeId}`,
      profileId: DRAFT_ID,
      activityTypeId,
      start: `${day}T18:00`,
      durationMin,
      why: { de: '', en: '' },
      status: 'proposed' as const,
    });
    const s = weekSummary(
      [
        at('2026-11-23', 'mtb', 60), // vigorous (8.5 MET): counts double
        at('2026-11-24', 'bodyweight-moderate', 30), // moderate strength
        at('2026-11-25', 'yoga', 30), // light: no minutes, but it strengthens
        at('2026-11-26', 'bodyweight-moderate', 30),
        at('2026-11-26', 'unknown', 30),
      ],
      activityCatalogue,
      knowledgeRules,
    );
    expect(s).toEqual({ minutes: 180, target: 150, strengthDays: 3, strengthDaysMin: 2 });
  });
});

describe('saveSetup', () => {
  let db: WeekbeatDB;
  beforeEach(() => {
    db = new WeekbeatDB(`setup-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('stores household, person, windows, preferences, the check and the accepted week at once', async () => {
    const input = draftInput(choices(), base);
    const { sessions } = firstWeek(input);
    const id = await saveSetup(db, choices(), knowledgeRules, sessions, { today: MON, flagged: false });
    const [household] = await db.households.toArray();
    expect(household!.name).toBe('Ich');
    const p = (await db.profiles.get(id))!;
    expect(p).toMatchObject({
      name: 'Ich',
      level: 'beginner',
      goals: [{ kind: 'sessions', target: 3 }],
      hobbies: ['bodyweight-moderate', 'mtb'],
      autoPlan: false,
      health: { checkedOn: MON, flagged: false },
    });
    const avail = await db.availability.where('profileId').equals(id).first();
    // Saturday morning and midday run into each other.
    expect(avail!.windows).toHaveLength(4);
    const stored = await db.plannedSessions.toArray();
    expect(stored).toHaveLength(3);
    expect(stored.every((s) => s.profileId === id && s.status === 'accepted' && !s.id.includes(DRAFT_ID))).toBe(true);
  });

  it('stores the experience, who starts the week and how playful it is; the usual answers change nothing (#230)', async () => {
    const saved = async (over: Partial<SetupChoices>) => {
      const id = await saveSetup(db, choices(over), knowledgeRules, [], { today: MON, flagged: false });
      const p = (await db.profiles.get(id))!;
      await Promise.all([db.households.clear(), db.profiles.clear()]);
      return p;
    };
    const usual = await saved({});
    expect(usual).toMatchObject({ level: 'beginner', autoPlan: false, game: { enabled: true } });
    expect(usual.humour).toBeUndefined();
    expect((await saved({ regular: true })).level).toBe('intermediate');
    const plain = await saved({ autoPlan: true, mode: 'simple' });
    expect(plain).toMatchObject({ autoPlan: true, game: { enabled: false } });
    expect(humourOf(plain)).toBe('light');
    expect(await saved({ mode: 'hand' })).toMatchObject({ game: { enabled: true }, style: 'personal' });
  });

  it('stores the Coach plan and ties its sessions to it', async () => {
    const c = choices({
      tiles: ['mtb', 'freeletics'],
      coachDays: [1, 3],
      slots: ['1-evening', '3-evening', '6-morning'],
    });
    const { sessions } = firstWeek(draftInput(c, base));
    const id = await saveSetup(db, c, knowledgeRules, sessions, { today: MON, flagged: false });
    const [coach] = await db.programmes.toArray();
    expect(coach).toMatchObject({ profileId: id, connectorId: 'freeletics-coach', daysPerWeek: 2, weekdays: [1, 3] });
    const stored = (await db.plannedSessions.toArray()).filter((s) => s.programmeId);
    expect(stored.map((s) => [s.start.slice(0, 10), s.programmeId])).toEqual([
      ['2026-11-23', coach!.id],
      ['2026-11-25', coach!.id],
    ]);
  });

  it('keeps the week unsaved when the self-check had a yes (the plan rests)', async () => {
    const input = draftInput(choices(), base);
    const { sessions } = firstWeek(input);
    const id = await saveSetup(db, choices(), knowledgeRules, sessions, { today: MON, flagged: true });
    expect((await db.profiles.get(id))!.health).toEqual({ checkedOn: MON, flagged: true });
    expect(await db.plannedSessions.count()).toBe(0);
  });

  it('stores the starter places and the work break, and points the sessions at the places', async () => {
    const c = choices({
      tiles: ['gym', 'boulder'],
      slots: ['1-noon', '3-evening', '6-morning', '6-noon'],
      workBreak: true,
    });
    const { sessions } = firstWeek(draftInput(c, base));
    expect(sessions.some((s) => s.activityTypeId === 'bouldering')).toBe(true);
    const id = await saveSetup(db, c, knowledgeRules, sessions, { today: MON, flagged: false });
    const places = await db.places.toArray();
    expect(places.map((p) => p.name).sort()).toEqual(['Boulderhalle', 'Fitnessstudio']);
    const hall = places.find((p) => p.categories.includes('climbing'))!;
    const stored = await db.plannedSessions.toArray();
    expect(stored.filter((s) => s.activityTypeId === 'bouldering').every((s) => s.placeId === hall.id)).toBe(true);
    const windows = (await db.availability.where('profileId').equals(id).first())!.windows;
    // Only workdays: Saturday midday stays free time.
    expect(windows.filter((w) => w.workBreak)).toEqual([{ day: 1, from: '12:00', to: '13:00', workBreak: true }]);
  });

  it('lets a second person join with the same questions and shares the places (#288)', async () => {
    const gym = choices({ tiles: ['gym'] });
    const one = await saveSetup(db, gym, knowledgeRules, [], { today: MON, flagged: false });
    const c = choices({ tiles: ['gym', 'swim'], name: 'Sam', aim: { kind: 'fitter' } });
    const { sessions } = firstWeek(draftInput(c, base));
    const two = await saveSetup(db, c, knowledgeRules, sessions, { today: MON, flagged: false });
    expect(await db.households.count()).toBe(1);
    expect((await db.households.toCollection().first())!.memberIds).toEqual([one, two]);
    expect(await db.profiles.get(two)).toMatchObject({ name: 'Sam', aim: { kind: 'fitter' } });
    expect((await db.places.toArray()).map((p) => p.categories.join()).sort()).toEqual(['strength', 'swimming']);
    const planned = await db.plannedSessions.toArray();
    expect(planned.length).toBe(sessions.length);
    expect(planned.every((p) => p.profileId === two)).toBe(true);
    const known = new Set((await db.places.toArray()).map((p) => p.id));
    expect(planned.every((p) => !p.placeId || known.has(p.placeId))).toBe(true);
  });

  it('writes nothing when a step fails', async () => {
    const { sessions } = firstWeek(draftInput(choices(), base));
    db.plannedSessions.hook('creating', () => {
      throw new Error('full');
    });
    await expect(saveSetup(db, choices(), knowledgeRules, sessions, { today: MON, flagged: false })).rejects.toThrow();
    expect(await db.households.count()).toBe(0);
    expect(await db.profiles.count()).toBe(0);
  });
});

describe('the questions once more (#288)', () => {
  let db: WeekbeatDB;
  let n = 0;
  beforeEach(() => {
    db = new WeekbeatDB(`again-${n++}`);
  });
  const first = choices({ tiles: ['mtb', 'run'], sports: ['handball'], length: 45, workBreak: false });
  const known = async (id: string) => ({
    profile: (await db.profiles.get(id))!,
    windows: (await db.availability.toArray())[0]!.windows,
    places: await db.places.toArray(),
    coached: false,
  });
  const start = () => saveSetup(db, first, knowledgeRules, [], { today: MON, flagged: false });
  const everything = () => Promise.all(db.tables.map((t) => t.toArray()));

  it('starts from the answers of today', async () => {
    const c = choicesOf(await known(await start()));
    expect(c).toMatchObject({ tiles: ['mtb', 'run'], sports: ['handball'], length: 45, frequency: 3, mode: 'smart' });
    expect([...c.slots].sort()).toEqual([...first.slots].sort());
    expect(c.hours).toEqual({});
  });

  it('writes nothing when nothing changed, whatever the person set elsewhere', async () => {
    const id = await start();
    await db.profiles.update(id, {
      goals: [
        { kind: 'sessions', target: 2, activityTypeIds: ['mtb'] },
        { kind: 'minutes', target: 60, categories: ['strength'] },
      ],
      preferredSessionMin: 50,
      level: 'advanced',
      humour: 'off',
    });
    const [a] = await db.availability.toArray();
    await db.availability.update(a!.id, { windows: [{ day: 1, from: '18:10', to: '21:40' }, ...a!.windows.slice(1)] });
    const k = await known(id);
    const was = choicesOf(k);
    const before = await everything();
    await updateSetup(db, k, was, was, knowledgeRules, MON);
    expect(await everything()).toEqual(before);
  });

  it('saves only what changed', async () => {
    const id = await start();
    const k = await known(id);
    const was = choicesOf(k);
    await updateSetup(
      db,
      k,
      was,
      {
        ...was,
        tiles: ['run', 'boulder'],
        frequency: 4,
        regular: true,
        mode: 'simple',
        aim: { kind: 'sport', activityTypeId: 'bouldering' },
      },
      knowledgeRules,
      MON,
    );
    const p = (await db.profiles.get(id))!;
    expect(p.hobbies).toEqual(['bouldering', 'handball', 'jogging']);
    expect(p).toMatchObject({
      goals: [{ kind: 'sessions', target: 4 }],
      level: 'intermediate',
      preferredSessionMin: 45,
      game: { enabled: false },
      aim: { kind: 'sport', activityTypeId: 'bouldering' },
    });
    expect((await db.places.toArray()).map((x) => x.categories)).toEqual([['climbing']]);
    expect((await known(id)).windows).toEqual(k.windows);
  });

  it('keeps the exact hours of every time the person leaves as it is', () => {
    const own = [
      { day: 1 as const, from: '18:10', to: '20:40' },
      { day: 6 as const, from: '08:00', to: '14:00' },
    ];
    const was = choices({ slots: ['1-evening', '6-morning', '6-noon'] });
    expect(changedWindows(own, was, was)).toBeUndefined();
    expect(changedWindows(own, was, { ...was, slots: ['1-evening', '6-morning', '2-noon'] })).toEqual([
      own[0],
      { day: 2, from: '11:30', to: '14:00' },
      { day: 6, from: '08:00', to: '12:00' },
    ]);
    const later = { ...was, hours: { evening: { from: '19:00', to: '22:00' } } };
    expect(changedWindows(own, was, later)).toEqual([{ day: 1, from: '19:00', to: '22:00' }, own[1]]);
  });

  it('takes the sport of the goal along to what the person likes', () => {
    const none = { tiles: [], sports: [] };
    expect(withAimSport({ kind: 'sport', activityTypeId: 'mtb' }, [], [])).toEqual({ ...none, tiles: ['mtb'] });
    expect(withAimSport({ kind: 'day', activityTypeId: 'handball' }, [], [])).toEqual({
      ...none,
      sports: ['handball'],
    });
    expect(withAimSport({ kind: 'sport', activityTypeId: 'mtb' }, ['mtb'], [])).toEqual({ ...none, tiles: ['mtb'] });
    expect(withAimSport({ kind: 'fitter', activityTypeId: 'mtb' }, [], [])).toEqual(none);
  });
});
