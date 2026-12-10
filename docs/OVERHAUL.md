# Daily Planner overhaul: audit, plan and progress

This file tracks the "productivity command center" overhaul: what was found in the audit, the decisions made, what is
done, what is left, and the known limits. Newest progress is at the bottom of each section.

## 1. Audit (2026-12-10)

### What exists

- A static PWA with no build step and ES modules (`js/`, `js/views/`). The views are Today, Calendar, Tasks/Projects,
  Lists, Notes and Settings, shown in a 7-tab bottom bar.
- Data is flat records `{id, k, u, del}` kept in localStorage (`store.js`). The newest change to each record wins
  (`merge.js`).
- Sync (`sync.js`) uses Google sign-in and Supabase. The `push` RPC keeps the newest version of each row, and
  Realtime triggers pulls. Pending changes sit in `planner.dirty` until the server has them.
- The Supabase schema (`supabase/schema.sql`) has row-level security on every table. Helpers (Mac, Gmail script,
  widget) each sign in with their own random key, and only the SHA-256 hash of each key is stored.
- Two Edge Functions:
  - `ai` is Claude (Anthropic key kept as a function secret, an allowlist, and a limit of 200 calls a day).
  - `remind` sends Web Push reminders. It runs every minute from pg_cron and uses the same `js/reminders.js` as the app.
- The Mac helper (`mac/main.swift`) is an EventKit program that launchd runs every 15 minutes. It can only read
  calendars. It uploads 31 days back to 366 days ahead of Apple Calendar events with the `put_apple` RPC, and only
  when something changed.
- Gmail to tasks: an Apps Script in each Gmail account calls the `add_mail` RPC, which keeps only emails that look
  like tasks (`mail_is_task`).
- Widget: a Scriptable script reads the `widget_data` RPC with a read-only key.
- Tests: 24 unit and PGlite schema tests (`npm test`) and a Playwright end-to-end test of the app against a fake
  Supabase client (`tests/browser.cjs`). Everything passed at the start of this work.

### Suspected problems checked against the code

| # | Suspected problem | Verdict | Where |
|---|---|---|---|
| 1 | Morning planning disappears after 11 AM | **Confirmed.** The card only shows when `getHours() < 11`. | `views/today.js` |
| 2 | Morning planning moves every overdue task to today by default | **Confirmed.** Each overdue row starts set to `'today'`. | `rituals.js planDay` |
| 3 | Evening planning moves unfinished tasks to tomorrow by default | **Confirmed.** Rows start set to `'tomorrow'`. The Wrap up button was removed from Today, but `wrapDay` still exists. | `rituals.js wrapDay` |
| 4 | Rescheduling overwrites the original due date | **Confirmed.** A task has a single `date` field, so it is both the deadline and the planned day. Swipe left, "Move all to today", the planning rituals and Claude's `update` all overwrite it. | model |
| 5 | Choosing Later removes the date completely | **Confirmed.** It sets `date: null`. | `rituals.js` |
| 6 | Completing a repeating task through Claude or the rituals skips the repeat logic | **Confirmed.** Both set `done` directly, so the repeat ends. | `ai.js apply`, `rituals.js` |
| 7 | Claude's scheduling actions are not checked for conflicts | **Confirmed.** `cleanActions` checks the shape of each action, not whether it collides with events or rest days. | `ai.js` |
| 8 | Unknown durations count as 30 minutes without saying so | **Confirmed.** The timeline uses `t.dur \|\| 30` and Claude's prompt says "about 30". Neither shows it is a guess. | `today.js`, `ai/index.ts` |
| 9 | "Free" gaps only show when they are 90 minutes or longer | **Confirmed.** | `today.js timeline` |
| 10 | Free time before the first and after the last appointment is missing | **Confirmed.** Gaps are only measured between two items. | `today.js timeline` |
| 11 | Apple Calendar data goes stale while the Mac sleeps | **Confirmed, and it can't be fixed fully.** The helper only runs while the Mac is awake. `updated` changes only when the events change, so the app cannot tell a quiet calendar from a sleeping Mac. | `main.swift`, `put_apple` |
| 12 | The Claude readiness check does not prove the service works | **Confirmed.** `ai.ready()` only checks that someone is signed in. `ping` checks the allowlist and that a key is set, not that Anthropic accepts the key. | `ai.js`, `ai/index.ts` |
| 13 | Imported Apple Calendar events can notify twice | **Confirmed.** `reminders.js due()` sends a push for every timed Apple event, and Apple Calendar already alerts for the same events. | `reminders.js` |
| 14 | Too many main navigation tabs | **Confirmed.** There are 7. | `app.js TABS` |
| 15 | Events that cross midnight, and daylight-saving changes | **Partly confirmed.** Apple events are split by day correctly. A planner event ending after midnight (22:00–01:00) is placed wrongly on the timeline (`lastEnd = 60`), and the "Next" card can work out its end incorrectly. Daylight saving is fine for Apple events (epoch seconds) and for push reminders (`epoch()`). | `today.js`, `agenda.js` |

