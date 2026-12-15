# Test harness: using the app like a real person

The harness drives the real Daily Planner in real browser engines, the way the owner uses it: tapping, typing in the
Add box, swiping rows, opening Shortcut links, going offline. Then it checks what showed up on screen and what was
really saved. It is for Claude sessions (and people) to **check their own work end to end and loop until it
passes**. It is not a mock-up or a unit test: the page, the service worker, the parser, storage and rendering are
all the real code.

## Commands

| Command | What it does |
|---|---|
| `npm run harness -- harness/scenarios/add-task.json` | Run one scenario on its devices |
| `npm run harness:all` | Run every scenario in `harness/scenarios/` |
| `npm run harness -- --steps '[{"do":"open","route":"#/tasks"},{"check":"see","text":"Tasks"}]'` | Run steps written inline (fastest way to try something) |
| `npm run harness -- <scenario> --device phone,safari,mac` | Pick devices |
| `npm run harness -- <scenario> --live` | Run against the deployed site instead of this checkout |
| `npm run harness -- --list` | Every action and check, with parameters |
| `npm run harness:deploy` | After a push: wait until GitHub Pages serves this app-version, then run the smoke scenario on the live site |
| `npm run harness:audit` | Contrast, text size and tap-size audit of every screen, light and dark |
| `npm run harness:docs` | Regenerate `docs/HARNESS-ACTIONS.md` from the action registry |
| `npm test` | Also checks the harness: every scenario uses real actions, and the actions doc is current |

Each run writes `harness/out/<time>/report.md`, `report.json` and screenshots (a final one per device, one at any
failure, and one after any step with `"shot": true`). `harness/out/` is git-ignored. Exit code 0 = all passed.

**The loop for a session:** make the change → write or extend a scenario for the user-facing behavior → run it →
read the report and open the failure screenshot (the Read tool shows images) → fix → run again → when it passes,
also run `npm run harness:all` and `npm test` → push → `npm run harness:deploy`.

## Where things live (single sources of truth)

| What | Where |
|---|---|
| Every action and check (the registry) | `harness/actions.mjs` `ACTIONS` |
| Their documentation | `docs/HARNESS-ACTIONS.md`, generated from the registry; never edit by hand |
| Devices (phone, safari, mac, realsafari) | `harness/lib.mjs` `DEVICES` (real Safari driver: `harness/webdriver.mjs`) |
| Screens/routes the harness knows | `harness/lib.mjs` `ROUTES` (update when a screen is added) |
| Server, safety guard, seeding, drags, screenshots | `harness/lib.mjs` |
| Scenarios | `harness/scenarios/*.json` |
| Runner and report | `harness/run.mjs` |

## Scenarios

A scenario is a JSON file:

```json
{
  "about": "One line: what a person does and what should happen",
  "devices": ["phone", "safari"],
  "seed": [{"id": "t1", "k": "task", "title": "Take out the trash"}],
  "clock": "2026-12-15T09:00:00-05:00",
  "serviceWorker": false,
  "colorScheme": "light",
  "steps": [
    {"do": "open", "route": "#/tasks"},
    {"do": "swipeRow", "title": "Take out the trash", "direction": "right"},
    {"check": "record", "where": {"id": "t1"}, "has": {"done": "@set"}}
  ]
}
```

