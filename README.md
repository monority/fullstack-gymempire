# Gym Empire

A personal training log that lives in your browser.

Plan your workouts, record your sets, follow your loads and personal records, and see
your progress week after week. The app is simple by default: a single **+** button starts
a workout, adds an exercise, or opens a quick session, and a set is just weight, reps and
a checkmark. Advanced controls are still available in settings.

Gym Empire is available in English and French, in light and dark themes. It installs as a
progressive web app and works offline, so it stays usable when the gym Wi-Fi does not.

## What you can do

- Build workouts and log sets with exercise, weight, reps and perceived effort.
- Track statistics, personal records, and the full history of each exercise.
- Use the rest timer, the stopwatch and the plate calculator.
- Browse your workouts in the calendar, compare sessions and print a session.
- Explore the app with sample data using demo mode.

## Your data stays yours

Everything is stored in your browser. There is no account and no server-side storage.
You can export your data, import it back, or sync it with your own WebDAV server if you
want. Demo mode lets you try the app without touching your real data.

## Getting started

Requirements: Node.js `>=22.13.0` and pnpm `11.21.0` (via Corepack).

```bash
corepack enable
pnpm install
pnpm dev
```

Then open the URL printed by Astro (default `http://localhost:4321`).

## Scripts

| Command | Purpose |
|---|---|
| `pnpm dev` | Dev server with hot reload |
| `pnpm build` | Production build |
| `pnpm preview` | Serve the production build locally |
| `pnpm test` | Unit tests |
| `pnpm test:e2e` | Browser journeys |
| `pnpm check` | Astro type and template check |
| `pnpm lint` | Lint JS/TS |

## License

All rights reserved. The code may be consulted, but copying, modifying and redistributing
it is not authorized.
