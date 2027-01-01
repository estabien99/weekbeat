# Weekbeat

**Deine Woche für Bewegung und Wohlbefinden.** Weekbeat ist ein Open-Source-Wochenplaner, der aus dem, was du
schon machst und hast – Hobbys, Trainings-Apps, Mitgliedschaften, Kalender – eine realistische Woche macht und dich
mit gesunder Gamification dranbleiben lässt. Lokal auf deinem Gerät, ohne Konto.

_Your week for movement and wellness._ Weekbeat is an open-source weekly planner that turns what you already do and
own (hobbies, training apps, memberships, calendar) into a realistic week and keeps you going with healthy
gamification. Local-first, no account.

> Status: v0.0 – project skeleton. The planner, knowledge base and game module come in v0.1.

## Zweckbestimmung / Intended purpose

Weekbeat plant Bewegung und Erholung für deine Woche, für Fitness und Wohlbefinden. Die App ist nicht dafür gedacht,
Krankheiten oder Verletzungen zu erkennen, ihnen vorzubeugen, sie zu überwachen, zu behandeln oder zu lindern, und sie
ist kein Medizinprodukt. Der Gesundheits-Check vor dem Start stellt keine Diagnose.

_Weekbeat plans exercise and recovery for your week, for fitness and wellbeing. It is not intended to detect, prevent,
monitor, treat or alleviate diseases or injuries, and it is not a medical device. The health self-check before the
start makes no diagnosis._

## Principles

- The weekly planner is the core; everything else (connectors, memberships, gamification) is optional.
- Provider-agnostic: Wellpass first; Urban Sports Club, Wellhub, a single gym or none work the same way.
- Training rules are sourced data with a review date, not invented on the fly.
- Local-first and private: data stays on the device unless you connect a service; export/import as JSON. If you
  connect them, Google Calendar and your own Home Assistant receive your planned sessions (name, time, place). Every
  connection is off by default; [SECURITY.md](SECURITY.md) lists what each one sends.
- Healthy motivation: rewards consistency, variety and recovery; no guilt, no loss mechanics.

## Development

```sh
npm ci
npm run dev      # http://localhost:5173
npm run check    # lint, typecheck, tests, build
npm run e2e      # Playwright screenshots at phone (412) and tablet (1280) width
```

### Android app

[Capacitor](https://capacitorjs.com/) wraps the same app. With Java 21 and the Android SDK (`ANDROID_HOME`):

```sh
npm run android:apk   # android/app/build/outputs/apk/debug/app-debug.apk ("Weekbeat Test")
```

The test build installs next to a real one and has its own data. The app asks for internet access only (weather,
intervals.icu, Home Assistant), takes no part in Android's cloud backup, and exports through the share sheet.

Stack: Vite, React, TypeScript, PWA (vite-plugin-pwa), Dexie (IndexedDB), i18next (de/en), Vitest, Playwright.
See [CONTRIBUTING.md](CONTRIBUTING.md) for the folder layout and rules.

## Licence

Code: [Apache-2.0](LICENSE). Knowledge base (`knowledge/`): [CC BY 4.0](knowledge/LICENSE).
Exercise library (`exercises/`): [CC BY-SA 4.0](exercises/LICENSE), adapted from [wger](https://wger.de/) (authors per entry).
Weekbeat is not affiliated with any provider it works with.