Found during the audit as well:

- **Sync can lose an edit.** When the server already holds a newer version, `push` ignores the incoming row
  (newest wins), but the app still clears its pending change. The newer copy then comes back, so an edit made
  offline with an older clock is silently lost. This only happens when two devices edit the same record. It is rare,
  but Apple Reminders sync adds a third writer, so it matters more now. **Reduced** by having Reminders sync patch
  only the fields that changed in Apple (see section 2).
- **Deleting a record drops its fields** (`{id,k,del:1}`), so a deleted task no longer has its external id. Reminders
  sync therefore keeps its own mapping table (`apple_base`) instead of reading ids from deleted records.
- **Security is fine for now.** There are no privileged keys in client files: `config.js` holds only the publishable
  key, and the service role key and Anthropic key are function secrets. The functions return CORS `*` but check the
  JWT or the hashed key. `mail_is_task` and `add_mail` treat email as data. Claude gets the planner as JSON inside the
  user turn, so text from emails or notes could try to steer it. The proposed actions are checked (`cleanActions`)
  and the user still taps Apply, so a planted instruction can at most propose changes; they now also get conflict
  checks.

## 2. Decisions

1. **The deadline is now separate from the planned work time.** `task.due` (and optionally `dueTime`) is the deadline.
   `task.date`/`task.time` is when you plan to work on it. Existing data needs no migration step:
   `dueOf(t) = 'due' in t ? t.due : t.date`. A task saved before this change keeps treating its date as its deadline
   until it is next moved, and moving it writes `due` explicitly first. That makes the change reversible and means
   nothing is written in bulk. Everything that reschedules (swipe, rituals, Claude, the scheduler, Replan) goes
   through `model.moveTo`/`model.unschedule`, which never touch `due`.
2. **One way to complete a task.** `model.completeRecs(t)` returns the records to write when a task is finished:
   repeating local tasks roll forward, and Apple Reminders tasks are only marked done because Apple handles their
   repeat. The checkbox, swipe, focus, rituals and Claude all use it.
3. **Apple Reminders runs through the Mac helper, with Apple as the source of truth.**
   - The helper (EventKit) sends a snapshot of the selected lists. It covers open reminders plus those completed in
     the last 30 days.
   - The new `mac` Edge Function compares that snapshot with the planner's reminder-linked tasks and the last-synced
     copy (`apple_base`) in a three-way merge (`js/applesync.js`, a pure function with unit tests).
   - The function then patches only the Apple-owned fields of the planner records (title, notes, due, due time,
     priority, done, list) and returns operations for the helper to apply in Apple (create, update, complete, delete).
   - The planner's own fields (planned day and time, estimate, focus history, project) are never sent to Apple.
   - When both sides changed the same field, Apple's value wins and the planner's value is kept in a visible
     conflict note on the task, so nothing is lost silently.
   - Reminders made in the planner carry `dailyplanner:<id>` in their URL field. If an acknowledgement is lost, the
     next snapshot still matches them, so nothing is created twice.
   - Deletions are soft (the records can be recovered on the server for 180 days). They only happen when the
     snapshot is complete, and they are skipped entirely if a single run would remove more than 30% of the linked
     reminders.
4. **Calendar writes are limited to events Daily Planner owns.**
   - The helper creates a **Focus Blocks** calendar for work sessions, and can create, move and delete events there
     and events the planner created in other calendars (also marked with `dailyplanner:` URLs).
   - Existing appointments are only ever read. The planner never moves, edits or deletes them.
   - Planner-owned events are left out of the read-only feed so they don't show twice.
