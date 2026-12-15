# Harness actions and checks

<!-- Made by `npm run harness:docs` from harness/actions.mjs. Do not edit by hand. -->

Use actions as `{"do": "<name>", ...params}` and checks as `{"check": "<name>", ...params}` in a scenario's `steps`.
Any step may also have `"only": ["phone"]` (run on those devices only), `"shot": true` (screenshot after it) and `"note"`.

## Actions

| Name | What it does | Parameters | Real Safari |
|---|---|---|---|
| `open` | Open the app at a route, like typing the address or tapping a link from outside (a full page load). | `route`: hash route, e.g. '#/tasks' (default '#/today'). See ROUTES in harness/lib.mjs | yes |
| `link` | Open a deep link the way an iOS Shortcut, Siri or the widget does (a full page load of the app with that hash). | `link`: the part after the address, e.g. '#/add?kind=task&text=Call%20mom&time=3pm' | yes |
| `tab` | Tap a tab in the bottom bar. | `name`: Today | Tasks | Calendar | Notes | More | yes |
| `menu` | Open the ☰ menu (top left) and tap an item in it. | `item`: Today | Tasks | Calendar | Projects | Lists | Notes | Journal | Zmanim | Settings | yes |
| `edgeSwipe` | Swipe in from the left edge of the screen (opens the menu on a phone). | `distance`: pixels to drag (default 230) | no |
| `back` | Go back, like the browser back gesture. | – | no |
| `reload` | Reload the page (like reopening the app). | – | yes |
| `scroll` | Scroll until some text is on screen, or to a vertical position. | `text`: text to bring into view<br>`y`: or: pixels from the top | no |
| `tap` | Tap (or click, on the Mac device) something on screen. | `text`: visible text to tap<br>`label`: or: its accessible name (aria-label / button name)<br>`selector`: or (last resort): a CSS selector<br>`exact`: true for an exact text match<br>`nth`: which match, from 0 (default the first visible) | yes |
| `type` | Type into a text field (it is focused first; existing text is replaced). | `into`: the field: its label, placeholder or a CSS selector<br>`text`: what to type<br>`enter`: true to press Return after | yes |
| `key` | Press a key on the keyboard (Mac device), e.g. "n" to add, "Escape". | `key`: Playwright key name | no |
| `quickAdd` | Add something the everyday way: tap an Add button on Today, type into the Add box, optionally pick Task/Event/Note, tap Add. | `text`: what to type, e.g. 'Dentist tomorrow 3pm'<br>`kind`: task | event | note (optional)<br>`submit`: false to leave the sheet open (to check the preview) | yes |
| `tick` | Tick a task done (taps its round checkbox). | `title`: the task title as shown | yes |
| `swipeRow` | Swipe a task row sideways with a finger (right = done, left = move). | `title`: the task title as shown<br>`direction`: right | left<br>`distance`: pixels (default 160) | no |
| `offline` | Turn the network off or back on (airplane mode). | `on`: true = offline, false = back online (default true) | no |
| `wait` | Wait some time, or until some text shows up. With a scenario "clock", time passes on the fake clock. | `ms`: milliseconds<br>`for`: or: text to wait for (up to 10 s) | yes |
| `advance` | Move the clock forward (needs "clock" in the scenario): e.g. to cross midnight or finish a focus timer. | `minutes`: how far to move | no |
| `screenshot` | Save a screenshot now (every run also saves one at the end and at any failure). | `name`: a short label | yes |

## Checks

| Name | What it checks | Parameters | Real Safari |
|---|---|---|---|
| `see` | Check some text is visible on screen (including an open sheet or toast). | `text`: the text<br>`exact`: true for exact match | yes |
| `notSee` | Check some text is NOT visible on screen. | `text`: the text<br>`exact`: true for exact match | yes |
| `value` | Check what is typed in a field. | `into`: label, placeholder or CSS selector<br>`equals`: expected text | yes |
| `route` | Check which screen is open (the hash in the address). | `is`: expected hash or its start, e.g. '#/tasks' | yes |
| `record` | Check what was really saved on the device (the records in localStorage), e.g. a task with its parsed date and time. | `where`: fields that pick the record, e.g. {k:'task', title:'Call mom'}; a string starting with ~ means 'contains'<br>`has`: fields it must have, e.g. {time:"15:00", kind:"day"}; "@today"/"@tomorrow" for dates, "@set"/"@unset" for any value/none, "~x" for contains<br>`count`: or: how many records must match (0 = none) | yes |
| `noErrors` | Check no JavaScript errors happened so far on this device (every run also checks this at the end). | – | yes |
| `noOverflow` | Check nothing sticks out sideways (no horizontal scrolling at phone width). | – | yes |
| `menuOpen` | Check whether the ☰ menu is open. | `is`: true (default) or false | yes |

## Devices

- `phone`: iPhone 15 size, Chromium, real touch events (swipes work)
- `safari`: iPhone 15 size, WebKit (Safari engine); taps work, swipes fall back to mouse drags
- `mac`: Mac window, Chromium, mouse and keyboard
- `realsafari`: the real Safari app on this Mac (WebDriver; needs Safari > Develop > Allow Remote Automation). No request blocking or fake clock: local runs only, sync is off

## Routes

`#/today` · `#/today/zmanim` · `#/tasks` · `#/tasks/projects` · `#/calendar` · `#/lists` · `#/notes` · `#/notes/journal` · `#/more` · `#/settings` · `#/settings/account` · `#/settings/reminders` · `#/settings/apple` · `#/settings/email` · `#/settings/widget` · `#/settings/claude` · `#/settings/shortcuts` · `#/settings/backup` · `#/settings/about`
