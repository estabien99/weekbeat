import { describe, expect, it } from 'vitest';
import workflow from '../.github/workflows/owner-ok.yml?raw';

/**
 * The "Owner OK" gate holds a PR when a changed line names a sensitive call (#260). These modules do the sensitive
 * work, so each name they export is either in the gate's `calls` or listed here as harmless (#285). A new name that
 * clears a health hold, asks for consent, shares, imports, exports or deletes belongs in the gate, not here.
 */
const MODULES = import.meta.glob<string>(
  [
    './{calendar,garmin,googleCalendar,homeAssistant,invite,saveFile,shareText,startOver,weather}.ts',
    '../core/model/{db,health,startOver}.ts',
  ],
  { query: '?raw', import: 'default', eager: true },
);

const HARMLESS = [
  // Fixed values, names and types of errors.
  ...[
    'CLIENT_ID',
    'WEEKS_BACK',
    'WEEKS_AHEAD',
    'DAYS_AHEAD',
    'FRESH_MS',
    'INVITE_HASH',
    'HISTORY_TABLES',
    'KEPT_TABLES',
  ],
  ...['EXPORT_FORMAT', 'EXPORT_VERSION', 'EXPORT_TABLES', 'exportFileName', 'summarizeExport', 'ImportError'],
  ...['garminStateId', 'calendarStateId', 'haStateId', 'redirectUri', 'weekStartOf', 'WeekbeatDB'],
  // Only read what is there.
  ...[
    'peekRedirect',
    'garminNews',
    'garminStatus',
    'calendarStatus',
    'storedWeather',
    'remindersOf',
    'haPlans',
    'useUnrevoked',
  ],
  ...['inviteFromHash', 'inviteInText', 'healthHold', 'isPaused', 'restsOpenly'],
  // The person's own pause, rest days and answers to "what was this?"; none of them ends a health hold.
  ...['pauseUntil', 'pauseEnded', 'setPause', 'endPause', 'restDayToggled', 'toggleRestDay', 'sortRecording'],
  // Google Calendar: the client id, reading the state, and the reminder the person picks.
  ...['GOOGLE_CLIENT_ID', 'DEFAULT_REMIND', 'googleStateId', 'googleStatus', 'canSend', 'peekGoogleRedirect'],
  'setGoogleRemind',
  // Forgets the result of signing in, not the access.
  ...['clearRedirect', 'clearGoogleRedirect'],
];

const calls = [...workflow.matchAll(/^ *calls\+?='(.*)'$/gm)].map((m) => m[1]).join('');
const sensitive = new RegExp(`\\b(${calls})`);
// Read from the text: some of these modules need a browser to run.
const exported = Object.values(MODULES).flatMap((code) =>
  [...code.matchAll(/^export (?:async )?(?:function|const|let|class) (\w+)/gm)].map((m) => m[1]!),
);

describe('owner approval gate', () => {
  it('knows every sensitive call', () => {
    expect(Object.keys(MODULES)).toHaveLength(12);
    // Other ways to export would be missed here.
    expect(Object.values(MODULES).join('\n')).not.toMatch(/^export (default|[{*])/m);
    expect(calls).toContain('clearHealthHold');
    expect(exported.filter((name) => !sensitive.test(name) && !HARMLESS.includes(name))).toEqual([]);
  });

  it('keeps no harmless name that is gone or held anyway', () => {
    expect(HARMLESS.filter((name) => !exported.includes(name) || sensitive.test(name))).toEqual([]);
  });

  it('lists only files that exist, so a renamed file does not drop off unseen', () => {
    const never = /never=\(\n([\s\S]*?)\n {10}\)/.exec(workflow)?.[1] ?? '';
    const listed = [...never.replace(/#.*$/gm, '').matchAll(/'([^']+)'/g)].map((m) => `/${m[1]}`);
    // A glob leaves out the file it stands in.
    const files = [...Object.keys(import.meta.glob('/app/**/*.{ts,tsx}')), '/app/ownerGate.test.ts'];
    expect(listed).toContain('/app/garmin.ts');
    // Without these, privacy and health wording could change without the owner.
    expect(listed).toEqual(expect.arrayContaining(['/app/i18n/privacy.test.ts', '/app/i18n/wording.test.ts']));
    expect(listed.filter((f) => !files.includes(f))).toEqual([]);
  });
});
