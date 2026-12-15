# Daily Planner: instructions for Claude sessions

Static, no-build ES-module PWA served from GitHub Pages (push to `main` = deploy). Data is flat records in
localStorage, synced through Supabase. See `README.md` for the product and `docs/CODEBASE-REVIEW.md` for the
codebase map, where each Single Source of Truth (SSOT) lives, and which conventions to reuse or phase out.

## Before you plan any change or PR: read these priorities

Re-read this section every time, before planning, and check the plan against it.

1. **Elegant.** The solution solves the problem completely, directly and simply. Prefer deleting or reusing code to
   adding code. Reuse the existing SSOT for a concept (see the SSOT map in `docs/CODEBASE-REVIEW.md`) instead of
   defining it again.
2. **Small blast radius.** Design the change so it touches as little as possible and cannot quietly break other
   flows. Prefer additive changes and strangler-fig replacement (new path beside the old one, move callers over,
   then remove the old path) to rewrites.
3. **Tight scope.** Atomic commits (one logical change each), sensible PR scopes, and user-meaningful but tightly
   scoped arcs. An arc is the smallest set of features that lets the user-facing feature be tested end to end for
   real: in the real app, in a real browser, against real data paths. Not mock-ups, simulations or unit tests alone
   (those are welcome as extras, never as the proof).
4. **Double review for risky work.** Anything with real risk of downstream bugs (sync, merge, schema/RLS, the
   service worker and versioning, record shapes, date/time rules, helpers that write to the database) is reviewed
   twice before it ships: once by a team of review agents, and once by you reading the full diff yourself.

## Before opening a PR or pushing to main: review the code

- Read the whole diff yourself, line by line, against the priorities above and the conventions in
  `docs/CODEBASE-REVIEW.md`.
- For risky work (priority 4), also run a review with agents (for example `/code-review`) and fix what it finds.
- Run `npm test`, and test the user-facing feature end to end before calling it done (with the harness only when the owner asks; see below).

## Testing like a real user: the harness

`docs/HARNESS.md` explains the test harness: real browser engines at iPhone and Mac size, driven like a person
(tap, type, swipe, Shortcut links, offline), checking the screen and what was really saved. Read it before testing
a user-facing change. Its actions and checks are listed in `docs/HARNESS-ACTIONS.md` (generated from
`harness/actions.mjs`, the single source of truth; never edit the doc by hand). Its safety guard blocks every request to
outside sites, so it never touches the owner's account.

**Run the harness only when the owner asks for it.** Don't run it on your own after a change or before a push; when
it would help, say so and offer to run it. Cloud runs (`npm run harness:cloud`, the real Supabase
project with the test account) are always started by the owner, never by Claude.

## Project facts that are easy to get wrong

- Every push that changes the app bumps `app-version` in `index.html` AND `CACHE` in `sw.js` to the same value, and a
  new js file must be added to `FILES` in `sw.js`.
- Supabase changes (schema, functions, cron) need the user's OK, one exact command at a time.
- Never write test data into the user's real account, send pushes to their phone, touch their real calendar, or spend
  Claude API credits without asking.