- `devices` (default `["phone"]`): `phone` = iPhone-size Chromium with real touch (swipes work); `safari` =
  iPhone-size WebKit, the Safari engine (taps work, swipes fall back to mouse drags); `mac` = desktop window;
  `realsafari` = the real Safari app on this Mac through `safaridriver` (needs Safari > Settings > Advanced > "Show
  features for web developers", then Develop > "Allow Remote Automation"). Real Safari runs in its own clean
  automation session, local checkout only, with sync off; it has no fake clock, touch or request blocking, so actions
  that need those are skipped there (see the "Real Safari" column in `docs/HARNESS-ACTIONS.md`): a missing check is
  skipped, a missing action ends that scenario on real Safari as "PASS (partly skipped)". Page errors aren't visible
  through WebDriver, so `noErrors` is skipped there too. Run it with `--device realsafari`. **Safari must be quit
  (⌘Q) first**: with Safari already open the session times out; it opens its own automation window and closes it
  after the run. One-time setup (done 2026-12-15): Develop > Allow Remote Automation, `sudo safaridriver --enable`.
- `seed`: records put on the device before the app starts (short form; ids, `u`, `made` and task defaults are filled in).
- `clock`: a fake clock starting at that time (needed for `advance`). Without it the real time is used.
- `serviceWorker: true`: let the service worker install (needed for offline tests). Off by default.
- Also `timezone` (default America/New_York) and `storage` (extra localStorage keys).
- A step stops the device's run when it fails, because later steps usually depend on it.

## Safety (built in, do not remove)

- Every run uses **fresh browser contexts**: never the owner's browser, profile, account or data.
- **Every request to another site is blocked and listed** in the report (Supabase, Google, Claude, anything). So a run
  can never write to the owner's account, send a push to their phone, or spend Claude credits.
- Local runs switch sync off (the harness server answers `js/config.js` with `CLOUD = null`), so the app works purely
  on the device, in every browser including real Safari.
- `--live` runs are signed out, against the public site, with the same guard.
- Not covered on purpose (would touch real data): the owner's Mac helper, Apple Calendar/Reminders, Gmail, the
  owner's Shortcuts, real Web Push, the Claude function. See "Not covered yet" below.

## Conventions for extending the harness

- **Add an action** only when a person can do it and no existing action covers it. Put it in `ACTIONS` with a plain
  `does`, every parameter in `params`, and drive the real UI (taps, typing, drags), not internal functions. Checks
  set `check: true` and may read saved data (through `dev.evaluate`, so they work on every device). Add a `WD` entry
  for real Safari when it can work there. Then run `npm run harness:docs` and `npm test`.
- **Prefer what a person sees**: find elements by visible text or accessible label; use a CSS `selector` only when
  there is nothing visible to point at.
- **Name scenarios after the user journey** (`add-task.json`, `offline.json`), one journey per file, each starting from a
  fresh device. Keep them short; a new feature gets a new scenario rather than a longer old one.
- **Regression first:** when fixing a bug, write the scenario (or inline steps) that shows the bug failing, then fix it.
  Example: `--steps '[{"do":"open"},{"do":"quickAdd","text":"Stop by this store"},{"check":"record","where":{"k":"task","title":"Stop by this store"}}]'`
  fails today (issue 6.1 in docs/CODEBASE-REVIEW.md).
- When a screen is added or removed, update `ROUTES` in `harness/lib.mjs`.

## Cloud runs: real sync with the test account (started by the owner)

`npm run harness:cloud -- harness/scenarios/cloud-sync.json` runs scenarios marked `"cloud": true` against the **real
Supabase project**, signed in as the dedicated test account `planner-test@example.com` (made by the owner on
2026-12-15). Row-level security keeps it apart from the owner's data, and it is not on the Claude allowlist.

- The password lives only in the Keychain item "Daily Planner test account"; `harness/cloud.mjs` reads it and gets a
  fresh session for each device, refusing to go on if the session is for any other email.
- Only the Supabase project is reachable; Claude (`functions/v1/ai`) and push sending (`functions/v1/remind`) stay
  blocked, like every other outside site.
- `"together": true` opens all the scenario's devices at once; each step runs on the devices in its `only` list
  (default all). That is how a phone and a Mac sync to each other. `{run}` in step text becomes a per-run id, so a run
  only looks at its own records.
- `npm run harness:cloud-reset` marks every record of the test account deleted (the app's own way, through `push`).
- **Claude never starts cloud runs itself**, because they sign in with a password on the live project: it writes the
  scenario, asks the owner to run it (for example by typing `! npm run harness:cloud -- <scenario>` in Claude Code),
  then reads the report. Plain `npm run harness:all` skips cloud scenarios.

## Not covered yet

- Later: the iPhone simulator (needs Xcode), and real Web Push delivery (needs a public HTTPS catcher).

The older end-to-end test `tests/browser.cjs` (`npm run test:browser`) uses a fake Supabase backed by the real schema
in PGlite and covers sync between two devices. Prefer the harness for new user-facing checks.
