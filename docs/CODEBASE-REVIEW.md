# Daily Planner codebase review

Review of 2026-12-15. Five review agents read the code in five sections (data and sync; app shell and screens; planning logic; integrations; tests, deploy and docs). Their 85 findings were merged into 14 themes with numbered sub-issues, and three more agents checked each one against the code and scored it.

**Scores are 1 to 5.** Short-term and long-term reward: higher is better. Risk if not fixed: higher means more harm from leaving it. Risk from fixing: higher means the fix could break other things, so it needs extra care and a double review. Hours: a careful Claude Code session, including a real end-to-end test.

**Recommendation tiers:** For Sure, Right Now > For Sure, Soon > Probably, Soon > Probably, Later > Maybe, Later > Don't. *Right Now* = the next session; *Soon* = the next few weeks; *Later* = when that area is touched anyway (strangler-fig).

Sections: [Recommendations](#recommendations) · [All issues](#all-issues) · [Details](#details) · [Conventions and SSOT map](#conventions-and-ssot-map)

## Recommendations

**Done 2026-12-15:** 11.1 (CLAUDE.md and this file committed), 8.3 (`npm test` runs every `tests/*.test.js`), 8.4 (Playwright is a devDependency; `npm run test:browser`). Also found while doing that: `tests/browser.cjs` already fails on main at the note-folder step (line 164, folders became pages), so it has not been passing for a while.

### For Sure, Right Now (8)

| # | Issue | Hours | Double review | Do after | Why |
|---|---|---|---|---|---|
| 1.1 | Planner-made Apple Calendar events are deleted from Apple after about 31 days | 3 | yes |  | Ongoing silent data loss: every planner-made Apple Calendar event is deleted from Apple about a month after it happens; apple_linked already returns those records by id, so mac/index.ts can keep any record that has an apple_base entry instead of filtering it out by date. |
| 3.1 | Hebrew-date and yahrzeit repeats never ring from cloud reminders | 3 | yes |  | Yahrzeit and Hebrew-birthday reminders silently never ring after their first year; jewish.js depends on the browser store and a global, so the Hebrew matcher needs pulling into a small pure module the cloud job can import. |
| 4.1 | 'Move all to today' and evening review use raw t.date, not the model rules | 2 |  |  | 'Move all to today' moves a different set of tasks than the list shows (and misses Apple Reminders), which you see every evening; one shared model.js rule fixes it cheaply. |
| 6.1 | Quick add removes 'by' from titles even when no deadline follows | 1 |  |  | Checked: 'Stop by this store' is saved as 'Stop this store', and email tasks lose words the same way; quick, safe fix with tests. |
| 6.2 | A leading day name is taken as the date ('Shabbos dinner' becomes 'dinner') | 1.5 |  |  | Checked: 'Shabbos dinner' becomes a task called 'dinner' on Saturday, which you'll hit every week; small parser fix with tests. |
| 8.3 | Unit test list is hard-coded in package.json | 0.25 |  |  | A one-line change so any new test file actually runs; right now a new test file would be silently skipped and the tests would still pass. |
| 11.1 | CLAUDE.md is untracked and points to a missing docs/CODEBASE-REVIEW.md; no committed SSOT map or conventions | 1.5 |  |  | The instructions file every Claude session reads points to a map that does not exist and isn't saved in the repo, so committing both is a cheap, zero-risk step that makes every future change safer. |
| 12.1 | Unguarded Settings sub-route crashes render, and there is no error boundary | 1 |  |  | Any error in one screen currently freezes the whole app until reload; a small safety net that shows 'Something went wrong, back to Today' is cheap and prevents a stuck app. |

### For Sure, Soon (13)

| # | Issue | Hours | Double review | Do after | Why |
|---|---|---|---|---|---|
| 3.2 | Widget, morning digest and SQL ignore deadlines and use the old date meaning | 4 | yes |  | Deadline-only tasks never appear on the widget or in the morning summary and deadline tasks turn red wrongly; computing the day in widget_data/remind_items fixes installed widgets without reinstalling them. |
| 3.3 | Edge functions run hand-copied snapshots of js/ files with no check or version | 2.5 |  |  | Cloud copies are in step today, but any fix to repeats or Apple sync will not reach the cloud unless the right setup script is rerun; one deploy script with a build stamp prevents that and makes 3.1 and 3.2 safe to ship. |
| 4.2 | New tasks are built by several factories; the Tasks box drops estimates, deadline times and Reminders routing | 3 | yes |  | Typing a task in the Tasks box drops 'takes 2 hours', deadline times and the Apple Reminders routing that the Add sheet keeps; one shared task builder fixes it but changes the shape of every new task. |
| 5.1 | Multi-day timed planner events are busy for the wrong hours | 2 |  |  | Your own multi-day events (a trip or conference) only block 30 minutes on the first day and part of the middle days, so Replan can book work during them; a small shared day-splitting fix solves it. |
| 7.1 | App version typed by hand in index.html and sw.js; update check depends on attribute order | 3 | yes |  | The version number has to be typed in two files and has already been missed, which leaves phones on stale or old code; one source fixes that, but service-worker changes need careful review. |
| 7.2 | No CI or pre-push gate; a push to main deploys even with failing tests | 2 |  | 8.3 | Nothing stops a push with failing tests from going live on your phone; a test check before deploy is cheap insurance (switching Pages to deploy through Actions needs your OK). |
| 7.3 | sw.js FILES is a hand-kept copy of the module graph with no test | 1.5 |  | 8.3 | New code files get added often, and forgetting one in the offline list breaks the app offline; a test that adds nothing to the app itself catches it automatically. |
| 7.4 | Rolling back with git revert moves the version backwards, so clients ignore the fix | 0.25 |  |  | Undoing a bad update also rolls the version number back, so phones never pick up the fix; one written rule ('roll back, then bump the version forward') prevents it. Write it into the 7.5 release steps. |
| 7.5 | No documented release steps, deploy confirmation or changelog | 0.75 |  | 7.1 | Writing down the release steps (bump, test, push, check the live version, rollback) is quick and makes 'pushed' the same as 'live on the phone'. |
| 8.1 | Browser test's offline step loads the real production config and Supabase bundle | 1 |  |  | One step of the browser test runs against your real cloud settings instead of the fake one; harmless today, but a small test-only fix keeps tests from ever touching your real account. |
| 8.4 | Browser test is not in npm scripts and needs Playwright from another project | 1.5 |  |  | The most important test (two devices syncing, offline, auto-update) relies on a tool borrowed from another project; making it a normal command means it actually gets run before each push. |
| 11.2 | README is weeks out of date: wrong Mac helper description, missing features, number keys reach only 3 tabs | 1 |  |  | The README describes the Mac helper wrongly and keyboard keys 4 and 5 do nothing; a quick rewrite and one-line key fix make it accurate. |
| 14.1 | js/ mixes browser modules with code shared by Edge Functions, unmarked | 0.5 |  |  | A one-line warning at the top of the files the cloud functions also run prevents a future edit from quietly breaking push reminders or Apple sync. |

### Probably, Soon (13)

| # | Issue | Hours | Double review | Do after | Why |
|---|---|---|---|---|---|
| 1.3 | Pull cursor from one global sequence can skip rows for good | 4 | yes |  | A device can quietly miss an Apple or email change that lands while it is syncing, and with the Mac writing every minute that race will happen now and then; a small re-read overlap fixes it but it changes the core sync loop, so it needs careful review. |
| 1.6 | Several open tabs overwrite each other's outbox (planner.dirty) | 1.5 |  |  | With two planner tabs open on the Mac, an unsynced edit in one can be forgotten if it closes offline; the fix is a one-line merge of the outbox and low risk. |
| 2.1 | HTML is built from template strings with manual esc(), and inputs include untrusted email text | 4 |  |  | No hole exists today, but every primary-inbox email becomes a task title, so one forgotten escape would let a stranger's email inject buttons; add the auto-escaping helper and a payload test, then convert screens as they are touched. |
| 5.2 | A zero-length event blocks the rest of the day | 1 |  |  | A calendar event with the same start and end time wrongly blocks the rest of the day for planning; rare, but a one-line fix (do it alongside 5.4 so only one copy needs changing). |
| 5.4 | Busy/conflict time computed twice with different rules and default lengths | 2 |  |  | Claude's suggestions use a separate, looser clash check, so they can land on davening or other routine blocks without a warning; pointing them at the main busy-time check removes the duplicate. |
| 8.2 | No parity tests where the same rule is written in SQL and JS; fake Supabase fails silently | 4 |  |  | Several sync rules are written twice (cloud and app) with no test that they agree; best added together with the theme 1 sync fixes (1.4, 1.5, 1.9) so each fix gets its proof. |
| 8.5 | Weak or vacuous checks in the browser test | 2 |  | 8.4 | Some browser-test checks can't fail (a slowdown is only printed) and fixed waits cause random failures; tightening them makes the test trustworthy. |
| 10.1 | Installed helper versions are unknown, so needed upgrades cannot be detected | 3 |  |  | Today you can't tell if the Mac, Gmail or widget helper is running an old copy, so a helper fix may silently never reach you; a version stamp plus an 'update available' line in Settings fixes that. |
| 11.3 | No install/upgrade/remove docs for helpers or a 'changed X, run Y' deploy matrix | 1.5 |  | 10.1 | A short page on installing, updating and removing each helper (and fixing two stale on-screen texts, like 'email tasks go to Inbox') saves guesswork next time a helper needs reinstalling. |
| 11.4 | OVERHAUL.md mixes audit, decisions and progress log, and nav comments describe three generations | 1 |  | 11.1 | Old notes and comments still describe tabs that no longer exist; folding the lasting decisions into the main codebase doc keeps future sessions from following outdated guidance. |
| 12.8 | Leftovers of the removed Plan tab: dead writes, dead selector, misnamed view file | 0.5 |  |  | Leftover code from the removed Plan tab is a five-minute safe delete that removes confusion for future sessions. |
| 13.2 | Theme and color values duplicated across JS, CSS, HTML and manifest; some stale | 1.5 |  |  | The custom color picker still opens on the old coral color and button contrast is measured against a hard-coded card color; a small fix makes custom colors behave correctly. |
| 13.3 | Dead CSS rules and variables that are never set | 1 |  |  | Deleting unused styles is low-risk tidying that makes the later stylesheet clean-up easier; check with a screenshot pass. |

### Probably, Later (21)

| # | Issue | Hours | Double review | Do after | Why |
|---|---|---|---|---|---|
| 1.2 | Signing in to a second account uploads the first account's data into it | 1.5 |  |  | Real, but it only bites if you sign in with a different Google account on the same device, which a one-person planner rarely does; the quick guard is small, so do it when next touching sign-in. |
| 1.4 | Client and server pick different winners when u is equal | 2.5 | yes |  | Devices can disagree for good on a record, but only when two changes carry the exact same millisecond, which is rare; worth a single shared tie rule and a test the next time sync is opened up. |
| 1.5 | Server silently drops records it rejects and the client marks them synced | 3 | yes |  | A note over 200 KB would silently never sync, but files are stored separately so records that big are unlikely; fix it together with other sync work. |
| 1.9 | Tombstones have no single definition (del: 1 vs del: true, three SQL tests) | 2 |  |  | Nothing is wrong today because deleted records happen to have no date, but the widget's 'deleted' check is wrong; fix it when 3.2 changes those same SQL functions. |
| 2.2 | Mail and widget keys cannot be listed or revoked; removing the Mac helper leaves its key live | 4 |  | 2.4 | Old widget and email keys cannot be turned off from the app, which only matters if one leaks; build the 'Connected helpers' list once keys live in one table. |
| 3.4 | 'Which events sync to Apple Calendar' is decided in four drifting places | 3 | yes | 1.1, 3.3 | The 'which events go to Apple' rule in four places is what caused 1.1; share it from applesync.js after 1.1 is fixed. |
| 3.5 | Widget carries its own hand-copied repeat rules | 4 |  | 3.1, 3.2, 3.3 | Hebrew-date events never show on the widget and its repeat rules never get fixes; best solved by having the server send ready-made occurrences once 3.1 to 3.3 are done. |
| 4.3 | Task kind and day are re-decided outside model.js | 6 |  | 4.1, 4.2 | The remaining raw-date checks should switch to model.js one file at a time whenever each file is touched. |
| 5.5 | Date/time/duration helpers copied across files; one copy shows a UTC date | 2.5 |  |  | Copies of small date helpers make durations read differently on different screens, and the Settings 'On since' date can be a day off; tidy each copy up when that file is next touched (the one-line Settings fix can be done any time). |
| 6.3 | Quick add cannot express events past midnight and clamps ends to 23:59 | 2.5 |  | 6.1, 6.2 | Checked: 'Party 10pm-1am' isn't understood, and a late event gets cut off at 11:59 PM; worth fixing, but the shared add-minutes helper feeds the calendar export too, so do it carefully. |
| 7.6 | Vendor bundles have no recorded version or update procedure | 0.5 |  |  | A short note on where the two bundled libraries came from; only matters the day one needs updating. |
| 8.6 | tests/browser.cjs is one 660-line order-dependent script | 6 |  | 8.4 | The browser test is one long script where the first failure hides everything after it; split it a piece at a time as features are touched. |
| 8.7 | Test files are grab bags not mapped to modules | 2 |  | 8.3 | Put new tests in a file named after the code they test and move old ones over when that code is touched; it only makes tests easier to find. |
| 9.1 | Settings defaults are scattered, and setSettings freezes them into the synced record | 5 | yes | 3.3 | Default settings live in five places, and the first time you save a setting the defaults are stored for good, so later default changes never reach you; it touches the synced settings record, so do it carefully when next changing settings. |
| 9.2 | Record id prefixes (j:, plan:, wrap:, tf:, h:, mail:, r:) are inline string literals | 3 | yes |  | Record names like the journal's are typed by hand in many places, and one typo would quietly create a duplicate; worth gathering into one helper when touching journals or rituals, but changing an id format would cause duplicates. |
| 10.2 | mac/index.ts mixes auth, policy, merge orchestration and protocol in one handler | 2.5 | yes | 1.1 | Tidying the Apple-sync cloud function makes later changes safer, but it changes nothing you see and touches the Apple sync path, so do it when that code is next opened. |
| 12.2 | Event row markup written three times; Today extracts a row by splitting HTML | 1.5 |  |  | Event rows are written in three places and one is found by cutting up HTML; worth unifying the next time event rows are changed, not urgent on its own. |
| 12.3 | Action registries are closed literals in app.js; SUBMIT/CHANGE/LIVE are unguarded | 4 | yes | 12.1 | Letting each screen register its own buttons would make new features easier, but it rewires every tap in the app, so do it gradually when touching those screens (the small Object.hasOwn guard can go in with 12.1). |
| 12.5 | Screens and navigation defined in seven places | 3 |  |  | Each screen's name and link is listed in seven places, so adding a screen risks a wrong highlight; one route list fixes that, best done next time a screen is added. |
| 13.1 | style.css is 1,133 lines of override layers; the last layer breaks the stated design rule | 8 |  | 13.3 | The stylesheet is a pile of redesign layers (the last one brings back the button glow the redesign removed); a one-line glow fix can go in now, but the full clean-up should be done screen by screen with screenshots. |
| 14.2 | Pure planning rules are tangled with sheets, HTML and store writes, and lack unit tests | 6 | yes | 5.1, 5.2, 5.3 | Separating free-time and planning rules from the screens would let them be tested, which would have caught past bugs; do it piece by piece when fixing those rules. |

### Maybe, Later (17)

| # | Issue | Hours | Double review | Do after | Why |
|---|---|---|---|---|---|
| 1.7 | Last-writer-wins compares timestamps from different clocks | 3 | yes | 1.4 | Phone and Mac set their clocks automatically, so a skewed clock is unlikely; write the rule down now, but changing how timestamps work touches every record and is not worth it yet. |
| 1.8 | Two Macs share one key and one state, causing duplicate creates | 0.5 |  | 2.4 | Only matters with a second Mac; adding a 'one Mac only' line to Settings is enough for now, and real multi-Mac support should wait for the shared key table. |
| 2.3 | Claude daily limit can be exceeded and the health check is not rate-limited | 1.5 |  |  | The daily Claude cap can be slipped past by simultaneous requests, but only your own signed-in account can call it, so the cost risk is small. |
| 2.4 | Helper key scheme implemented five times over three differently shaped tables | 7 | yes | 3.3 | Three helper-key tables make every key change five edits, but they work; merging them touches the Mac, Gmail and widget logins at once, so only do it if multi-Mac or key management becomes wanted. |
| 2.5 | Project ref, URLs and Keychain names hard-coded in many places; CLI state committed | 1.5 |  |  | Hard-coded project ids only hurt if the project ever moves; untracking supabase/.temp is a two-minute tidy-up that can ride along with 3.3. |
| 5.3 | No single time-zone policy: device, location and owner zones are mixed | 4 | yes | 5.5 | Only goes wrong when your phone's time zone differs from your saved location (travel), and changing time rules is risky, so leave it until you work on time zones. |
| 6.4 | Parser rules are an implicit, order-dependent take() chain | 3 |  | 6.1, 6.2, 6.3 | Rearranges how the quick-add rules are organised without changing what they do; only worth it if the parser keeps growing, and after the bug fixes have tests behind them. |
| 9.3 | No registry of record kinds; adding a kind needs edits across JS, SQL and TS | 10 | yes | 9.2, 4.2 | A single list of record types would make new features easier, but it is a big change across app, database and cloud code; only grow it bit by bit when adding a new kind. |
| 9.4 | store.js mixes storage, migration, domain rules, settings and backup format | 5 | yes | 9.1 | The storage file does too many jobs, but splitting it touches the core of how everything is saved, for no visible gain; move pieces out only when working on them. |
| 9.5 | sync.js is hardwired to the Apple feed and helper key minting | 5 | yes | 1.2, 1.6, 1.8, 2.4 | The sync code has Apple-specific parts baked in; only worth reorganising when adding another calendar source, and after the sync bugs in theme 1 are fixed. |
| 9.6 | schema.sql is one rerun file with migrations bolted on far from table definitions | 2 | yes |  | The database setup file is hard to read because later changes are tacked onto the end; tidy each table when it is next changed, since rerunning it against the live database needs your OK. |
| 10.3 | No common integration contract; each helper has its own auth, status and linking | 12 | yes | 10.1, 10.2 | A shared plug-in system for helpers only pays off if you add Google Calendar or Todoist, and it rewires keys and sync for every helper, so wait until a fourth integration is actually wanted. |
| 12.4 | app.js is a 972-line god module with about 15 concerns | 10 | yes | 12.3, 12.5 | Splitting the 970-line main file is a big tidy-up you won't notice; peel one piece off only when a feature already touches it. |
| 12.6 | editors.js mixes forms, factories, domain ops, shared row renderers and export; views import from views | 3 |  |  | Moving shared pieces out of the editors file is pure housekeeping; do it bit by bit when editing those pieces. |
| 12.7 | View state is module-level objects mutated from app.js; some renders have side effects | 5 | yes | 12.3 | Screens sharing state with the main file can cause odd redraw quirks, but fixing it broadly is risky and invisible; improve each screen only when you work on it. |
| 14.3 | No extension points for calendar sources or busy-time contributors | 5 | yes | 14.2 | A plug-in list for calendar sources only matters if you add Google Calendar or a calendar feed; wait until then. |
| 14.4 | Overloaded and historical names: kind, push, routine, reminders, apple, emoji, feed_keys, file names | 3 |  | 11.1 | Confusing names should go in a glossary in the codebase doc now (part of 11.1); actual renames only when a file is touched anyway. |

## All issues

### 1. Sync correctness and data integrity

Bugs in the sync engine and Apple sync that silently lose, skip, leak or duplicate user data.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1.1 | Planner-made Apple Calendar events are deleted from Apple after about 31 days | BUG | 4 | 3 | 5 | 3 | 3 | S | For Sure, Right Now | yes |  |
| 1.2 | Signing in to a second account uploads the first account's data into it | BUG | 1 | 2 | 2 | 2 | 1.5 | S | Probably, Later |  |  |
| 1.3 | Pull cursor from one global sequence can skip rows for good | BUG | 2 | 4 | 3 | 4 | 4 | M | Probably, Soon | yes |  |
| 1.4 | Client and server pick different winners when u is equal | BUG, A | 1 | 3 | 2 | 3 | 2.5 | S | Probably, Later | yes |  |
| 1.5 | Server silently drops records it rejects and the client marks them synced | BUG, A | 1 | 3 | 2 | 3 | 3 | S | Probably, Later | yes |  |
| 1.6 | Several open tabs overwrite each other's outbox (planner.dirty) | BUG | 2 | 2 | 2 | 2 | 1.5 | S | Probably, Soon |  |  |
| 1.7 | Last-writer-wins compares timestamps from different clocks | BUG, E | 1 | 3 | 2 | 4 | 3 | S | Maybe, Later | yes | 1.4 |
| 1.8 | Two Macs share one key and one state, causing duplicate creates | BUG | 1 | 2 | 1 | 3 | 0.5 | S | Maybe, Later |  | 2.4 |
| 1.9 | Tombstones have no single definition (del: 1 vs del: true, three SQL tests) | BUG (latent), A | 1 | 3 | 2 | 2 | 2 | S | Probably, Later |  |  |

### 2. Security and helper keys

Untrusted text rendered via hand-escaped templates, helper keys that cannot be revoked, and cost and config guards that are weaker than they look.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2.1 | HTML is built from template strings with manual esc(), and inputs include untrusted email text | SECURITY, E, B | 1 | 4 | 3 | 2 | 4 | M | Probably, Soon |  |  |
| 2.2 | Mail and widget keys cannot be listed or revoked; removing the Mac helper leaves its key live | SECURITY, E | 1 | 3 | 2 | 2 | 4 | M | Probably, Later |  | 2.4 |
| 2.3 | Claude daily limit can be exceeded and the health check is not rate-limited | BUG, SECURITY | 1 | 1 | 1 | 2 | 1.5 | S | Maybe, Later |  |  |
| 2.4 | Helper key scheme implemented five times over three differently shaped tables | A, D | 1 | 4 | 2 | 4 | 7 | M | Maybe, Later | yes | 3.3 |
| 2.5 | Project ref, URLs and Keychain names hard-coded in many places; CLI state committed | A, E | 1 | 3 | 1 | 2 | 1.5 | S | Maybe, Later |  |  |

### 3. App rules copied into the cloud, SQL and the widget

Domain rules are re-implemented or hand-copied outside the JS SSOT, so cloud reminders, the widget and the Mac sync silently disagree with the app.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 3.1 | Hebrew-date and yahrzeit repeats never ring from cloud reminders | BUG, A, B | 4 | 3 | 5 | 3 | 3 | M | For Sure, Right Now | yes |  |
| 3.2 | Widget, morning digest and SQL ignore deadlines and use the old date meaning | BUG, A | 4 | 4 | 4 | 3 | 4 | M | For Sure, Soon | yes |  |
| 3.3 | Edge functions run hand-copied snapshots of js/ files with no check or version | A, E | 2 | 5 | 4 | 1 | 2.5 | S | For Sure, Soon |  |  |
| 3.4 | 'Which events sync to Apple Calendar' is decided in four drifting places | A | 1 | 4 | 2 | 3 | 3 | S | Probably, Later | yes | 1.1, 3.3 |
| 3.5 | Widget carries its own hand-copied repeat rules | A, BUG | 2 | 3 | 2 | 2 | 4 | M | Probably, Later |  | 3.1, 3.2, 3.3 |

### 4. Task kind and day rules (model.js SSOT)

Callers still decide a task's day, kind and shape themselves instead of using model.js, and already disagree.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 4.1 | 'Move all to today' and evening review use raw t.date, not the model rules | BUG, A | 3 | 3 | 3 | 2 | 2 | S | For Sure, Right Now |  |  |
| 4.2 | New tasks are built by several factories; the Tasks box drops estimates, deadline times and Reminders routing | BUG, A | 3 | 4 | 3 | 3 | 3 | S | For Sure, Soon | yes |  |
| 4.3 | Task kind and day are re-decided outside model.js | A, D | 1 | 4 | 2 | 3 | 6 | M | Probably, Later |  | 4.1, 4.2 |

### 5. Busy time, time zones and date helpers

Free/busy time is computed with inconsistent rules, clocks and duplicated helpers, giving wrong schedules and dates.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 5.1 | Multi-day timed planner events are busy for the wrong hours | BUG, A | 3 | 2 | 3 | 2 | 2 | S | For Sure, Soon |  |  |
| 5.2 | A zero-length event blocks the rest of the day | BUG, A | 2 | 1 | 2 | 1 | 1 | S | Probably, Soon |  |  |
| 5.3 | No single time-zone policy: device, location and owner zones are mixed | BUG, E | 1 | 3 | 2 | 4 | 4 | M | Maybe, Later | yes | 5.5 |
| 5.4 | Busy/conflict time computed twice with different rules and default lengths | A | 2 | 3 | 2 | 2 | 2 | S | Probably, Soon |  |  |
| 5.5 | Date/time/duration helpers copied across files; one copy shows a UTC date | A, BUG | 1 | 3 | 1 | 2 | 2.5 | S | Probably, Later |  |  |

### 6. Quick-add parser

The quick-add grammar corrupts titles and cannot express late events; its rule order is implicit.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 6.1 | Quick add removes 'by' from titles even when no deadline follows | BUG | 4 | 2 | 3 | 1 | 1 | S | For Sure, Right Now |  |  |
| 6.2 | A leading day name is taken as the date ('Shabbos dinner' becomes 'dinner') | BUG | 4 | 2 | 3 | 2 | 1.5 | S | For Sure, Right Now |  |  |
| 6.3 | Quick add cannot express events past midnight and clamps ends to 23:59 | BUG | 2 | 1 | 2 | 3 | 2.5 | S | Probably, Later |  | 6.1, 6.2 |
| 6.4 | Parser rules are an implicit, order-dependent take() chain | C | 1 | 3 | 1 | 3 | 3 | M | Maybe, Later |  | 6.1, 6.2, 6.3 |

### 7. Release, versioning and deploy

Releases rely on hand-synced version strings and file lists, with no gate, rollback procedure or deploy confirmation.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 7.1 | App version typed by hand in index.html and sw.js; update check depends on attribute order | A, E, BUG | 2 | 4 | 3 | 4 | 3 | S | For Sure, Soon | yes |  |
| 7.2 | No CI or pre-push gate; a push to main deploys even with failing tests | E, BUG, C | 1 | 4 | 3 | 2 | 2 | M | For Sure, Soon |  | 8.3 |
| 7.3 | sw.js FILES is a hand-kept copy of the module graph with no test | A, C, E | 1 | 3 | 3 | 1 | 1.5 | S | For Sure, Soon |  | 8.3 |
| 7.4 | Rolling back with git revert moves the version backwards, so clients ignore the fix | BUG, E | 1 | 2 | 2 | 1 | 0.25 | S | For Sure, Soon |  |  |
| 7.5 | No documented release steps, deploy confirmation or changelog | E | 1 | 3 | 2 | 1 | 0.75 | S | For Sure, Soon |  | 7.1 |
| 7.6 | Vendor bundles have no recorded version or update procedure | E, A | 1 | 2 | 1 | 1 | 0.5 | S | Probably, Later |  |  |

### 8. Test infrastructure

The highest-risk rules lack parity tests and the test setup has holes: hard-coded lists, an external Playwright, a monolithic e2e script and weak assertions.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 8.1 | Browser test's offline step loads the real production config and Supabase bundle | BUG | 1 | 2 | 2 | 1 | 1 | S | For Sure, Soon |  |  |
| 8.2 | No parity tests where the same rule is written in SQL and JS; fake Supabase fails silently | E, D | 1 | 4 | 3 | 2 | 4 | S | Probably, Soon |  |  |
| 8.3 | Unit test list is hard-coded in package.json | A, C | 1 | 3 | 2 | 1 | 0.25 | S | For Sure, Right Now |  |  |
| 8.4 | Browser test is not in npm scripts and needs Playwright from another project | A, C, E | 1 | 4 | 3 | 1 | 1.5 | S | For Sure, Soon |  |  |
| 8.5 | Weak or vacuous checks in the browser test | BUG | 1 | 2 | 2 | 1 | 2 | S | Probably, Soon |  | 8.4 |
| 8.6 | tests/browser.cjs is one 660-line order-dependent script | B, C | 1 | 4 | 2 | 2 | 6 | L | Probably, Later |  | 8.4 |
| 8.7 | Test files are grab bags not mapped to modules | B, D | 1 | 2 | 1 | 1 | 2 | M | Probably, Later |  | 8.3 |

### 9. Data layer structure: settings, kinds, store, sync, schema

Settings, record kinds, ids and integration hooks have no registry, and store.js/sync.js/schema.sql mix concerns.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 9.1 | Settings defaults are scattered, and setSettings freezes them into the synced record | A, BUG | 1 | 4 | 2 | 4 | 5 | M | Probably, Later | yes | 3.3 |
| 9.2 | Record id prefixes (j:, plan:, wrap:, tf:, h:, mail:, r:) are inline string literals | A, D | 1 | 3 | 2 | 3 | 3 | S | Probably, Later | yes |  |
| 9.3 | No registry of record kinds; adding a kind needs edits across JS, SQL and TS | C, A, E | 1 | 4 | 2 | 4 | 10 | L | Maybe, Later | yes | 9.2, 4.2 |
| 9.4 | store.js mixes storage, migration, domain rules, settings and backup format | B, C | 1 | 3 | 1 | 4 | 5 | M | Maybe, Later | yes | 9.1 |
| 9.5 | sync.js is hardwired to the Apple feed and helper key minting | B, C | 1 | 3 | 1 | 4 | 5 | M | Maybe, Later | yes | 1.2, 1.6, 1.8, 2.4 |
| 9.6 | schema.sql is one rerun file with migrations bolted on far from table definitions | D, E | 1 | 3 | 1 | 3 | 2 | S | Maybe, Later | yes |  |

### 10. Integrations contract and helper lifecycle

Each helper (Mac, Gmail, widget, Claude) invents its own protocol, and installed helper versions are invisible.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 10.1 | Installed helper versions are unknown, so needed upgrades cannot be detected | E, C | 2 | 4 | 3 | 2 | 3 | M | Probably, Soon |  |  |
| 10.2 | mac/index.ts mixes auth, policy, merge orchestration and protocol in one handler | B, A | 1 | 3 | 2 | 3 | 2.5 | S | Probably, Later | yes | 1.1 |
| 10.3 | No common integration contract; each helper has its own auth, status and linking | C, D | 1 | 4 | 2 | 4 | 12 | L | Maybe, Later | yes | 10.1, 10.2 |

### 11. Documentation and SSOT map

The conventions doc CLAUDE.md points to is missing, and README, OVERHAUL and comments describe old behaviour.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 11.1 | CLAUDE.md is untracked and points to a missing docs/CODEBASE-REVIEW.md; no committed SSOT map or conventions | E, A | 2 | 5 | 3 | 1 | 1.5 | S | For Sure, Right Now |  |  |
| 11.2 | README is weeks out of date: wrong Mac helper description, missing features, number keys reach only 3 tabs | E, BUG | 2 | 2 | 2 | 1 | 1 | S | For Sure, Soon |  |  |
| 11.3 | No install/upgrade/remove docs for helpers or a 'changed X, run Y' deploy matrix | E | 2 | 3 | 2 | 1 | 1.5 | S | Probably, Soon |  | 10.1 |
| 11.4 | OVERHAUL.md mixes audit, decisions and progress log, and nav comments describe three generations | B, E | 1 | 3 | 1 | 1 | 1 | S | Probably, Soon |  | 11.1 |

### 12. App shell modularity

app.js, editors.js and the views share state and responsibilities, so every feature edits app.js and one view error can freeze the shell.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 12.1 | Unguarded Settings sub-route crashes render, and there is no error boundary | BUG, C | 2 | 3 | 3 | 1 | 1 | S | For Sure, Right Now |  |  |
| 12.2 | Event row markup written three times; Today extracts a row by splitting HTML | A, BUG (latent) | 1 | 2 | 2 | 2 | 1.5 | S | Probably, Later |  |  |
| 12.3 | Action registries are closed literals in app.js; SUBMIT/CHANGE/LIVE are unguarded | C, E, BUG | 1 | 4 | 2 | 3 | 4 | M | Probably, Later | yes | 12.1 |
| 12.4 | app.js is a 972-line god module with about 15 concerns | B, C | 1 | 4 | 2 | 3 | 10 | L | Maybe, Later | yes | 12.3, 12.5 |
| 12.5 | Screens and navigation defined in seven places | A, C | 1 | 3 | 2 | 2 | 3 | M | Probably, Later |  |  |
| 12.6 | editors.js mixes forms, factories, domain ops, shared row renderers and export; views import from views | B, D | 1 | 3 | 1 | 2 | 3 | M | Maybe, Later |  |  |
| 12.7 | View state is module-level objects mutated from app.js; some renders have side effects | B | 1 | 3 | 2 | 3 | 5 | M | Maybe, Later | yes | 12.3 |
| 12.8 | Leftovers of the removed Plan tab: dead writes, dead selector, misnamed view file | D, E, A | 1 | 2 | 1 | 1 | 0.5 | S | Probably, Soon |  |  |

### 13. CSS and theming

style.css is a stack of dated override layers with dead rules, and theme values are copied across JS, CSS, HTML and the manifest.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 13.1 | style.css is 1,133 lines of override layers; the last layer breaks the stated design rule | A, E, BUG (visual) | 2 | 4 | 2 | 3 | 8 | L | Probably, Later |  | 13.3 |
| 13.2 | Theme and color values duplicated across JS, CSS, HTML and manifest; some stale | A, E | 2 | 2 | 2 | 2 | 1.5 | S | Probably, Soon |  |  |
| 13.3 | Dead CSS rules and variables that are never set | A, D | 1 | 2 | 1 | 1 | 1 | S | Probably, Soon |  |  |

### 14. Module boundaries, naming and extension points

Pure rules are tangled with UI, shared runtime-neutral files are unmarked, sources are hard-coded, and names reflect history rather than meaning.

| # | Issue | Cat. | Short-term reward | Long-term reward | Risk if not fixed | Risk from fixing | Hours | Size | Recommendation | Double review | Do after |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 14.1 | js/ mixes browser modules with code shared by Edge Functions, unmarked | D | 1 | 3 | 2 | 1 | 0.5 | S | For Sure, Soon |  |  |
| 14.2 | Pure planning rules are tangled with sheets, HTML and store writes, and lack unit tests | B | 1 | 4 | 2 | 3 | 6 | M | Probably, Later | yes | 5.1, 5.2, 5.3 |
| 14.3 | No extension points for calendar sources or busy-time contributors | C | 1 | 3 | 1 | 3 | 5 | M | Maybe, Later | yes | 14.2 |
| 14.4 | Overloaded and historical names: kind, push, routine, reminders, apple, emoji, feed_keys, file names | D | 1 | 3 | 1 | 2 | 3 | M | Maybe, Later |  | 11.1 |

## Details

### 1. Sync correctness and data integrity

**1.1 Planner-made Apple Calendar events are deleted from Apple after about 31 days** (I1; confirmed)

- Where: supabase/functions/mac/index.ts:78-80; mac/main.swift:165-166; js/applesync.js:79-81, 93-96
- Problem: The helper reports planner events in a -31..+366 day local window, but the function only loads records in a -30..+365 day UTC window. For an event just outside the function's window, reconcile finds no record, synthesizes {del:1} from apple_base and sends a delete op, so every Focus Block and acal event disappears from Apple Calendar about a month after it happened.
- Fix: In reconcile, only treat a record as deleted when an explicit tombstone came back (pass a deleted-id set from apple_linked); never infer deletion from 'not in loaded set'. Have the helper send its window and the function use it; add a regression test at the window edge.
- Recommendation: For Sure, Right Now. Ongoing silent data loss: every planner-made Apple Calendar event is deleted from Apple about a month after it happens; apple_linked already returns those records by id, so mac/index.ts can keep any record that has an apple_base entry instead of filtering it out by date.

**1.2 Signing in to a second account uploads the first account's data into it** (D16; confirmed)

- Where: js/sync.js:29-36 (owner change marks everything dirty); js/sync.js:117-121 (signOut clears nothing)
- Problem: When the signed-in owner changes, every local record (the previous account's tasks, notes, journal) is marked dirty and pushed to the new account without asking. On a shared device or with two Google accounts, B silently gets a full copy of A's data on all of B's devices.
- Fix: Only auto-upload when owner was never set; if it was set and differs, ask, otherwise clear planner.data, sv and dirty before pulling.
- Recommendation: Probably, Later. Real, but it only bites if you sign in with a different Google account on the same device, which a one-person planner rarely does; the quick guard is small, so do it when next touching sign-in.

**1.3 Pull cursor from one global sequence can skip rows for good** (D1; confirmed)

- Where: supabase/schema.sql:13, 29, 129, 267, 274, 278 (nextval('records_sv')); js/sync.js:78-86 (.gt('sv', sv) then set cursor to max)
- Problem: sv is taken at write time but rows become visible at commit, so a transaction with a lower sv (e.g. apple_patch looping up to 2000 rows, or add_mail) can commit after a pull already advanced the cursor past it. That device never fetches the row until it changes again.
- Fix: Pull with a lag window (sv > cursor - N, or only advance the cursor past rows older than a few seconds via a changed_at column); longer term stamp sv safely relative to snapshot xmin. Add a PGlite test with two interleaved transactions.
- Recommendation: Probably, Soon. A device can quietly miss an Apple or email change that lands while it is syncing, and with the Mac writing every minute that race will happen now and then; a small re-read overlap fixes it but it changes the core sync loop, so it needs careful review.

**1.4 Client and server pick different winners when u is equal** (D2; confirmed)

- Where: js/merge.js:5-6, 14 (stable(a) >= stable(b)); supabase/schema.sql:34 (excluded.body::text > records.body::text)
- Problem: Newest-wins exists twice with tie-breaks that order JSON differently (verified with PGlite). On a tie the client clears dirty while the server keeps the other body without bumping sv, so devices disagree permanently.
- Fix: Choose one canonical tie-break both sides can compute (e.g. md5 of canonical text, or u plus a writer id), document it in merge.js as the SSOT, and add a parity fuzz test against the SQL where clause.
- Recommendation: Probably, Later. Devices can disagree for good on a record, but only when two changes carry the exact same millisecond, which is rare; worth a single shared tie rule and a test the next time sync is opened up.

**1.5 Server silently drops records it rejects and the client marks them synced** (D3; confirmed)

- Where: supabase/schema.sql:31-32 (id length, size < 200000 filters); js/merge.js:8 (valid has no limits); js/sync.js:72-73 (push count ignored); js/store.js:50-55
- Problem: Validity is defined differently in SQL and JS, and push skips bad rows while syncNow ignores the returned count and clears dirty. A note over 200 KB, an id over 100 chars or a put without k stays on one device forever with no error.
- Fix: Move valid with MAX_BYTES/MAX_ID into one JS module used by store.write and before push; have push return rejected ids (like apple_patch) and keep them dirty with a visible error.
- Recommendation: Probably, Later. A note over 200 KB would silently never sync, but files are stored separately so records that big are unlikely; fix it together with other sync work.

**1.6 Several open tabs overwrite each other's outbox (planner.dirty)** (D4; confirmed)

- Where: js/sync.js:12-14 (dirty read once, whole Set written); js/store.js:95-98 (storage listener never marks absorbed records dirty)
- Problem: Each tab writes its whole in-memory dirty Set, so tab B's save drops tab A's unsynced ids from disk. If A closes before syncing (e.g. offline), its edit is never pushed.
- Fix: Re-read and union planner.dirty in saveDirty; optionally use a BroadcastChannel or Web Lock so only one tab syncs.
- Recommendation: Probably, Soon. With two planner tabs open on the Mac, an unsynced edit in one can be forgotten if it closes offline; the fix is a one-line merge of the outbox and low risk.

**1.7 Last-writer-wins compares timestamps from different clocks** (D15; confirmed)

- Where: js/store.js:53 (device clock); supabase/schema.sql:260, 268, 274, 278 (apple_patch server clock); :125-126 (add_mail uses email time); js/merge.js:1-2
- Problem: u is compared across devices, the server and email timestamps as if they shared a clock. A device with a fast clock wins every conflict, including over later Apple patches; this is the root of the known 'sync can lose an edit' item and is undocumented.
- Fix: Document the rule in merge.js; have push clamp u to now + 5 min server-side and the client adopt the server's u on pull. Longer term, a hybrid logical clock.
- Recommendation: Maybe, Later. Phone and Mac set their clocks automatically, so a skewed clock is unlikely; write the rule down now, but changing how timestamps work touches every record and is not worth it yet.

**1.8 Two Macs share one key and one state, causing duplicate creates** (I16; confirmed)

- Where: supabase/schema.sql:54-57 (feed_keys PK user_id); js/sync.js:131; supabase/functions/mac/index.ts:36-40; mac/main.swift:136-141, 283, 302
- Problem: Only one Mac key per account exists; a key for a second Mac silently revokes the first, and two Macs sharing a key overwrite each other's feed and both apply the same create ops, duplicating reminders and events in Apple.
- Fix: Now: document 'one Mac only' in Settings and README. Later (with 2.4/10.3): one key per device and have the function send ops only to the most recently seen Mac.
- Recommendation: Maybe, Later. Only matters with a second Mac; adding a 'one Mac only' line to Settings is enough for now, and real multi-Mac support should wait for the shared key table.

**1.9 Tombstones have no single definition (del: 1 vs del: true, three SQL tests)** (D7, I9; confirmed)

- Where: js/store.js:68 (del:1); supabase/schema.sql:160, 163 (is distinct from 'true'), 213, 269, 275-280, 296; js/applesync.js:157; tests/db.test.js:52, 122
- Problem: The app writes del:1 but widget_data only treats 'true' as deleted; real tombstones are excluded only because they lack a date. Tests push del:true, which the app never writes, so a future tombstone that keeps fields would show deleted items on the widget undetected.
- Fix: Define tombstone() in merge.js and one SQL is_live(body) helper used by every RPC; make test fixtures use del:1.
- Recommendation: Probably, Later. Nothing is wrong today because deleted records happen to have no date, but the widget's 'deleted' check is wrong; fix it when 3.2 changes those same SQL functions.

### 2. Security and helper keys

**2.1 HTML is built from template strings with manual esc(), and inputs include untrusted email text** (U16; partly)

- Where: js/app.js:350 (main.innerHTML); js/ui.js:32 (sheet); views/today.js:174 (fold takes HTML); views/settings.js:31, 38, 72; editors.js:529
- Problem: No missing esc() was found today, but safety depends on every author remembering it, and helpers mix HTML and text parameters. Task titles come from add_mail (attacker-controlled email); one slip allows injected markup or data-act buttons that trigger real actions through the global dispatcher (CSP blocks scripts only).
- Fix: Add an auto-escaping html tagged template (raw() opt-out) to ui.js that returns a string; use it in new and touched code, starting with fold, opt and row helpers. Add a unit test rendering rows with an <img onerror> payload in every field.
- Recommendation: Probably, Soon. No hole exists today, but every primary-inbox email becomes a task title, so one forgotten escape would let a stranger's email inject buttons; add the auto-escaping helper and a payload test, then convert screens as they are touched.

**2.2 Mail and widget keys cannot be listed or revoked; removing the Mac helper leaves its key live** (I6; confirmed)

- Where: js/views/settings.js:46-49; js/sync.js:131-133; mac/install.sh:11-15; supabase/schema.sql:117-138 (add_mail granted to anon)
- Problem: Each new widget or Gmail account adds a key with no list, delete or last-used info. A leaked mail key allows unlimited add_mail calls; a leaked widget key gives ongoing read access to the schedule. The only response is deleting rows in the Supabase dashboard.
- Fix: After 2.4, add a 'Connected helpers' list in Settings (kind, label, made, last used, version, Remove via owner RLS delete); optionally cap add_mail per key per day.
- Recommendation: Probably, Later. Old widget and email keys cannot be turned off from the app, which only matters if one leaks; build the 'Connected helpers' list once keys live in one table.

**2.3 Claude daily limit can be exceeded and the health check is not rate-limited** (I15; confirmed)

- Where: supabase/functions/ai/index.ts:172-179, 187-190
- Problem: The quota is read-then-upsert, so parallel requests read the same count and bypass the 200/day cap; ping calls models.retrieve on every request before the quota check. This is the only spend guard for the most expensive integration.
- Fix: Add a SQL ai_take(who, day, max) that increments atomically with 'where n < max returning n' and call it before work; count or cache ping results.
- Recommendation: Maybe, Later. The daily Claude cap can be slipped past by simultaneous requests, but only your own signed-in account can call it, so the cost risk is small.

**2.4 Helper key scheme implemented five times over three differently shaped tables** (I5; confirmed)

- Where: js/sync.js:123-133; supabase/schema.sql:54-74, 87-102, 141-149 (feed_keys, mail_keys, widget_keys), 67, 121, 156; supabase/functions/mac/index.ts:14, 21-24; mac/install.sh:24
- Problem: 'Random 32 bytes, SHA-256 hex stored, lookup by hash' is written in JS, SQL x3, TS and Bash; the tables differ (one-per-user vs many, made present or not, no last_used) and the Mac checks keys in TS while others check in SQL RPCs. Every change (expiry, last-used) must touch every copy.
- Fix: Strangler-fig: add helper_keys(key_hash, user_id, kind, label, made, last_used, version) and helper_who(key, kind); point put_apple/add_mail/widget_data/mac at it, backfill, switch makeKey, then drop the old tables.
- Recommendation: Maybe, Later. Three helper-key tables make every key change five edits, but they work; merging them touches the Mac, Gmail and widget logins at once, so only do it if multi-Mac or key management becomes wanted.

**2.5 Project ref, URLs and Keychain names hard-coded in many places; CLI state committed** (I4; confirmed)

- Where: supabase/setup-ai.sh:7, setup-mac.sh:8, setup-reminders.sh:6, 24; supabase/.temp/linked-project.json (tracked); js/config.js:3-5; supabase/functions/remind/index.ts:19; mac/install.sh:6, 13-25 (sed-parses config.js); mac/main.swift:112
- Problem: The Supabase ref is repeated in three scripts, install.sh sed-parses a JS file (a reformat silently breaks it), the VAPID subject is a hard-coded URL, and the Keychain service name appears four times. Moving project means hunting through about six files.
- Fix: Make js/config.js the SSOT with a small supabase/env.sh deriving REF; move the VAPID subject to a secret or push_config; untrack supabase/.temp/; put the Keychain name in one variable passed via Info.plist.
- Recommendation: Maybe, Later. Hard-coded project ids only hurt if the project ever moves; untracking supabase/.temp is a two-minute tidy-up that can ride along with 3.3.

### 3. App rules copied into the cloud, SQL and the widget

**3.1 Hebrew-date and yahrzeit repeats never ring from cloud reminders** (I2, L3; confirmed)

- Where: js/recur.js:4-6 (hebrewMatch defaults to () => false); js/jewish.js:113 (side-effect registration); js/reminders.js:4, 84; supabase/setup-reminders.sh:30; supabase/functions/remind/index.ts:7
- Problem: The Hebrew matcher is injected as a side effect of importing jewish.js, which the remind function never loads, so hebrew/yahrzeit events ring only in their first year (reproduced: 0 rings for 2026). Birthdays and yahrzeits, a headline feature, fail silently, including in the morning summary.
- Fix: Either copy jewish.js plus vendor/hebcal into the function and import it, or precompute upcoming Hebrew occurrences in the app into a record (like tfplan) that reminders.js consults. Make the default matcher warn, and add a test running due() without jewish.js.
- Recommendation: For Sure, Right Now. Yahrzeit and Hebrew-birthday reminders silently never ring after their first year; jewish.js depends on the browser store and a global, so the Hebrew matcher needs pulling into a small pure module the cloud job can import.

**3.2 Widget, morning digest and SQL ignore deadlines and use the old date meaning** (I8, D5, L9; confirmed)

- Where: supabase/schema.sql:159-161 (widget_data body->>'date'), 216 (remind_items); widget/script.js:80-82, 109; js/reminders.js:83-84; js/model.js:9-81 (SSOT)
- Problem: Outside the app, a task's day is read from date only: deadline-only tasks never show in the widget or 8 AM digest, by-a-deadline tasks turn red once their planned day passes, and Apple reminders with a planner work day use the wrong day. They disagree with Today and Calendar after the deadline/work-day split.
- Fix: Strangler-fig: have the client denormalize a derived day (model.dayOf) and late inputs onto every task put, and filter on that in SQL and the widget; minimally return coalesce(due, date) from widget_data. Mark date-only filters legacy; reminders.js should call model.js.
- Recommendation: For Sure, Soon. Deadline-only tasks never appear on the widget or in the morning summary and deadline tasks turn red wrongly; computing the day in widget_data/remind_items fixes installed widgets without reinstalling them.

**3.3 Edge functions run hand-copied snapshots of js/ files with no check or version** (I3, T7, D13; confirmed)

- Where: supabase/setup-reminders.sh:30; supabase/setup-mac.sh:15; .gitignore:4-5 (functions/*/lib); supabase/functions/mac/index.ts:8-10; supabase/functions/remind/index.ts:6-7
- Problem: js/applesync.js, reminders.js, recur.js and dates.js reach the cloud only via cp in whichever setup script ran last; the copies are gitignored (D13 assumed committed), unstamped and unchecked. Fixing recur.js or applesync.js and pushing main changes the app but not cloud reminders or Mac sync.
- Fix: One supabase/deploy-function.sh that copies the deps listed in each index.ts, writes a lib/BUILD hash and deploys; functions report their build. Add a test/CI warning when shared files change, and document the file-to-function mapping.
- Recommendation: For Sure, Soon. Cloud copies are in step today, but any fix to repeats or Apple sync will not reach the cloud unless the right setup script is rerun; one deploy script with a build stamp prevents that and makes 3.1 and 3.2 safe to ship.

**3.4 'Which events sync to Apple Calendar' is decided in four drifting places** (D6, I11; confirmed)

- Where: js/store.js:59-63 (autoCal); supabase/functions/mac/index.ts:78-79; supabase/schema.sql:292-297 (apple_linked); js/editors.js:382-383; mac/main.swift:166 (window)
- Problem: Four copies with different rules (one-time, single-day, in window) decide which events Apple owns, and the window is defined twice (cause of 1.1). Changing eligibility needs edits in JS, TS, SQL and Swift.
- Fix: Export isAppleCalEvent/eligible and WINDOW from js/applesync.js and use them in mac/index.ts, editors.js and the event factory; keep apple_linked as a documented broad superset.
- Recommendation: Probably, Later. The 'which events go to Apple' rule in four places is what caused 1.1; share it from applesync.js after 1.1 is fixed.

**3.5 Widget carries its own hand-copied repeat rules** (I10; confirmed)

- Where: widget/script.js:24-41 vs js/recur.js:8-39; tests/widget.test.js
- Problem: startsOn/occurrence are copied into the widget template without hebrew/yahrzeit, so those events never show, and installed widgets never receive recur.js fixes. No parity test exists.
- Fix: Preferably compute today's occurrences server-side from recur.js (edge function via the 3.3 deploy script) so the widget only draws; minimally build the template from the functions' toString() and add a parity test.
- Recommendation: Probably, Later. Hebrew-date events never show on the widget and its repeat rules never get fixes; best solved by having the server send ready-made occurrences once 3.1 to 3.3 are done.

### 4. Task kind and day rules (model.js SSOT)

**4.1 'Move all to today' and evening review use raw t.date, not the model rules** (L4; confirmed)

- Where: js/rituals.js:60 (wrapDay), 101 (rollOver); js/views/today.js:211 (list uses isLate || isLeftover)
- Problem: The button acts on a different set than it shows: Apple reminders shown as left-over are not moved, by-a-deadline tasks not shown are moved, and Apple reminders due today never appear in the evening review. The toast count disagrees with the visible list.
- Fix: Add M.leftFromBefore(t, today) to model.js and use it in today.js, rollOver and wrapDay; add a regression test.
- Recommendation: For Sure, Right Now. 'Move all to today' moves a different set of tasks than the list shows (and misses Apple Reminders), which you see every evening; one shared model.js rule fixes it cheaply.

**4.2 New tasks are built by several factories; the Tasks box drops estimates, deadline times and Reminders routing** (U3, I8; confirmed)

- Where: js/app.js:719-725 (SUBMIT.addTask); js/editors.js:132-150 (build, fromClaude); supabase/schema.sql:125-128 (add_mail); js/applesync.js:88, 98
- Problem: SUBMIT.addTask builds its own record without dur, dueTime or the Reminders src/list fields, so 'Essay by Friday 5pm, takes 2 hours' typed in Tasks loses both and never goes to Apple Reminders, unlike the Add sheet. add_mail and applesync create yet other default shapes (no kind/due).
- Fix: Export one newTask(parsed, {date, proj}) from model.js based on build()'s task branch and use it in addTask, fromClaude and applesync; keep add_mail minimal and normalized on read. Add a test for dur/dueTime from the Tasks box.
- Recommendation: For Sure, Soon. Typing a task in the Tasks box drops 'takes 2 hours', deadline times and the Apple Reminders routing that the Add sheet keeps; one shared task builder fixes it but changes the shape of every new task.

**4.3 Task kind and day are re-decided outside model.js** (L9; confirmed)

- Where: js/editors.js:142; js/ai.js ~165-170; js/mailreview.js:78; js/schedule.js:119; js/replan.js:43-44; js/projectplan.js:42; js/agenda.js:44; js/views/today.js:142
- Problem: Kind assignment and raw t.date checks are repeated across callers, which already disagree (4.1, 3.2) and mishandle Apple Reminders tasks. Every new task source re-derives the rules.
- Fix: Export kindFor({due, date}), plannedDay(t) and leftFromBefore from model.js and replace raw t.date checks one caller at a time.
- Recommendation: Probably, Later. The remaining raw-date checks should switch to model.js one file at a time whenever each file is touched.

### 5. Busy time, time zones and date helpers

**5.1 Multi-day timed planner events are busy for the wrong hours** (L1; confirmed)

- Where: js/agenda.js:25-27, 36-39 (eventsOn vs appleByDay); js/daytime.js:20, 37
- Problem: Own events spanning days give the first day 30 minutes busy and every middle day busy only until the last day's end time (reproduced: Mon 09:00 to Wed 12:00 leaves Mon and Tue afternoons free). Replan and project planning schedule work into a conference.
- Fix: Extract a splitByDay(start, end) helper from appleByDay and use it for own events too; add a 3-day timed event unit test.
- Recommendation: For Sure, Soon. Your own multi-day events (a trip or conference) only block 30 minutes on the first day and part of the middle days, so Replan can book work during them; a small shared day-splitting fix solves it.

**5.2 A zero-length event blocks the rest of the day** (L2; confirmed)

- Where: js/schedule.js:17-22 (stretch: e > s ? e : 1440); js/ai.js:145 (endOf copy)
- Problem: end == start is read as 'past midnight', so one zero-duration Apple event at 10 AM leaves no free time after it for Replan, Top-3 and project planning, and flags Claude proposals as overlaps.
- Fix: Only end < start means crossing midnight; treat equal as zero length. Fix both copies (or delete ai.js's per 5.4) and add unit tests.
- Recommendation: Probably, Soon. A calendar event with the same start and end time wrongly blocks the rest of the day for planning; rare, but a one-line fix (do it alongside 5.4 so only one copy needs changing).

**5.3 No single time-zone policy: device, location and owner zones are mixed** (L5; partly)

- Where: js/dates.js:4; js/daytime.js:12, 29-30, 42; js/agenda.js:8, 15; js/jewish.js:29-33, 105-109; js/reminders.js:13-27
- Problem: Candle lighting is displayed in the location zone but scheduled on the device clock, so with device in London and location New York the Shabbos prep cutoff is hours off; 'today' can differ between app and cloud reminders around midnight.
- Fix: Document the clock policy in dates.js, then add one D.hmOf(date) helper used for both display and scheduling (device clock, or location zone if that is intended).
- Recommendation: Maybe, Later. Only goes wrong when your phone's time zone differs from your saved location (travel), and changing time rules is risky, so leave it until you work on time zones.

**5.4 Busy/conflict time computed twice with different rules and default lengths** (L10; confirmed)

- Where: js/daytime.js:36-39 vs js/ai.js:136-146 (problems); default event length in quickadd.js:152, editors.js:135, 147, ai.js:184
- Problem: ai.problems uses its own overlap test (ignoring routine blocks, timed tasks and buffer), so Claude proposals into Shacharis are not flagged while Replan avoids them. Events without an end are 30 minutes busy but created as 60.
- Fix: Have ai.problems use S.clashes(dayTime(...).busy, s, e) and delete its copies; add EVENT_DEFAULT_MIN and ROUTINE_DEFAULT_MIN constants beside WORK_DEFAULTS.
- Recommendation: Probably, Soon. Claude's suggestions use a separate, looser clash check, so they can land on davening or other routine blocks without a warning; pointing them at the main busy-time check removes the duplicate.

**5.5 Date/time/duration helpers copied across files; one copy shows a UTC date** (L11, U10; confirmed)

- Where: p2 x5 (dates.js:2, quickadd.js:9, daytime.js:11, today.js:38, calendar.js:47); mins x3; hm x3; span x4 plus spentText (editors.js:221); weekday names x5; views/settings.js:46 (toISOString date)
- Problem: Copies drift: durations show as '1 h 30 min' on Today but '1h 30m' in the focus timer and task sheet, and Settings 'On since' is a day late for anything turned on after 7 PM in New York.
- Fix: Export p2, mins, hhmm, hmOf, span, ago and day names from dates.js / one fmt module and replace copies file by file; fix settings.js with D.iso(new Date(s.mailOn)).
- Recommendation: Probably, Later. Copies of small date helpers make durations read differently on different screens, and the Settings 'On since' date can be a day off; tidy each copy up when that file is next touched (the one-line Settings fix can be done any time).

### 6. Quick-add parser

**6.1 Quick add removes 'by' from titles even when no deadline follows** (L6; confirmed)

- Where: js/quickadd.js:56 (byDue take), :141; js/mailreview.js:38 (same parser on email lines)
- Problem: 'by' is cut before the parser knows whether a date was found: 'Stop by this store' becomes 'Stop this store', 'Increase budget by 10%' becomes 'Increase budget 10%'. Silent title corruption, also for email tasks.
- Fix: Record the match with re.exec and only cut it when a date was actually set; add these strings to the 'leaves ordinary words alone' test.
- Recommendation: For Sure, Right Now. Checked: 'Stop by this store' is saved as 'Stop this store', and email tasks lose words the same way; quick, safe fix with tests.

**6.2 A leading day name is taken as the date ('Shabbos dinner' becomes 'dinner')** (L8; confirmed)

- Where: js/quickadd.js:115-116
- Problem: Bare long day names, including shabbos/shabbat, are accepted without 'on'/'this', so 'Shabbos prep' becomes 'prep' on Saturday and 'Sunday school' loses its meaning. sat/sun are already exempted.
- Fix: Keep a leading day word in the title when other words follow, or require on/this for shabbos/shabbat like sat/sun; add tests.
- Recommendation: For Sure, Right Now. Checked: 'Shabbos dinner' becomes a task called 'dinner' on Saturday, which you'll hit every week; small parser fix with tests.

**6.3 Quick add cannot express events past midnight and clamps ends to 23:59** (L7; confirmed)

- Where: js/quickadd.js:123-130, 152; js/dates.js:48-52 (addMinutes clamps)
- Problem: 'Party 10pm-1am' is not parsed, 'Party 10pm to 1am friday' gets title 'Party to 1am' and end 23:00, and 'for 2 hours' at 11pm ends at 23:59, although the rest of the app supports end < start as past midnight.
- Fix: Accept end < start when start is PM and end is AM; make addMinutes wrap modulo 1440 after checking its few callers.
- Recommendation: Probably, Later. Checked: 'Party 10pm-1am' isn't understood, and a late event gets cut off at 11:59 PM; worth fixing, but the shared add-minutes helper feeds the calendar export too, so do it carefully.

**6.4 Parser rules are an implicit, order-dependent take() chain** (L13; confirmed)

- Where: js/quickadd.js:44-146
- Problem: Adding a rule means finding the right spot in a hand-ordered take() || take() chain, and changes can alter earlier rules.
- Fix: Turn the chain into a RULES array with explicit phases (tags, duration, repeat, date, time), keeping take(); no behaviour change.
- Recommendation: Maybe, Later. Rearranges how the quick-add rules are organised without changing what they do; only worth it if the parser keeps growing, and after the bug fixes have tests behind them.

### 7. Release, versioning and deploy

**7.1 App version typed by hand in index.html and sw.js; update check depends on attribute order** (T1, U1; confirmed)

- Where: index.html:7; sw.js:2; js/app.js:903-927 (regex at :915); views/settings.js:53, 91
- Problem: Only a comment and CLAUDE.md keep the two strings in step, and bumps have been forgotten (145476a, e67ec58). A missed sw.js bump leaves stale offline caches; a missed index.html bump means open apps are never told; reordering the meta attributes silently disables auto-update.
- Fix: Make index.html the only source: register sw.js?v=VERSION and derive CACHE from the query; parse the live version with DOMParser; export VERSION from one module; add a test that fails if a literal version appears in sw.js.
- Recommendation: For Sure, Soon. The version number has to be typed in two files and has already been missed, which leaves phones on stale or old code; one source fixes that, but service-worker changes need careful review.

**7.2 No CI or pre-push gate; a push to main deploys even with failing tests** (T3; confirmed)

- Where: no .github/ folder; no git hooks or core.hooksPath; package.json:1
- Problem: GitHub Pages serves whatever reaches main; tests run only if someone remembers, and open apps auto-reload into a broken build within 30 minutes.
- Fix: Add a minimal GitHub Actions workflow running npm ci && npm test (deploy via Actions after tests to truly gate), or a committed pre-push hook documented in CLAUDE.md.
- Recommendation: For Sure, Soon. Nothing stops a push with failing tests from going live on your phone; a test check before deploy is cheap insurance (switching Pages to deploy through Actions needs your OK).

**7.3 sw.js FILES is a hand-kept copy of the module graph with no test** (U2, T6; confirmed)

- Where: sw.js:3-5; js/applesync.js (deliberately absent); manifest.webmanifest:7-8 (icon-512.png not precached); tests/browser.cjs:637-640
- Problem: It matches today, but a new or lazily imported module missing from FILES fails offline (blank app for static imports, broken Break down/Email review for import()), and the offline browser test only loads Today. The applesync.js exclusion is undocumented.
- Fix: Add a unit test that walks static and dynamic imports from app.js (plus mail/widget scripts) and asserts the set equals FILES and every entry exists; mark applesync.js server-only.
- Recommendation: For Sure, Soon. New code files get added often, and forgetting one in the offline list breaks the app offline; a test that adds nothing to the app itself catches it automatically.

**7.4 Rolling back with git revert moves the version backwards, so clients ignore the fix** (T2; confirmed)

- Where: js/app.js:905-918 (newer, forward-only); sw.js:2, 7, 12
- Problem: Reverting a bad commit also reverts its version bump, so newer() is false and open apps on the bad build never reload; the network-first SW has already replaced the good cached files.
- Fix: Document: to roll back, revert the code and bump app-version forward in the same push (one edit after 7.1).
- Recommendation: For Sure, Soon. Undoing a bad update also rolls the version number back, so phones never pick up the fix; one written rule ('roll back, then bump the version forward') prevents it. Write it into the 7.5 release steps.

**7.5 No documented release steps, deploy confirmation or changelog** (T17; confirmed)

- Where: CLAUDE.md:1-2; README.md (no deploy section)
- Problem: Nothing says how to confirm the live version, how long devices take to reload, or what to do if Pages is stale, so 'pushed' cannot be told from 'live on the phone'.
- Fix: Add a Releasing section to CLAUDE.md: bump, npm test, browser test, push, poll the Pages URL for app-version, trigger checkUpdate on the phone, plus the rollback line.
- Recommendation: For Sure, Soon. Writing down the release steps (bump, test, push, check the live version, rollback) is quick and makes 'pushed' the same as 'live on the phone'.

**7.6 Vendor bundles have no recorded version or update procedure** (T15; confirmed)

- Where: vendor/hebcal.js:1 (v6.16.1, also in README.md:31); vendor/supabase.js (2.119.0 only inside minified code)
- Problem: Nobody knows which build or source the files came from or how to update them; an ESM replacement would break the window.supabase global.
- Fix: Add vendor/README.md with package@version, exact source URL or command, and the global each exposes.
- Recommendation: Probably, Later. A short note on where the two bundled libraries came from; only matters the day one needs updating.

### 8. Test infrastructure

**8.1 Browser test's offline step loads the real production config and Supabase bundle** (T13; confirmed)

- Where: tests/browser.cjs:638 (newContext without device() routes); js/config.js:3
- Problem: Every other context swaps in the fake Supabase and test config, but the SW offline context boots the real supabase-js pointed at production; harmless only because no session exists today.
- Fix: Reuse device() with a serviceWorkers option for the offline step and abort **/*.supabase.co/** at the browser level in tests.
- Recommendation: For Sure, Soon. One step of the browser test runs against your real cloud settings instead of the fake one; harmless today, but a small test-only fix keeps tests from ever touching your real account.

**8.2 No parity tests where the same rule is written in SQL and JS; fake Supabase fails silently** (D17; confirmed)

- Where: tests/db.test.js:52; tests/fake-supabase.js:12-25
- Problem: Tie-break (1.4), valid (1.5), task day (3.2) and tombstones (1.9) each exist in SQL and JS with no test that they agree; the fake client silently no-ops on unknown builder methods.
- Fix: Add tests/parity.test.js running real JS against PGlite for each pair; make fake-supabase a Proxy that throws on unknown methods.
- Recommendation: Probably, Soon. Several sync rules are written twice (cloud and app) with no test that they agree; best added together with the theme 1 sync fixes (1.4, 1.5, 1.9) so each fix gets its proof.

**8.3 Unit test list is hard-coded in package.json** (T5; confirmed)

- Where: package.json:1
- Problem: A sixth *.test.js file is silently never run, and npm test stays green.
- Fix: Use node --test tests/ (or a glob) and add engines node >= 22.
- Recommendation: For Sure, Right Now. A one-line change so any new test file actually runs; right now a new test file would be silently skipped and the tests would still pass.

**8.4 Browser test is not in npm scripts and needs Playwright from another project** (T4; confirmed)

- Where: tests/browser.cjs:1-3; README.md:26-27; package.json
- Problem: The most valuable test (two-device sync, SW offline, update reload) needs a Playwright path from ~/Rabbiapp and a required screenshot folder, so npm test skips every UI, sync and SW regression.
- Fix: Add playwright as a devDependency and a test:browser script; default to require('playwright') and a tmp screenshot dir; document both commands as required before push.
- Recommendation: For Sure, Soon. The most important test (two devices syncing, offline, auto-update) relies on a tool borrowed from another project; making it a normal command means it actually gets run before each push.

**8.5 Weak or vacuous checks in the browser test** (T12; confirmed)

- Where: tests/browser.cjs:441 (OR assertion), 555-561 (perf only logged), 237, 279, 299 (fixed sleeps), 1 (stale 'fake GitHub' header)
- Problem: An OR hides what is asserted, the perf numbers quoted in OVERHAUL are only logged so a 10x regression passes, and fixed waitForTimeout sleeps cause flaky failures.
- Fix: Assert generous perf budgets, replace the OR with the intended check, use waitForFunction instead of sleeps, fix the header.
- Recommendation: Probably, Soon. Some browser-test checks can't fail (a slowdown is only printed) and fixed waits cause random failures; tightening them makes the test trustworthy.

**8.6 tests/browser.cjs is one 660-line order-dependent script** (T11; confirmed)

- Where: tests/browser.cjs:13-661
- Problem: About 40 features run in one flow sharing state (e.g. :242 depends on :122), so the first failure hides the rest and no feature can run alone.
- Fix: Strangler-fig: extract the server, device(), add() and pg() into tests/e2e/harness.cjs; write new checks as small seeded files and move old blocks out when touched; gate screenshots behind SHOTS.
- Recommendation: Probably, Later. The browser test is one long script where the first failure hides everything after it; split it a piece at a time as features are touched.

**8.7 Test files are grab bags not mapped to modules** (T14, D17; confirmed)

- Where: tests/unit.test.js:5-10, 18-273 (eight modules, global hebcal via vm); tests/model.test.js:1, 103-130 (scheduler tests, stale header)
- Problem: It is hard to find a module's tests, unit.test.js grows with every feature, and every test in it runs with globalThis.hebcal set.
- Fix: New tests go in tests/<module>.test.js; move blocks out when their module is touched (start with schedule.test.js); put the hebcal bootstrap in a tests/hebcal.js helper.
- Recommendation: Probably, Later. Put new tests in a file named after the code they test and move old ones over when that code is touched; it only makes tests easier to find.

### 9. Data layer structure: settings, kinds, store, sync, schema

**9.1 Settings defaults are scattered, and setSettings freezes them into the synced record** (D8; confirmed)

- Where: js/store.js:100-102; js/schedule.js:7-12; js/reminders.js:8; js/daytime.js:41; js/editors.js:66; js/views/settings.js:97; supabase/functions/mac/index.ts:49-75; supabase/schema.sql:168, 214
- Problem: Defaults live in five modules with their own validation, and setSettings spreads settings() including DEFAULTS, so the first save writes candles, ends, spelling and hideCals permanently. Changing a default in code then never reaches existing users.
- Fix: Add js/settings.js with {key: {default, clamp}}, read() and patch(); have setSettings write only stored + patch; make other modules import from it (and copy it to functions per 3.3).
- Recommendation: Probably, Later. Default settings live in five places, and the first time you save a setting the defaults are stored for good, so later default changes never reach you; it touches the synced settings record, so do it carefully when next changing settings.

**9.2 Record id prefixes (j:, plan:, wrap:, tf:, h:, mail:, r:) are inline string literals** (U11, D9; confirmed)

- Where: js/app.js:442, 596; views/today.js:69, 224, 232, 239; views/notes.js:15-16; views/more.js:12; js/rituals.js:48, 78, 91-92; js/editors.js:492; js/applesync.js:14-16 (prefix unused); supabase/functions/mac/index.ts:58
- Problem: Deterministic ids are central to sync, but the journal id is built and parsed inline seven times and KINDS.prefix is declared but ignored. A typo silently creates a duplicate synced record; rituals.js saves journals without the empty-entry rule.
- Fix: Add js/ids.js (journalId, dayOfJournalId, markId, tefillinId, habitLogId) and one saveJournal used by SAVERS and rituals; make mac/index.ts use KINDS prefixes or delete the field.
- Recommendation: Probably, Later. Record names like the journal's are typed by hand in many places, and one typo would quietly create a duplicate; worth gathering into one helper when touching journals or rituals, but changing an id format would cause duplicates.

**9.3 No registry of record kinds; adding a kind needs edits across JS, SQL and TS** (D9; confirmed)

- Where: 22 k literals in app.js, editors.js, rituals.js, regular.js, checklist.js and others; supabase/schema.sql:126-128, 160-168, 214-217
- Problem: Only tasks have a model; every other kind's shape is implicit in its editor, and nothing lists kinds, singletons, server-read kinds or id prefixes. Server-side shapes already drift from the client's.
- Fix: Strangler-fig: add js/kinds.js ({task: {make, fix, server, idPrefix}, event: ...}) starting with task and event; require new kinds and integrations to register; mirror kinds.task.make in a SQL make_task.
- Recommendation: Maybe, Later. A single list of record types would make new features easier, but it is a big change across app, database and cloud code; only grow it bit by bit when adding a new kind.

**9.4 store.js mixes storage, migration, domain rules, settings and backup format** (D10; confirmed)

- Where: js/store.js:4-7, 9-14, 18-19 (single onWrite slot), 50-79, 57-63 (autoCal), 88-93, 100-102; js/app.js:716
- Problem: The persistence layer applies business rules invisibly (new events may gain acal inside put, including on undo/import), owns two key-value spaces and the backup format, and allows only one write subscriber.
- Fix: Keep store.js as records plus transactions; move local to js/local.js, autoCal to the event factory, settings to js/settings.js, backup to js/backup.js; make onWrite a Set. Re-export during transition.
- Recommendation: Maybe, Later. The storage file does too many jobs, but splitting it touches the core of how everything is saved, for no visible gain; move pieces out only when working on them.

**9.5 sync.js is hardwired to the Apple feed and helper key minting** (D11; confirmed)

- Where: js/sync.js:46-53, 87-98, 123-133, 134-142
- Problem: The generic sync loop also does Apple Realtime, feed caching, a 30-minute freshness rule and minting keys for three helper tables, so any new feed must be spliced into syncNow.
- Fix: Add a register({table, onRow, realtime}) hook; move Apple pieces to js/apple.js and key minting to js/keys.js; have onStatus carry a set of changed providers.
- Recommendation: Maybe, Later. The sync code has Apple-specific parts baked in; only worth reorganising when adding another calendar source, and after the sync bugs in theme 1 are fixed.

**9.6 schema.sql is one rerun file with migrations bolted on far from table definitions** (D14; confirmed)

- Where: supabase/schema.sql:42-46 vs 239-240 (apple columns), 87-102 (mail_keys PK swap), 54-57 vs 141-145
- Problem: A table's current shape cannot be read in one place, migrations have no order or version, and the DB cannot report its version (sync.js:87 uses select('*') to cope).
- Fix: Keep the single idempotent file but fold add-column lines into create table when touched, add a meta schema_version row set at the end, and section the file with headers.
- Recommendation: Maybe, Later. The database setup file is hard to read because later changes are tacked onto the end; tidy each table when it is next changed, since rerunning it against the live database needs your OK.

### 10. Integrations contract and helper lifecycle

**10.1 Installed helper versions are unknown, so needed upgrades cannot be detected** (I7; confirmed)

- Where: mail/script.js:4-49; widget/script.js:4-169; mac/main.swift:14, 392; mac/Info.plist:8-9; supabase/functions/mac/index.ts:33; js/views/settings.js:131, 138
- Problem: Gmail and widget scripts carry no version, Settings only checks that the Mac helper was ever seen, and the Swift version is written twice. Every helper fix relies on the user remembering to reinstall.
- Fix: Embed a VERSION in each generated script and send it (stored on helper_keys); keep CURRENT versions in one JS module and show 'update available' in Settings; read the Swift version from the bundle.
- Recommendation: Probably, Soon. Today you can't tell if the Mac, Gmail or widget helper is running an old copy, so a helper fix may silently never reach you; a version stamp plus an 'update available' line in Settings fixes that.

**10.2 mac/index.ts mixes auth, policy, merge orchestration and protocol in one handler** (I11; confirmed)

- Where: supabase/functions/mac/index.ts:18-101
- Problem: One 80-line handler does key auth, limits, settings decoding, list scope, the window, eligibility, merge, persistence and replies, with 'Focus Blocks' and cadences as literals; policy is therefore scattered across languages (see 3.4).
- Fix: Move pure policy (eligible, WINDOW, scopeFor, FOCUS_NAME) into applesync.js so index.ts is I/O only: auth, load, reconcile, save, reply.
- Recommendation: Probably, Later. Tidying the Apple-sync cloud function makes later changes safer, but it changes nothing you see and touches the Apple sync path, so do it when that code is next opened.

**10.3 No common integration contract; each helper has its own auth, status and linking** (I12; confirmed)

- Where: supabase/functions/mac/index.ts; supabase/schema.sql (add_mail, widget_data, apple.seen/info); js/applesync.js:14-16; supabase/functions/ai/index.ts
- Problem: Identity, scope, status, version, owned fields, link fields (src/ext vs mail) and uninstall are invented per helper; Google Calendar or Todoist would need a fourth key table, status mechanism and linking convention.
- Fix: Strangler-fig a provider-style contract using applesync as the template: a manifest per integration, helper_keys/helper_who auth, one helper_status table, src/ext links with a generic sync_base/sync_patch, and one routing edge function. Migrate Mac, then mail, then widget.
- Recommendation: Maybe, Later. A shared plug-in system for helpers only pays off if you add Google Calendar or Todoist, and it rewires keys and sync for every helper, so wait until a fourth integration is actually wanted.

### 11. Documentation and SSOT map

**11.1 CLAUDE.md is untracked and points to a missing docs/CODEBASE-REVIEW.md; no committed SSOT map or conventions** (T10, U15, L15, I14, D18; confirmed)

- Where: CLAUDE.md:4-5, 12; docs/ (only OVERHAUL.md); js/merge.js:1; js/recur.js:4-6; js/dates.js:1
- Problem: No committed document states where each SSOT lives, which conventions to copy or phase out, the data-layer writer checklist (bump sv, monotonic u, tombstones, size limits, local keys), the clock/midnight/default-length rules, or that jewish.js must be loaded for Hebrew repeats.
- Fix: Commit CLAUDE.md together with docs/CODEBASE-REVIEW.md built from this review's SSOT map and conventions (including a data-layer section); link it from module headers.
- Recommendation: For Sure, Right Now. The instructions file every Claude session reads points to a map that does not exist and isn't saved in the repo, so committing both is a cheap, zero-risk step that makes every future change safer.

**11.2 README is weeks out of date: wrong Mac helper description, missing features, number keys reach only 3 tabs** (T8, U15, I14; confirmed)

- Where: README.md:7-25; js/app.js:871 ('123'.indexOf)
- Problem: README says the Mac helper runs every 15 minutes and never changes a calendar (it now writes Reminders and events every minute), omits Projects, Focus, rituals, Claude, email, widget, Shortcuts and push, and claims keys 1-6 while only 1-3 work.
- Fix: Rewrite the feature list from the current menu, fix the Mac paragraph, add one line per helper; derive number keys from TABS ('12345'.slice(0, TABS.length)).
- Recommendation: For Sure, Soon. The README describes the Mac helper wrongly and keyboard keys 4 and 5 do nothing; a quick rewrite and one-line key fix make it accurate.

**11.3 No install/upgrade/remove docs for helpers or a 'changed X, run Y' deploy matrix** (I14; confirmed)

- Where: README.md:23-25; supabase/setup-*.sh headers; js/views/settings.js:46; mac/install.sh:2
- Problem: Gmail, widget, push reminders and Claude setup are undocumented (including the Keychain items setup-reminders.sh expects), Settings still says email tasks go to Inbox, and install.sh's header says Apple Calendar only.
- Fix: Add docs/HELPERS.md (what each helper writes, install, upgrade, remove, version check, one-Mac-only) with a deploy matrix; fix the two stale texts.
- Recommendation: Probably, Soon. A short page on installing, updating and removing each helper (and fixing two stale on-screen texts, like 'email tasks go to Inbox') saves guesswork next time a helper needs reinstalling.

**11.4 OVERHAUL.md mixes audit, decisions and progress log, and nav comments describe three generations** (T9, U15, U5; confirmed)

- Where: docs/OVERHAUL.md:1-4, 8-10, 112, 169-198; js/app.js:106-108, 122-123; style.css:555, 1050
- Problem: Durable decisions (due vs date, moveTo, Apple ownership) are buried in a stale progress log that still describes Today/Plan/More tabs, and app.js comments contradict the visible 5-tab bar.
- Fix: Move Decisions and Known limitations into the codebase doc, mark OVERHAUL.md as a dated historical log, and fix the stale one-line comments.
- Recommendation: Probably, Soon. Old notes and comments still describe tabs that no longer exist; folding the lasting decisions into the main codebase doc keeps future sessions from following outdated guidance.

### 12. App shell modularity

**12.1 Unguarded Settings sub-route crashes render, and there is no error boundary** (U18; confirmed)

- Where: js/views/settings.js:41-57; js/app.js:350
- Problem: #/settings/constructor passes page[sub] via the prototype and destructuring throws, so render stops before renderNav and the same error repeats on every redraw; any view exception freezes the shell.
- Fix: Use Object.hasOwn(page, sub) and wrap the view render in try/catch that shows a 'Something went wrong · Back to Today' card.
- Recommendation: For Sure, Right Now. Any error in one screen currently freezes the whole app until reload; a small safety net that shows 'Something went wrong, back to Today' is cheap and prevents a stuck app.

**12.2 Event row markup written three times; Today extracts a row by splitting HTML** (U17; confirmed)

- Where: js/views/today.js:43-46, 112-114, 121; js/views/calendar.js:81
- Problem: Today renders all events and splits on '</li>' to find one row, once per all-day event (quadratic), emitting 'undefined</li>' on a miss; meta-line changes need three edits.
- Fix: Extract eventRow(e, day) and a shared eventMeta(e); call eventRow directly in the timeline.
- Recommendation: Probably, Later. Event rows are written in three places and one is found by cutting up HTML; worth unifying the next time event rows are changed, not urgent on its own.

**12.3 Action registries are closed literals in app.js; SUBMIT/CHANGE/LIVE are unguarded** (U7; confirmed)

- Where: js/app.js:463, 593-608, 718, 733, 788, 835-850, 840, 968-972
- Problem: Feature modules render data-act markup but handlers must be added to app.js as forwarders; SUBMIT, CHANGE and LIVE lack Object.hasOwn so a typo throws in a global listener, and copylink/daypick have their own listeners.
- Fix: Add actions(kind, map) to ui.js with one guarded dispatcher; feature modules register their own handlers and app.js forwarders are deleted one module at a time.
- Recommendation: Probably, Later. Letting each screen register its own buttons would make new features easier, but it rewires every tap in the app, so do it gradually when touching those screens (the small Object.hasOwn guard can go in with 12.1).

**12.4 app.js is a 972-line god module with about 15 concerns** (U6; confirmed)

- Where: js/app.js:29-94, 68-86, 106-283, 285-341, 343-436, 463-717, 718-788, 902-929, 950-958
- Problem: Routing, gestures, theming, background jobs, record writes and whole dialogs share module-level state in one file, so every change touches app.js and a mistake anywhere can break boot; mac/mail/widget setup blocks are identical copies.
- Fix: Strangler-fig one seam per PR: theme.js, nav.js, move inline sheets next to their screens with one shared copyButton, move planTefillin out; app.js keeps boot, router and dispatcher.
- Recommendation: Maybe, Later. Splitting the 970-line main file is a big tidy-up you won't notice; peel one piece off only when a feature already touches it.

**12.5 Screens and navigation defined in seven places** (U4; confirmed)

- Where: js/app.js:96, 97, 104, 109, 112, 124-134, 375, 871; js/views/more.js:9-15; js/views/plan.js:3-4; js/views/settings.js:82-92; js/ui.js:6-18
- Problem: Each screen's id, href, label, glyph, tab and 'is current' rule are repeated, and render signatures differ; a missed spot gives wrong highlights or an 'undefined' title.
- Fix: Add js/routes.js with one array and derive MENU and More tiles first, then TABS, NAMES, tabOf and the title.
- Recommendation: Probably, Later. Each screen's name and link is listed in seven places, so adding a screen risks a wrong highlight; one route list fixes that, best done next time a screen is added.

**12.6 editors.js mixes forms, factories, domain ops, shared row renderers and export; views import from views** (U9; confirmed)

- Where: js/editors.js:76-164, 211-231, 443-472, 492, 507-542; js/views/today.js:6, 16; js/views/calendar.js:8; js/app.js:892
- Problem: The most reused renderer (taskRow) and habit logic live in a form module, and today imports from settings and calendar from today, so view files are hidden shared libraries.
- Fix: Move pieces out with re-exports: js/rows.js, js/fmt.js, habits into model.js or habits.js, toIcs/linkName into ics.js; then switch importers.
- Recommendation: Maybe, Later. Moving shared pieces out of the editors file is pure housekeeping; do it bit by bit when editing those pieces.

**12.7 View state is module-level objects mutated from app.js; some renders have side effects** (U8; confirmed)

- Where: views/today.js:19, 23-31; views/calendar.js:12, 106; views/tasks.js:14, 46; views/notes.js:8, 27, 32; js/app.js:366, 425, 466-467, 484-505
- Problem: Each screen's UI state is written from app.js and from inside render, so behaviour depends on which module ran last and drawing twice is not idempotent.
- Fix: Each view owns its state and exports intent functions; move state-touching actions into the view (via 12.3); compute route-derived state in the router.
- Recommendation: Maybe, Later. Screens sharing state with the main file can cause odd redraw quirks, but fixing it broadly is risky and invisible; improve each screen only when you work on it.

**12.8 Leftovers of the removed Plan tab: dead writes, dead selector, misnamed view file** (U5; confirmed)

- Where: js/app.js:421-423; js/views/plan.js:1, 6; js/ui.js:12-13
- Problem: go() still saves planTab and looks up a nonexistent tab, lastPlan is never imported, and views/plan.js is a segmented-control helper rather than a view.
- Fix: Delete the planTab lines and lastPlan, rename views/plan.js (e.g. planswitch.js), remove unused icon paths.
- Recommendation: Probably, Soon. Leftover code from the removed Plan tab is a five-minute safe delete that removes confusion for future sessions.

### 13. CSS and theming

**13.1 style.css is 1,133 lines of override layers; the last layer breaks the stated design rule** (U13; confirmed)

- Where: style.css:2-24 vs 504, 743, 847, 876; #nav at 337, 556, 825, 937, 1051; .primary :880 vs :1111; !important at 205, 252, 766, 870
- Problem: Each redesign was appended, so the winning value is whatever comes last: the 'Button highlight' block reintroduces the glow the Apple redesign removed, and 11px tab labels survive only by specificity.
- Fix: Per component, fold final values into the base rule and delete later copies (screenshot-checked); add @layer tokens, base, components, utilities and the rule 'edit in place, never append'.
- Recommendation: Probably, Later. The stylesheet is a pile of redesign layers (the last one brings back the button glow the redesign removed); a one-line glow fix can go in now, but the full clean-up should be done screen by screen with screenshots.

**13.2 Theme and color values duplicated across JS, CSS, HTML and manifest; some stale** (U12; confirmed)

- Where: js/app.js:37, 48, 90; js/views/settings.js:31, 35; style.css:4, 6, 13, 15, 842-843; index.html:12; manifest.webmanifest:4
- Problem: The custom picker still opens on the old coral accent, applyTheme measures contrast against a hard-coded card color, and modeOf is written twice.
- Fix: Read --card and --accent via getComputedStyle, export modeOf from a theme module and delete themePick, use var(--accent) for the default swatch, fix the comment.
- Recommendation: Probably, Soon. The custom color picker still opens on the old coral color and button contrast is measured against a hard-coded card color; a small fix makes custom colors behave correctly.

**13.3 Dead CSS rules and variables that are never set** (U14; confirmed)

- Where: style.css:133, 144-145, 324-331, 350-351, 451-453, 482, 516, 548-551, 555, 836, 842, 926, 942, 1065; js/ui.js:10, 12-13
- Problem: Rules for removed features (#add, countdowns, folder chips) and never-set --btn-ink/--btn-bg/--def-accent hide live rules and look like supported hooks.
- Fix: Delete them (each confirmed unused by grep) and replace var(--btn-ink, var(--accent)) with var(--accent).
- Recommendation: Probably, Soon. Deleting unused styles is low-risk tidying that makes the later stylesheet clean-up easier; check with a screenshot pass.

### 14. Module boundaries, naming and extension points

**14.1 js/ mixes browser modules with code shared by Edge Functions, unmarked** (T16; confirmed)

- Where: js/applesync.js, js/reminders.js, js/recur.js, js/dates.js; mail/script.js; widget/script.js
- Problem: Nothing says which js/ files must stay free of DOM and store because Deno runs them; adding document to recur.js would break the remind function only at the next manual setup run.
- Fix: Add a 'Shared with supabase/functions/X: keep free of DOM/store' header to each shared file and a folder map; later move them to js/shared/ when touched.
- Recommendation: For Sure, Soon. A one-line warning at the top of the files the cloud functions also run prevents a future edit from quietly breaking push reminders or Apple sync.

**14.2 Pure planning rules are tangled with sheets, HTML and store writes, and lack unit tests** (L12; confirmed)

- Where: js/regular.js:24-48; js/replan.js:70-96 (magic '#ff8a5c' at :89); js/rituals.js:26-30, 59-60; js/focus.js:17-28; js/daytime.js:15-44
- Problem: Only schedule.js and dates.js are pure; daytime reads store, settings and hebcal directly, so free-time rules have no unit tests (5.1-5.3 would have been caught).
- Fix: Strangler: split regular.js rules from UI, move review() to views/proposals.js with M.sessionEvent, extract focus timer state, let dayTime accept overrides, then add tests.
- Recommendation: Probably, Later. Separating free-time and planning rules from the screens would let them be tested, which would have caught past bugs; do it piece by piece when fixing those rules.

**14.3 No extension points for calendar sources or busy-time contributors** (L13; confirmed)

- Where: js/agenda.js:33-42; js/reminders.js:49-74; js/ai.js:83; js/daytime.js:16-31
- Problem: Adding Google Calendar, an ICS feed or a new busy source means edits in agenda, reminders, ai and daytime, each repeating per-day splitting (cause of 5.1).
- Fix: Add a SOURCES registry in agenda.js returning already-split per-day events, iterated by reminders and ai, and a BUSY list in daytime; one at a time, no behaviour change.
- Recommendation: Maybe, Later. A plug-in list for calendar sources only matters if you add Google Calendar or a calendar feed; wait until then.

**14.4 Overloaded and historical names: kind, push, routine, reminders, apple, emoji, feed_keys, file names** (D12, U19, I13, L14; confirmed)

- Where: js/model.js:18; supabase/schema.sql:22, 186-209, 246; js/reminders.js; settings rem* keys; feed_keys; apple table; js/emoji.js; app.js:511, 595; checklist.js vs regular.js 'routine'; daytime.js, agenda.js, schedule.js, regular.js
- Problem: The same word means different things across layers (kind x5, push x3, routine for checklists and day blocks, reminders for push and Apple Reminders) and file names do not say where free time or events live, so new code lands in the wrong place.
- Fix: Leave wire names; add a glossary in schema.sql and the codebase doc; rename JS-side names with aliases when touched (task.kind to when, parse().kind to type, reminders.js to alerts.js, emoji.js to icons.js, renameList to editList, daytime.js to freetime.js); adopt verb-noun ACT names and one-line 'what lives here' file headers.
- Recommendation: Maybe, Later. Confusing names should go in a glossary in the codebase doc now (part of 11.1); actual renames only when a file is touched anyway.

## Conventions and SSOT map

# Daily Planner: conventions and SSOT map (merged from reviews 1–5)

Issue numbers (e.g. 3.3) refer to issues.json.

### 1. Good conventions to replicate and reuse

| # | Convention | Best example |
|---|---|---|
| G1 | **Pure domain functions with injected time and ids**: `today`/`now`/`uid`/`idFor` passed as (defaulted) parameters, so tests pin the clock. | js/model.js (`completeRecs(t, {now, today, uid})`), js/applesync.js (`reconcile`), js/quickadd.js (`parse(text, today = iso())`) |
| G2 | **Pure, injectable planning functions**: dependencies (`est`, `dueOf`, `rank`, `urgency`, `span`) passed as functions. | js/schedule.js (`placeTasks`, `pickNow`) |
| G3 | **"Records to write" instead of writes**: domain functions return records; the caller does one `store.change(() => store.put(...))`. | js/model.js (`completeRecs`, `moveTo`, `unschedule`) |
| G4 | **Undoable writes**: `store.change(fn)` returns an undo closure that goes straight to `toast(msg, undo)`. | js/store.js:72-79; js/app.js:508 (`clearDone`); js/editors.js:203-217 |
| G5 | **Proposals, never silent changes**: build rows, the user ticks, Apply is one undoable change. Also used for untrusted LLM output, which is re-validated (`clean`/`cleanActions`/`problems`) and labelled as data in prompts. | js/replan.js, js/projectplan.js, js/ai.js + js/assistant.js:83-92 |
| G6 | **Views render, actions write**: views only read the store and return HTML; all writes go `data-act` → `ACT` → `store.change`. Domain rules called from the UI (swipe → `M.moveTo`, checkbox → `M.completeRecs`). | js/views/*.js; js/app.js:827; js/editors.js:215 |
| G7 | **Flat record envelope + order-independent newest-wins merge** (commutative, idempotent, deterministic tie-break; tie-break needs parity, 1.4). | js/merge.js |
| G8 | **Migration by reading, not writing**: `dueOf(t) = 'due' in t ? t.due : t.date`, no bulk migration. | js/model.js:1-25 |
| G9 | **Dates as local `YYYY-MM-DD`, times as `HH:MM`, noon-anchored arithmetic** (string compare = chronological, DST-safe). | js/dates.js |
| G10 | **Pure core, thin I/O shell for sync**: `reconcile` returns `patches/creates/ops/base/notes`, unit-tested and run unchanged in the cloud. Template for any new two-way integration. | js/applesync.js + supabase/functions/mac/index.ts |
| G11 | **Field ownership + visible conflicts**: Apple owns `KINDS.rem.fields`; planner fields never sent; conflicts become notes, never dropped. | js/applesync.js:12-17 |
| G12 | **Optimistic concurrency on server writes**: update only `where u = <u read>`, return skipped ids. (`push` should copy this, 1.5.) | supabase/schema.sql:254-287 (`apple_patch`) |
| G13 | **Safety brakes on destructive sync**: no deletes on incomplete snapshots, >30% mass-delete guard, helper edits only events marked `dailyplanner:`; idempotent external creates via that mark. | js/applesync.js:153-157; mac/main.swift:282-283, 311-313 |
| G14 | **Hashed, narrow helper keys + RLS everywhere**: only SHA-256 stored, security-definer RPCs with fixed `search_path`, explicit revoke/grant, service-only functions granted to `service_role`. (Consolidate into one table, 2.4.) | supabase/schema.sql (`put_apple`, `add_mail`, `widget_data`, `apple_patch`) |
| G15 | **Secrets out of the repo**: Anthropic key as a function secret via a 077 temp file; Mac and push keys in the Keychain. | supabase/setup-ai.sh:12-14; supabase/setup-reminders.sh |
| G16 | **Precompute in the app what the cloud cannot compute** (the right pattern for Hebrew repeats, 3.1). | js/app.js:68-84 (`tfplan`) |
| G17 | **Guarded registry lookups**: `Object.hasOwn(MAP, key)` before dispatching on URL/DOM names. (Extend to SUBMIT/CHANGE/LIVE and settings pages, 12.1, 12.3.) | js/app.js:104, 411, 837 |
| G18 | **Table-driven deep links** with the URL contract documented above it (model for a route registry, 12.5). | js/app.js:388-398 (`LINKS`) |
| G19 | **One sheet primitive** for every dialog (focus, keyboard fit, backdrop tap, swap in place). | js/ui.js:32-67 (`sheet`) |
| G20 | **Safe-by-construction output helpers**: whitelisted glyphs, legacy emoji mapping, sanitized colors (model for the `html` tag, 2.1). | js/glyphs.js:168, js/emoji.js:25, js/ui.js:4 (`color`) |
| G21 | **Real schema in tests**: real `schema.sql` loaded into PGlite with Supabase-like roles, run twice to prove it is rerunnable; RLS and RPCs exercised for real. | tests/db.js + tests/db.test.js |
| G22 | **One test file per pure module, scenario-named tests; regression tests that name the bug**; fake clock and TZ pinned in e2e. | tests/model.test.js, tests/applesync.test.js; tests/browser.cjs:36-37, 343, 497 |
| G23 | **Forward-only update check**, reload once per version, never while typing; SW scoped to its own `planner-` caches. | js/app.js:903-927; sw.js:7 |
| G24 | **Self-test flags on native helpers** (`--selftest`, `--dry-run`), run by the installer. | mac/main.swift:88-102, 375-378; mac/install.sh |
| G25 | **"Why" comments that name the bug a line prevents**, and "what lives here / not here" file headers. | js/schedule.js:1-2, 15-16, 35-37; js/dates.js:1; js/app.js:155-163, 285-287 |
| G26 | **Small, single-purpose commits with user-facing messages.** | git log |

### 2. Bug-prone conventions to phase out (strangler-fig)

Each line: keep-working step → phase-out step.

| # | Convention | Issues | Strangler-fig plan |
|---|---|---|---|
| P1 | **Re-implementing domain rules in SQL, TS, Swift, Apps Script and the widget** (task day, lateness, repeats, Apple eligibility, window, record shapes). | 3.2, 3.4, 3.5, 1.1, 4.2 | Keep existing SQL/widget filters running, marked "legacy" in comments → have the client denormalize derived fields (`day`, `late`) or compute server-side with the same JS, then switch each consumer to read results, not rules, and delete the copy. |
| P2 | **Raw `t.date` to mean "the task's day"; kind assigned per caller.** | 4.1, 4.3 | Add `kindFor`, `plannedDay`, `leftFromBefore` to model.js alongside current code → replace raw checks one caller per PR; grep for `t.date` in review as a lint. |
| P3 | **Hand-copying `js/*.js` into `functions/*/lib` in setup scripts.** | 3.3, 14.1 | Keep the setup scripts, but have them call one `deploy-function.sh` that copies listed deps and stamps a build hash → add a CI/test check, then move shared files to `js/shared/`. |
| P4 | **Hidden side-effect registration with silent defaults** (`setHebrewMatcher`, `() => false`). | 3.1 | Make the default warn once now → replace with explicit import of a pure matcher or a precomputed record. |
| P5 | **Same rule in SQL and JS without parity tests** (tie-break, `valid`, tombstone, limits/batch sizes). | 1.4, 1.5, 1.9, 8.2 | Add parity tests against PGlite first (freeze current behaviour) → fix to one canonical rule in JS with SQL documented as a mirror, plus SQL helpers like `is_live()`. |
| P6 | **Ignoring RPC results when clearing the outbox**; treating "not in the loaded set" as "deleted". | 1.5, 1.1 | Return rejected/skipped ids and keep them dirty; deletion only from explicit tombstones. |
| P7 | **Global sequence as pull cursor with concurrent writers; LWW across unsynced clocks.** | 1.3, 1.7 | Add a lag window and a server-side `u` clamp now → move to snapshot-safe cursor and a hybrid logical clock. |
| P8 | **Several tombstone shapes (`del: 1` vs `true`) and ad-hoc SQL `del` checks.** | 1.9 | Introduce `tombstone()`/`is_live()` and use them in new code → migrate each RPC and fixture. |
| P9 | **Spreading defaults into persisted records; defaults scattered across modules.** | 9.1 | Add js/settings.js and have modules import from it while old tables re-export → `setSettings` stops writing defaults. |
| P10 | **Business rules inside the persistence layer** (`autoCal` in `put`); single `onWrite` slot. | 9.4 | Re-export moved pieces from store.js → callers switch → store.js keeps records + transactions only. |
| P11 | **Magic id prefixes and record shapes built inline in UI code.** | 9.2, 9.3, 4.2 | Add js/ids.js and model/kinds constructors beside the literals → replace call sites as files are touched. |
| P12 | **A different key table and auth path per helper; generated scripts with no version.** | 2.4, 2.2, 10.1, 10.3 | Add `helper_keys`/`helper_who` and backfill while old tables still work → point RPCs at it, switch `makeKey`, drop old tables; embed and report VERSION. |
| P13 | **Hard-coded project ref/URLs; sed-parsing js/config.js; secrets in a DB table vs function secrets.** | 2.5 | Add `supabase/env.sh` derived from config.js and source it → remove literals; new secrets go to function secrets. |
| P14 | **HTML from template strings with manual `esc()`; helpers whose params are sometimes HTML.** | 2.1 | Add an `html` tagged template returning a string (drop-in) → use for new/touched code, convert `fold`/`opt`/rows first, add an XSS render test. |
| P15 | **Converting `Date` to `HH:MM`/day ad hoc** (`getHours`, `toISOString().slice`); no time-zone policy; `end <= start` = past midnight; magic minute defaults. | 5.2, 5.3, 5.4, 5.5 | Add `D.hmOf`, named default constants and documented clock rule in dates.js/schedule.js → replace copies file by file. |
| P16 | **Ordered `take() \|\| take()` parser chains; hard-coded calendar sources and busy contributors.** | 6.4, 14.3 | Wrap existing rules into RULES/SOURCES/BUSY arrays with no behaviour change → new rules/sources register there. |
| P17 | **God modules and closed registries** (app.js, editors.js; `ACT`/`SUBMIT`/`CHANGE`/`LIVE`; many order-dependent document listeners). | 12.3, 12.4, 12.6 | Add `actions(kind, map)` with one dispatcher; app.js forwarders stay until each module self-registers → extract one seam per PR. |
| P18 | **Module-level view state mutated from app.js; renders with side effects; shared helpers living in views.** | 12.6, 12.7 | Views export intent functions and re-export helpers from new modules → move writers in, then make renders pure. |
| P19 | **Full `main.innerHTML` redraw propped up by heuristics** (scroll anchoring, typed-text restore, ghost rows, `stale`). | — (U-conventions) | Keep for existing screens; do not extend the heuristics → new components use keyed partial updates. |
| P20 | **Appending dated override blocks to style.css; `!important`.** | 13.1, 13.3 | Add `@layer` order and "edit in place" rule now → fold one component per PR, screenshot-checked. |
| P21 | **Hand-synced release metadata and hand-kept lists** (`app-version`/`CACHE`, sw.js `FILES`, package.json test list). | 7.1, 7.3, 8.3 | Add tests that fail on mismatch while lists still exist → derive the version and use a test glob. |
| P22 | **Monolithic, order-dependent e2e script needing an external Playwright; grab-bag unit file.** | 8.4, 8.6, 8.7 | Extract a harness, add new tests as small files, move old blocks out when touched. |
| P23 | **Docs that mix plan, progress and reference and go stale; perf numbers claimed but only logged.** | 11.1, 11.4, 8.5 | Mark OVERHAUL.md historical and move decisions to one reference doc; assert perf budgets. |
| P24 | **Overloaded/historical names** (`kind`, `push`, `routine`, reminders, apple, emoji, feed_keys). | 14.4 | Leave wire names, add a glossary → rename JS-side names with aliases when touched. |
| P25 | **US-only M/D numeric dates in quick add.** | — (L-conventions) | Keep but document; a `dateOrder` setting is the plug-in point. |

### 3. SSOT map

| Concept | SSOT today (file) | Problem | Should be |
|---|---|---|---|
| App version | index.html:7 **and** sw.js:2 (hand copy); read in app.js:903, settings.js:53, 91 | Two copies, forgotten bumps, regex parse (7.1) | index.html only; sw.js derives it; VERSION exported from one module |
| Precache file list | sw.js:3-5 `FILES` (hand list) | Unchecked vs module graph (7.3) | Test-derived from the import graph |
| Unit / e2e test entry | package.json `scripts.test` list; tests/browser.cjs + external Playwright | New file skipped; e2e not in npm (8.3, 8.4) | `node --test tests/`; `npm run test:browser` |
| Web deploy | push to main → GitHub Pages | No gate, check or rollback doc (7.2, 7.4, 7.5) | CI/pre-push gate + Releasing section in CLAUDE.md |
| Cloud deploy / shared libs in functions | js/{reminders,recur,dates,applesync}.js, cp'd to gitignored functions/*/lib by setup-*.sh | Silent drift, no build stamp (3.3) | One deploy script with build hash; files marked/moved to js/shared/ |
| Vendor libraries | vendor/hebcal.js (version also in README), vendor/supabase.js (undocumented) | No provenance (7.6) | vendor/README.md |
| Supabase URL + key, project ref | js/config.js:3-5 | REF in 3 scripts, sed-parsed by install.sh, .temp tracked (2.5) | js/config.js + derived supabase/env.sh |
| VAPID subject / Keychain names | none (remind/index.ts:19; main.swift:112, install.sh x3) | Hard-coded copies (2.5) | Secret/push_config; one shell variable via Info.plist |
| Database tables, RLS, RPCs | supabase/schema.sql | Migrations far from tables, no version (9.6) | Same file, sectioned, with `schema_version` |
| Record envelope + validity | js/merge.js:1, 8 and schema.sql:31-32 | Limits differ; rejects silently dropped (1.5) | js/merge.js (or record.js) with limits; SQL mirror + parity test |
| Newest-wins tie-break | js/merge.js:10-15 **and** schema.sql:34 | They disagree (1.4) | merge.js canonical; SQL mirrors; parity test |
| Clock semantics of `u` | none (device, server and email clocks) | Skew wins conflicts (1.7) | Documented in merge.js; server clamp; HLC |
| Pull cursor / outbox (`sv`, `dirty`, `owner`) | js/sync.js | Skips rows (1.3), multi-tab loss (1.6), cross-account upload (1.2) | Same, made commit-safe, multi-tab-safe, owner-aware |
| Tombstone shape | js/store.js:68 (`del:1`); schema.sql in 3 styles; tests use `del:true` | Inconsistent (1.9) | merge.js `tombstone()` + SQL `is_live()` |
| Record kinds and shapes | none (literals in ~12 files, SQL, TS) | No registry (9.3) | js/kinds.js |
| New-task record shape | editors.js:142 `build`, :149 `fromClaude`, app.js:724 `addTask`, schema.sql:125-128 `add_mail`, applesync.js:88, 98 | Drift; Tasks box drops fields (4.2) | model.js `newTask()` |
| Task semantics (kind, due, day, late, leftover) | js/model.js | Re-derived in rituals, reminders, schedule, replan, editors, SQL, widget (3.2, 4.1, 4.3) | model.js; outside consumers read a denormalized field |
| Record id prefixes (`j:`, `plan:`, `wrap:`, `tf:`, `h:`, `mail:`, `r:`) | none (inline literals; `hid` in editors.js, `tfid` in today.js; KINDS.prefix unused) | Typos create duplicates (9.2) | js/ids.js |
| Settings keys and defaults | store.js, schedule.js, reminders.js, daytime.js, editors.js, mac/index.ts | Scattered, frozen into record (9.1) | js/settings.js |
| Device-only key-value (`planner.*`, theme) | js/store.js:4-7; keys spread over sync/app/views; theme also in settings | No registry (9.4, 14.4) | js/local.js with key registry |
| Backup file format | written app.js:716, read store.js:89 | Split (9.4) | js/backup.js |
| Helper key scheme + tables | js/sync.js:123-133; feed_keys/mail_keys/widget_keys; mac/index.ts; install.sh | 5 implementations, 3 shapes, no revoke (2.2, 2.4) | `helper_keys` + `helper_who`; js/keys.js |
| Integration status / heartbeat / version | `apple.seen/info`; main.swift VERSION + Info.plist; none for Gmail/widget | Upgrades invisible (10.1) | `helper_status` + CURRENT versions module |
| Apple sync field ownership + merge | js/applesync.js `KINDS`, `reconcile` | `'r:'` re-hardcoded in mac/index.ts:58 | Same; prefixes used from KINDS |
| Which events sync to Apple + window | store.js:60, mac/index.ts:78-79, schema.sql:296, editors.js:382, main.swift:166 | 4 rules, 2 windows → data loss (1.1, 3.4) | js/applesync.js `eligible`, `WINDOW` |
| Priority mapping / `dailyplanner:` mark | main.swift:43-45, 77-82; applesync.js:38, 46 | Prose-only in OVERHAUL | Documented in HELPERS.md |
| What rings, and when | js/reminders.js `due()` | Cloud copy lacks Hebrew matcher (3.1); digest uses raw date (3.2) | Same file, deployed with deps; uses model.js |
| Repeat rules | js/recur.js (+ matcher in jewish.js) | Widget copy (3.5), cloud missing matcher (3.1) | recur.js with explicit matcher; widget gets results server-side |
| Jewish calendar | js/jewish.js | `toDate(d).getDay()` instead of `D.dow` | Same |
| Date strings, arithmetic, formatting | js/dates.js | UTC copy in settings.js:46, `p2`/weekday copies (5.5) | dates.js |
| `HH:MM` ↔ minutes, durations | schedule.js `mins/hhmm`; durations nowhere | Copies, two duration formats (5.5) | dates.js + one fmt module |
| Time-zone / clock policy | none (device, location, owner tz) | Wrong prep cutoff (5.3) | Documented in dates.js; one `hmOf` |
| Events on a day (per-day split) | js/agenda.js `eventsOn` | Own-event split wrong (5.1); reminders re-expands | `splitByDay` + SOURCES registry |
| Busy / free time | js/daytime.js (rules in schedule.js) | ai.js `problems` has own rules (5.2, 5.4) | daytime.js only; default lengths as constants |
| Working hours, buffer, defaults | schedule.js `WORK_DEFAULTS` | `prepMin` in daytime.js; 30/60/15 inline | schedule.js constants |
| Kinds of day + routine blocks | js/regular.js | Mixed with UI; "routine" clash with checklist (14.2, 14.4) | daykinds.js (pure) + UI module |
| Quick-add grammar | js/quickadd.js (also mailreview.js) | Implicit rule order (6.4) | RULES table |
| Mail "is task?" / thread identity | schema.sql:106-113; mail/script.js:35-36 + mailreview.js:14-25 | `notes` text format is an unwritten contract | Structured `from` field; documented |
| Claude prompts, quota | supabase/functions/ai/index.ts (output re-validated in js/ai.js — intentional) | Quota race (2.3) | Same + atomic `ai_take` |
| Screens / routes | app.js VIEWS, NAMES, TABS, tabOf, MENU; more.js; plan.js; settings.js MORE | 7 places (12.5) | js/routes.js |
| Action names → handlers | app.js `ACT`, `SUBMIT`, `CHANGE`, `LIVE` | Closed, partly unguarded (12.3) | ui.js `actions()` registry |
| HTML escaping / safe colors | ui.js `esc`, `color` (manual) | Habit, not mechanism (2.1) | `html` tagged template |
| Dialog / toast primitives | ui.js `sheet`, `toast`, `download` | — | Keep |
| Icons | ui.js `PATHS` (chrome); glyphs.js + emoji.js (items) | Two registries; "emoji" misnamed | icons.js naming |
| Task row / event row markup | editors.js:522 `taskRow`; event rows in 3 places | Duplication (12.2, 12.6) | js/rows.js |
| Theme mode / color tokens | app.js `modeOf` + settings.js `themePick`; style.css:2-24 re-set later and copied in JS/HTML/manifest | Stale copies (13.1, 13.2) | theme.js + CSS tokens in one `@layer` |
| Product docs | README.md | Stale (11.2) | README with current features |
| Helper install/upgrade docs | README (stale), OVERHAUL notes, app.js:634-690 sheets | Missing/contradictory (11.3) | docs/HELPERS.md + deploy matrix |
| Design decisions / conventions / SSOT map | OVERHAUL.md §2 (buried); CLAUDE.md (untracked) → missing docs/CODEBASE-REVIEW.md | Dangling, stale (11.1, 11.4) | Committed CLAUDE.md + docs/CODEBASE-REVIEW.md |