5. **The helper becomes a long-running agent.** It runs a cycle every 60 seconds and right after any EventKit change,
   instead of once every 15 minutes. Every call records `apple.seen`, so the app can tell "nothing changed" from "the
   Mac is asleep" and show how fresh the data is. A Refresh button in the app asks for a quicker cycle (within about
   15 seconds while the Mac is awake).
6. **Apple Shortcuts can't run without the Mac.** iOS Shortcuts can read Reminders and call a URL, so a Shortcut
   could send a snapshot from the iPhone. It cannot run on a schedule without a personal automation, and it cannot
   receive changes back without a lot of fragile glue. This is documented as a later option (Phase 4), not built.
7. **No paid infrastructure is added.** The new function runs on the Supabase free tier: about 1 call a minute while
   the Mac is awake, roughly 45k a month against a quota of 500k.

## 3. Phases and progress

Legend: ✅ done and tested · 🧪 done, tested only with mocks or fakes · ⏳ in progress · ⬜ not started · ✋ needs the
user (deploy, permissions, real devices)

### Phase 1: Foundation and Apple integration (code done 2026-12-10, deploy pending)
- ✅ Audit (above)
- ✅ **Deadline vs planned work** (`js/model.js`). Tasks have a `due` that moving never changes. Old tasks keep
  working with no migration. The task form has Due, Work on and Time. Rows show "Due Fri · Work on Wed". Tasks view
  groups: Overdue (by deadline), Left from before (planned day passed, deadline not), Today, Next 7 days, Later, Inbox.
- ✅ **One way to finish tasks** (`model.completeRecs`), used by the checkbox, swipe, focus, rituals and Claude.
  Repeats roll forward, and the deadline moves by the same gap. Apple Reminders tasks are only marked done, because
  Apple handles their repeats.
- ✅ Bugs fixed, each with a regression test (`tests/model.test.js`, `tests/unit.test.js`, `tests/browser.cjs`):
  - #1 Plan your day shows all day.
  - #2 and #3 The rituals default to "Leave it".
  - #4 Moves keep the deadline.
  - #5 "Later" keeps the deadline.
  - #6 Completion goes through the repeat logic.
  - #7 Claude's proposals are checked for overlaps with appointments, Shabbos/Yom Tov, past times and work planned
    after its deadline. A proposal with a problem shows a warning and starts unticked.
  - #8 Unknown lengths say "length not set" and are sent to Claude as guesses.
  - #9 and #10 Free blocks of at least 20 minutes (setting `minBlock`) inside working hours (`dayStart`–`dayEnd`,
    default 8 AM–10 PM). They include the time before the first item and after the last, keep a buffer (default 10
    minutes) and are tappable to add something.
  - #12 Claude's buttons appear only after the function answers a health check. The check verifies that the
    Anthropic key is accepted; a pass is kept for 6 hours, a failure is retried after 5 minutes.
  - #13 Apple Calendar events no longer get a second notification from the planner. There is a setting to turn
    them back on.
  - #15 Events that run past midnight end at midnight on that day's timeline.
- ✅ Erev Shabbos and Yom Tov: free time ends an hour before candle lighting (setting `prepMin`). Rest days show
  no free work blocks.
- ✅ Quick add understands "by Thursday" and "due Friday" (a deadline, not a work day), and "probably takes an
  hour", "for 45 min" and "~2h" (an estimate). With Reminders on, new tasks go to the default Reminders list.
