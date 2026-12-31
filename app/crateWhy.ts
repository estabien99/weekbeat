import {
  PAIRS,
  isoWeek,
  openParts,
  pairHas,
  servesPart,
  weekOf,
  toIsoDate,
  type ActivityType,
  type AimPart,
  type IsoDate,
  type Journey,
  type PlannedSession,
} from '../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { aimWeek } from './aimWeek.ts';
import { crateOf, type CrateInput, type CrateRecord } from './crate.ts';
import { isPlain } from './plain.ts';
import { SEATED_JOURNEY, journeysFor, seated } from './surpriseJourney.ts';

/**
 * Why a record is worth a look right now (#320): what the goal still asks of this week, then what goes with the sport
 * the goal is about or with one in this week. "Goes with" is a pick of ours, never a training claim.
 */
export type CrateWhy =
  /** Its sessions bring a part of the goal; `open`: this week has none of it yet. */
  | { kind: 'part'; part: AimPart['id']; open: boolean }
  /** Its exercises belong to a part of the goal; they never count as a session. */
  | { kind: 'trains'; part: AimPart['id'] }
  | { kind: 'goes'; activity: ActivityType; aim: boolean; session?: PlannedSession };

type WhyInput = Pick<CrateInput, 'profile' | 'today' | 'world'>;

const SCORE = { open: 5, aim: 4, planned: 3, part: 2, trains: 2, goes: 1 } as const;
/** What anybody can start with comes before a sport that needs gear or a course. */
const EASY: ReadonlySet<string> = new Set(['brisk-walking', 'jogging', 'bodyweight-moderate']);
const EASY_FIRST = 0.5;
/** Skills and routines that take some training: later for who starts out (a pick of ours). */
const LATER: ReadonlySet<string> = new Set(
  'l-sit handstand dip pull-up front-split kettlebell round-one big-tour'.split(' '),
);
const TOO_SOON = 3;
/** Something for it is missing at home: others come first where they fit about as well. */
const LACKS = 2;
/** So many of the best ones take turns as the pick, week by week. */
const TURNS = 4;
/** So many of a kind at most in front, so it never is all about one. */
const FRONT = { journey: 3, routine: 1, sport: 1 } as const;

const activityOf = (id: string) => activityCatalogue.find((a) => a.id === id);
const mondayOf = (today: IsoDate) => toIsoDate(weekOf(new Date(`${today}T12:00`))[0]!);

/** What the sessions a record brings are; a skill brings none. */
export function sessionsOf(record: CrateRecord): ActivityType[] {
  if (record.kind === 'sport') return record.activity.suggest === 'never' ? [] : [record.activity];
  if (record.kind !== 'routine' || record.path.kind === 'micro') return [];
  const { goal } = record.path.steps[0]!;
  // Any movement adds up here, and a walk is the plainest one.
  if (goal.kind === 'minutes' && !goal.categories) return [activityOf('brisk-walking')!];
  const ids = 'activityIds' in goal ? (goal.activityIds ?? []) : [];
  const kinds: readonly string[] = 'categories' in goal ? (goal.categories ?? []) : [];
  return activityCatalogue.filter((a) => ids.includes(a.id) || kinds.includes(a.category));
}

/** Whether a skill goes with a sport: its texts name it, or the two open an extra together. */
const goes = (journey: Journey, a: ActivityType, plain: boolean) =>
  journeysFor([a.id]).includes(journey.id) ||
  (!plain && PAIRS.some((p) => p.journeyIds.includes(journey.id) && pairHas(p, a)));