- 🧪 **Apple Reminders, two-way**:
  - Merge: `js/applesync.js`, with 16 scenario tests.
  - Database: `apple_base`, `apple_patch` (writes only Apple's fields, never over a newer edit) and
    `apple_linked`, tested in PGlite.
  - Cloud: the `mac` function.
  - Helper: version 2. It is long-running, checks in every minute and on any EventKit change, reads and writes
    Reminders, and has `--selftest` and `--dry-run`.
  - Settings: on/off, lists to sync, default list, Refresh, last check-in, and errors and held-back deletions.
  - **Tested only with mocks:**
    - The Swift helper compiles and its self-test passes.
    - `--dry-run` was not run, because a terminal launch waits on a macOS permission prompt.
    - Nothing has touched real Reminders yet.
- 🧪 **Apple Calendar**:
  - Freshness and a stale warning on Today and in Settings.
  - Refresh.
  - "Also in Apple Calendar" on planner events (one-time events only), kept in step both ways.
  - A Focus Blocks calendar on request.
  - The helper refuses to edit or delete any event without its `dailyplanner:` mark.
  - Not yet run against real calendars.
- ✋ **Deploy, which needs your OK**, in this order:
  1. Push to GitHub Pages. The app works with the old helper and old schema: it reads `apple` with `*`, and the
     new settings are simply unused.
  2. Download a backup in Settings, then run `supabase/setup-ai.sh` (for the new health check and prompt) and
     `supabase/setup-mac.sh` (schema additions, which are all additive, and the `mac` function).
  3. Reinstall the helper with `mac/install.sh`. It keeps the saved Mac key. When asked, allow Calendar access, and
     Reminders access once you switch Reminders on.
  4. In Settings > Apple Calendar and Reminders, turn on Reminders and pick the lists.

### Phase 2: Simpler interface (built 2026-12-10)
- ✅ Phase 1 deployed 2026-12-10:
  - The `mac` and `ai` functions are deployed.
  - Helper 2.0 is installed and running.
  - Reminders sync is verified live: 11 reminders from 3 lists imported, with due dates, times and repeats intact.
  - Writing to Apple Calendar is verified live: a test event created in the app appeared in Home within 8 s and
    linked back.
  - Still to verify: completing a reminder from each side.
  - Added afterwards: automatic Apple Calendar (`settings.acalAuto`). New one-time events go to the chosen
    calendar, and switching it on also sends upcoming ones.
- ✅ **Today** (`views/today.js`):
  - **Now and Next card.** It shows what is happening now: an appointment, a focus session, or free time ("1 h 30
    min until 2:50 PM", tap to add). It also shows the next commitment with a countdown.
  - **Top 3.** These come from `model.topTasks`, which is deterministic. The order is: past the deadline, then due
    today, then planned for today, then priority or starred. Tasks with a set time are on the timeline instead.
  - **Fit line.** It compares free working time with the estimated work planned for today, says how many lengths
    are guesses, and says when the plan is bigger than the time.
  - **Timeline.** It contains the free blocks. "Also today" holds the rest of today's tasks.
  - **Folded sections, remembered across visits.** These are overdue and left from before, the daily checklist,
    habits and the journal.
  - **Still visible:** the zmanim card, the stale-Apple warning, Plan your day and tefillin.
- ✅ **Navigation: Today / Plan / More.**
  - Plan has a switch for Tasks, Calendar and Projects, and remembers the one last open.
  - More has tiles for Lists, Notes, Journal, Zmanim and Settings.
  - Keys 1–3 switch tabs.
- Tests:
  - Top 3 ranking (unit).
  - In the browser: three tabs; Plan remembering its screen; folds starting closed and being remembered; the Top 3
    contents and order.

### Phase 3: Intelligent scheduling (built 2026-12-10)
- ✅ Phase 2 deployed 2026-12-10 (version 2026.12.10-3).
- ✅ **Scheduling engine** (`js/schedule.js placeTasks`). It is deterministic and pure:
  - Order: earliest deadline first, then urgency.
  - Each task goes into the first free block that fits, on or before its deadline.
  - A task past its deadline is placed as soon as possible, and its deadline stays as it is.
  - It keeps the buffer between items.
  - Tasks marked "Can be done in parts" (`task.split`) get work sessions across several blocks. These are saved
    as events (`session: true`, `task: id`) and go to the Focus Blocks calendar when that is on.
  - Anything that cannot fit before its deadline is reported, not forced.
  - Fixed appointments only ever count as busy time.
  - Free time comes from the new `js/daytime.js`, which Today uses as well: working hours, no Shabbos/Yom Tov,
    and the prep buffer before candle lighting.
- ✅ **Replan** (`js/replan.js`):
  - Scope: today's untimed or past-time work, leftovers, overdue tasks, and anything due within 3 days.
  - Horizon: 7 days.
  - Proposals are ticked by default; "doesn't fit before its deadline" is shown as a warning with no action;
    "Move to Later?" starts unticked.
  - Apply writes everything as one change, and Undo reverses it.
  - It opens from Top 3, from the overload line ("See what fits"), and automatically after Plan your day, so the
    morning plan is: choose, then approve the fit.
- ✅ **What should I do now?** (`schedule.pickNow`). In free time, the Now card names the most pressing task that
  fits before the next commitment, says why ("it is due today, and it fits in the 50 min you have before Dentist"),
  and offers Start (focus timer) or Open.
- ✅ Claude is still used only for reading text and for estimates. The scheduling has no AI in it.
- Tests:
  - Unit: placement (deadline order, never after a deadline, splitting only when allowed, leftover room) and the
    pick-now reason.
  - Browser: Replan after the morning plan places work inside today's free time and before the Shabbos prep
    cutoff, leaves appointments untouched, and Undo restores everything.

### Phase 4 — Execution (done 2026-12-10)
- ✅ **Focus mode** (`js/focus.js`): countdown or Stopwatch; the countdown starts at what is left of the estimate.
  +5 and +15 minutes while it runs. When time is up it does not just stop: it logs the time and asks Done, +5,
  +15 or Stop, even if the app was closed when it ran out. "Estimate 1h · so far 1h 10m" turns red when you go over.
  Each run's minutes are added to the task's `spent`.
- ✅ **Learned estimates** (`model.history`, `model.planLen`): from finished tasks with focus time. Once 5 of them
  had estimates, the median of actual divided by estimate stretches plans for tasks you estimate (never
  shortening them). Tasks with no estimate get a guess from like tasks: same project, then a shared tag, then all.
  Replan and Today's fit line use these numbers and say why ("since you usually need 1.5× your estimate").
- ✅ **Links** (`app.js` LINKS): `#/add?text=…` (filled in, saved only on Add), `#/task/<id>`, `#/focus/<id>`,
  `#/replan`, `#/now`. Settings > Shortcuts and Siri has copy buttons and how to set them up with Open URLs. Task
  reminders open their task.
- ✅ **Widget**: medium and large widgets have a + that opens Add, and tapping a task opens it. Existing widgets
  need setting up again (Settings > Phone widget) to get this.
- ✅ **Notification ownership and quiet hours** (`js/reminders.js`, shared by the cloud `remind` job):
  - Quiet hours: nothing rings inside them, with an option to still ring for events.
  - "Ring for tasks from Apple Reminders": Apple already alerts at their due time; switch this off to keep just
    Apple's alert.
  - Settings spells out who rings for what.

### Phase 5 — Refinement (done 2026-12-10)
- ✅ **Email review** (`js/mailreview.js`): tasks from email wait in "From email to review" on Today and Tasks,
  not in the Inbox. Each can be Kept, done today, dismissed as not a task, or left for later.
  - Deadlines are read on the device: the earliest date on a line with due, deadline, by, before or until, counted
    from the day the email came. The line it came from is shown, and it can be unticked. Nothing from email goes to
    Claude for this.
  - Threads: replies (Re:/Fwd:, same sender) show as one, and keeping or dismissing it clears the rest. The Gmail
    script now sends the thread id, so a new install makes one task per conversation.
- ✅ **Projects** (`js/projectplan.js`):
  - ✨ Break into tasks: Claude (`ai` function, mode `project`) proposes ordered tasks with minutes. Only the
    project's name, notes, deadline and task titles are sent. You tick which to add.
  - Plan it over the days: the open tasks, in order, spread out up to the deadline (or two weeks), with a cap on
    time per day (1, 2 or 3 h, or as much as fits). Shown as proposals through the same sheet as Replan.
- ✅ **Evening review**: from 6 PM (or 2 hours before the end of the working day), Today shows Review your day. It
  covers what got done (focus time against estimates), what is left (nothing moves unless you pick it), and
  tomorrow (events, planned work against free time, or that it is a day of rest).
- ✅ **Performance**: `store.all` keeps lists by kind until the next change, and checking for incoming sync changes
  no longer serializes everything. With 3,000 extra tasks, Today draws in about 55 ms and Tasks in about 110 ms
  (browser test).

## 4. Known limitations

- Apple data only moves while the Mac is awake and signed in. An iPhone-only change in Reminders reaches the planner
  the next time the Mac wakes up.
- EventKit's handling of a completed repeating reminder isn't documented in detail. The helper marks it complete and
  re-reads it, and if Apple has moved it to its next date, that date comes back into the planner. This needs checking
  with a real repeating reminder.
- Sync between devices keeps the newest version of each record. Two devices editing the same task while both offline
  can still lose the older edit (see the audit).