/** Looks at the week once and then tells for any record. */
export function judge({ profile, today, world }: WhyInput): (record: CrateRecord) => { why?: CrateWhy; score: number } {
  const monday = mondayOf(today);
  const parts = aimWeek(profile, monday, today, world.logs, world.planned);
  const open = openParts(parts).filter((p) => !parts.find((x) => x.id === p.id)?.full);
  const plain = isPlain(profile);
  const sunday = toIsoDate(weekOf(new Date(`${today}T12:00`)).at(-1)!);
  const ahead = world.planned
    .filter((s) => {
      const on = s.start.slice(0, 10);
      return s.profileId === profile.id && s.status === 'accepted' && on >= today && on <= sunday;
    })
    .sort((a, b) => a.start.localeCompare(b.start));
  const off = new Set(profile.activityMix?.flatMap((m) => (m.amount === 'off' ? [m.activityTypeId] : [])));
  const liked = profile.hobbies.filter((h) => !off.has(h)).flatMap((h) => activityOf(h) ?? []);
  // Few of the built-in exercises are made for sitting; there only what is gets a reason.
  const sits = liked.some((a) => seated(a.id));
  const about = profile.aim?.activityTypeId ? activityOf(profile.aim.activityTypeId) : undefined;

  return (record) => {
    const found: { why: CrateWhy; score: number }[] = [];
    const forSitting =
      (record.kind === 'sport' && seated(record.activity.id)) ||
      (record.kind === 'journey' && record.journey.id === SEATED_JOURNEY);
    if (sits && !forSitting) return { score: 0 };
    if (record.kind === 'journey') {
      const { journey } = record;
      const fits = (a: ActivityType) => goes(journey, a, plain);
      const session = ahead.find((s) => {
        const a = activityOf(s.activityTypeId);
        return a && fits(a);
      });
      if (about && fits(about)) {
        const own = session?.activityTypeId === about.id ? { session } : {};
        found.push({ why: { kind: 'goes', activity: about, aim: true, ...own }, score: SCORE.aim });
      }
      if (session)
        found.push({
          why: { kind: 'goes', activity: activityOf(session.activityTypeId)!, aim: false, session },
          score: SCORE.planned,
        });
      const part = parts.find((p) => p.id === journey.area);
      if (part) found.push({ why: { kind: 'trains', part: part.id }, score: SCORE.trains });
      const sport = liked.find(fits);
      if (sport && !session) found.push({ why: { kind: 'goes', activity: sport, aim: false }, score: SCORE.goes });
    } else {
      const brings = sessionsOf(record);
      const serves = (p: AimPart) => brings.length > 0 && brings.every((a) => servesPart(p, a, knowledgeRules));
      const part = open.find(serves) ?? parts.find(serves);
      if (part) {
        const isOpen = open.includes(part);
        const easy = record.kind === 'sport' && EASY.has(record.activity.id) ? EASY_FIRST : 0;
        found.push({
          why: { kind: 'part', part: part.id, open: isOpen },
          score: (isOpen ? SCORE.open : SCORE.part) + easy,
        });
      }
    }
    const best = [...found].sort((a, b) => b.score - a.score)[0];
    // What needs something that is not at home goes last, unless it goes with a sport.
    const lacks = record.kind === 'journey' && record.missing && best?.why.kind !== 'goes';
    const sum = found.reduce((n, f) => n + f.score, 0);
    const id = record.kind === 'journey' ? record.journey.id : record.kind === 'routine' ? record.path.id : '';
    const less =
      (record.kind === 'journey' && record.missing ? LACKS : 0) +
      (profile.level === 'beginner' && LATER.has(id) ? TOO_SOON : 0);
    return { ...(best ? { why: best.why } : {}), score: lacks ? 0 : Math.max(Math.min(sum, 1), sum - less) };
  };
}

/** The one reason that says most about why a record is worth it now; none when there is no good one. */
export const crateWhy = (record: CrateRecord, input: WhyInput): CrateWhy | undefined => judge(input)(record).why;

/** Records with the best reasons first; equal ones keep their order. */
export function byWhy<R extends CrateRecord>(records: readonly R[], input: WhyInput): R[] {
  const tell = judge(input);
  return records
    .map((record, i) => ({ record, i, score: tell(record).score }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((r) => r.record);
}

/** The first covers: what has a good reason right now, of different kinds; then everything else that fits. */
export function forYou(input: CrateInput): CrateRecord[] {
  const { you, short, big, sport } = crateOf(input);
  const tell = judge(input);
  const left: Record<string, number> = { ...FRONT };
  // The pick stands above the crate already.
  const pick = pickOfWeek(input);
  const front = byWhy([...new Map([...you, ...short, ...big, ...sport].map((r) => [r.id, r])).values()], input).filter(
    (r) => r.id !== pick?.id && tell(r).score > 0 && (left[r.kind] = (left[r.kind] ?? 0) - 1) >= 0,
  );
  // Who likes adventures finds a story right away.
  const story = input.profile.style === 'adventure' ? you.filter((r) => r.kind === 'story').slice(0, 1) : [];
  return [...new Map([...front.slice(0, 2), ...story, ...front.slice(2), ...you].map((r) => [r.id, r])).values()];
}

/** One skill to try right away: it works with what is at home, and the best ones take turns by week. */
export function pickOfWeek(input: CrateInput): CrateRecord | undefined {
  const { aim, hobbies } = input.profile;
  if (hobbies.some(seated)) return undefined;
  // Only one skill is learned at a time: another one would push the chosen goal aside (#347).
  if (aim?.kind === 'skill') return undefined;
  const { you, short } = crateOf(input);
  const tell = judge(input);
  const open = [...new Map([...you, ...short].map((r) => [r.id, r])).values()]
    .filter((r) => r.kind === 'journey' && !r.missing)
    .map((record, i) => ({ record, i, score: tell(record).score }))
    .sort((a, b) => b.score - a.score || a.i - b.i);
  const turns = open.filter((r) => r.score > 0 || !open[0]!.score).slice(0, TURNS);
  return turns[isoWeek(new Date(`${input.today}T12:00`)).week % turns.length]?.record;
}
