# Sidedoor: product and build spec

Written 6 December 2026. "Sidedoor" is a working name: when the front door (the dreaded task) is stuck, go in the side.

## 1. What we are building

People with ADHD often know exactly what to do and still can't start. Most task apps answer with more list. Sidedoor answers with one place to look.

It has four parts:

1. **Capture.** Type or speak a thought and it's saved. Sorting is optional.
2. **Repeats.** Daily, weekly and monthly tasks put themselves back on the list at the right time.
3. **Now.** Three taps about energy, mood and time, then two suggestions: one easy, one bigger.
4. **Avoid mode.** Name the task you're dodging, and the app uses that urge to get other important things done.

**Not in version 1:** projects, tags, subtasks, shared lists, calendar sync, themes to customise, chat. Each adds setup, and setup becomes a way to avoid the work.

## 2. Why it works this way

| Finding | What we do about it | Strength |
|---|---|---|
| Adults with ADHD said starting is hard even when they know what to do, setup is too complicated, notifications add load, and organising the app can replace doing the task [1] | One-field capture, no required setup, one daily nudge at most | 22 interviews |
| Shown 13 design ideas, people most often chose a "brain weather" view, company while working, pause days and gentle streaks [1] | Check-in, rest days, a total that never resets | 20 people, our tally |
| Sensitivity to delay and low perceived task value helped explain the link between ADHD symptoms and procrastination [2] | Short tasks first, instant visible completion | Survey of 640, not cause and effect |
| Adults with ADHD carried out fewer of their own real-life intentions [3] | Repeats return by themselves; capture takes seconds | Clinical study |
| Tasks people escape into are hands-on, familiar, visibly progressing and clearly finished [4] | The scoring prefers those traits when energy is low | Clinician's observation |
| Putting off one big task can drive useful work on others ("structured procrastination") [5] | Avoid mode | An essay, not a trial |

Two honest limits:

- Avoid mode is a reasonable bet, not proven treatment. The same clinician [4] calls this "sneaky avoidance", because the priority task still isn't done. So avoid mode favours tasks that matter, and later offers a tiny piece of the avoided one.
- The visual rules in section 5 are design judgement, guided by W3C's [cognitive accessibility guidance](https://www.w3.org/TR/coga-usable/). Test them with real users.

## 3. Screens and behaviour

Three tabs, always in the same place, always with text labels: **Now**, **List**, **Repeats**. The capture bar sits above the tabs on every screen except Doing. Settings is a text link at the top of List and Repeats.

### 3.1 Capture

- One field, "What's on your mind?", and a mic button. Enter or **Add** saves immediately as a one-time task.
- After saving, the bar shows the task with four choices for 8 seconds: **One time** (selected), **Daily**, **Weekly**, **Monthly**. One tap changes it. Ignoring it is fine. The field is already clear and focused for the next thought.
- Choosing Daily, Weekly or Monthly turns the task into a repeat anchored to today, so it shows today and next refreshes tomorrow, in a week or in a month. A due date is dropped. The saved task is soft-deleted and the repeat makes its own copy, because copy ids are derived from the repeat; choosing One time again restores the original task.
- If the words already made another rule ("every 3 days"), none of the four is selected and the bar shows the rule.
- The field is not focused when the app opens, so the keyboard never covers Now. On a phone, "type" includes the tap into the field.
- `parseCapture(text, today)` understands plain phrases. It is a small rule-based parser, not AI. If unsure, keep the text as typed.

| Typed or spoken | Result |
|---|---|
| `call mom tomorrow` | One time, "call mom", due tomorrow |
| `take meds every day` | Daily, "take meds" |
| `trash every thursday` | Weekly on Thursday, first shows on the next Thursday |
| `pay rent monthly on the 1st` | Monthly on day 1 |
| `water plants every 3 days` | Interval of 3 days |
| `gym on weekdays` | Daily, Monday to Friday |
| `read Daily Stoic` | One time, unchanged. "Daily" only counts as "every day", or as the last word |
| `email Sam friday` | One time, due on the coming Friday |

A weekday name on that same weekday: a repeat starts today (`trash every thursday` typed on a Thursday shows now), while a due date means next week (`email Sam friday` typed on a Friday), because people say "today" for today. "Today" is the user's day, so at 1 am it is still the day before.

- `guess(title)` fills in effort, minutes and hands-on from a short keyword list (dishes: easy, 5 minutes, hands-on; taxes: hard, 60 minutes, desk). Unknown words stay empty; the suggestion code assumes medium and 20 minutes. Anything the user sets wins. Guesses fill gaps when a task is read; they are never stored or synced, so the row editor shows unset fields as unset.
- `?add=some text` in the URL opens the app with the field filled in, then leaves the URL, so a reload doesn't fill it again. It never saves without a tap. Android's share menu and app shortcuts use this. iOS supports neither for web apps [6].

### 3.2 Voice

The mic must work on an iPhone home-screen app, where browser speech recognition has a history of being present but failing [7]. Use three layers:

1. **Keyboard dictation.** The field is a normal text input, so the phone's own dictation key always works. Nothing to build.
2. **Browser speech** (`SpeechRecognition`). Try it when the mic is tapped. If it errors, or gives no start event within 2 seconds, remember that on this device and use layer 3 from then on. Checking that the API exists is not enough.
3. **Cloud transcription.** Record with `MediaRecorder` (up to 60 seconds), send to the `transcribe` Edge Function, return text. Safari records MP4 and Chrome records WebM, so accept both. Requires sign-in. Free accounts get 60 clips a month.

Layer 2 is marked as failed on a device only for a missing start event, `service-not-allowed`, `audio-capture` or `language-not-supported`. Hearing nothing or a refused mic is not a device failure. While the browser is still asking to allow the mic, wait 20 seconds for the start event, not 2. Offline, don't try. The tap that finds layer 2 failing carries on into layer 3, if the device can use it. Layer 3 needs sign-in; without it, a failed device gets the dictation hint. Tapping the mic again stops the recording, which also stops by itself at 60 seconds.

Voice text goes into the field for a quick look before Add. Cloud voice leaves off a single closing full stop. If nothing was heard, say "Didn't catch that. Try again or type it." If the phone is offline or signed out, point to the keyboard's dictation key.

### 3.3 List

```
 Done today: 3                Settings

 Daily                               2
 [ ] Take meds
 [ ] Dishes
 ─────────────────────────────────────
 Weekly                              1
 [ ] Trash                 until Wed
 ─────────────────────────────────────
 Monthly                             0
 Nothing left this month
 ─────────────────────────────────────
 One time                            9
 [ ] Email landlord          tomorrow
 [ ] Return shoes
 ... 3 more rows
 Show 4 more
```

- Four sections in fixed order, each its own full-width band with a large heading and 32px between bands. Sections never reorder. Custom intervals go under Daily up to 6 days, Weekly from 7 to 27, and Monthly from 28.
- At most 5 rows per section, then "Show N more". Sort by due date, then important, then oldest. A repeat's copy sorts by its last day; no date sorts last.
- The label on the right reads "today", "tomorrow", a weekday within 6 days, or a date. A past due date reads "today": nothing is ever shown as overdue. A repeat's copy reads "until Wed", or nothing if it ends today.
- A section's number counts open, unhidden tasks. Empty sections say "Nothing left today", "Nothing left this week", "Nothing left this month" and "Nothing here yet".
- **Done today: N** is a button. It lists today's finished tasks with their boxes ticked; unticking one reopens it.
- Tap a section heading to fold it. The app remembers.
- Tap the box to complete it. The row stays for 4 seconds with **Undo**, then leaves.
- The box and the title are separate controls. Tap the title to open the row in place: first step, time (5, 20, 60), effort (easy, medium, hard), important, due date, repeat, **Not today**, **Not needed**. One row open at a time.
- **Not today** hides the task until tomorrow and counts as one pass (`skips`). **Not needed** sets it to `dropped`; a repeat still returns next period. Both stay for 4 seconds with **Undo**.
- On a repeat's copy there is no due date, and the repeat line shows the rule with a link to Repeats. After first step, time, effort or important changes, the row asks "Keep this for next time?" with **Every time** and **Just this one**. Ignoring it means just this one.
- A task passed over 3 or more times shows one quiet line when opened: "Make it smaller, or let it go?"

### 3.4 Repeats

Where rules are managed, separate from the things to do. Grouped Daily, Weekly, Monthly, Custom. Each row shows the title and a plain rule, such as "Every Thursday". Tap to edit, pause or delete.

- Custom means a rule counted in days. Groups with nothing in them are not shown. Daily sorts by name, Weekly by day (Monday first), Monthly by day of the month, Custom by length.
- The editor holds the name and the schedule. First step, time, effort and important are set from a copy in List with **Every time**. A new name also goes on the current copy.
- How often: Daily (choose the days; at least one), Weekly (one day), Monthly (day 1 to 31) or Custom (every 2 to 365 days). Changes save on each tap. While the row stays open, choosing the first schedule again puts everything back as it was, and the row doesn't move to another group until it is closed.
- A paused rule stays in its group and reads "Every Thursday. Paused."
- **Delete** needs no confirmation. The row stays for 4 seconds with **Undo**, which brings back the rule and its open copy.

How refresh works is already written in `src/lib/repeats.ts`:

- Each occurrence has a first day and a last day. When a new period starts, a new one appears and any unfinished old one becomes `lapsed`. There is never more than one open copy.
- The day turns over at 4 am by default, not midnight. The user can change it.
- The 31st means the last day of shorter months.
- Ids are derived from the repeat and the date, so two phones create the same row, not two.
- **Call `refresh()`** on open, when the app regains focus, after a sync, and when `localDay()` changes while open. No server job is needed.
- **On creating** a repeat, set `starts_on = firstOccurrence(repeat, today)`.
- **On changing a schedule**, set `starts_on = firstOccurrence(repeat, tomorrow)`, and shorten the current occurrence so `expires_on` is no later than the day before that. A rule counted in days keeps its gap: it starts on the later of tomorrow and the last copy's first day plus the new number of days.
- **On resuming** a paused repeat, reopen the current occurrence if pausing had lapsed it: the latest copy, when it is `lapsed` and its last day hasn't passed.

**Changing the day start** (Settings, midnight to noon) must never turn today back into yesterday. If the new hour would, the old hour stays in use on this device until the new one reaches the same day.

### 3.5 Now

**Check-in.** One question at a time, inside the lit area. Each tap moves on.

1. "How's your energy?" Flat, OK, Charged
2. "How's your head?" Low, Stressed, Scattered, Fine
3. "How long have you got?" 5 minutes, 20 minutes, An hour

"Just pick something" skips all three and assumes OK, Fine, 20 minutes. Answers last 3 hours or until the day turns over. They are stored in IndexedDB only. Expiry is checked on open, on return, when the day changes and after a tap, never on a timer, so the screen doesn't change by itself.

A quiet line at the top reads "Done today: N" once something is finished. If every open task is hidden by **Not today**, Now says "That's everything for today."

**Two suggestions.** The first is the one to start with, and the only lit thing. It is usually the easier one, but a task due today can put a harder one first.

```
 ┌───────────────────────────────────┐
 │                                   │  lit
 │  Refill meds                      │
 │  5 minutes, easy                  │
 │                                   │
 │  [ Start ]                        │
 └───────────────────────────────────┘

   Or something bigger
   Email landlord                Start

   Something else     Avoiding something?

   Due today: Pay rent
```

- `suggest()` in `src/lib/suggest.ts` does the picking. It is deterministic, so the same inputs give the same answer.
- Low energy favours easy tasks, and the second is never harder than medium. High energy gets a warm-up and a hard one. Low or stressed lowers the bar by one step.
- If the second pick is also easy, its label reads "Or this one".
- If nothing fits the time, `justStart` is true and the label reads "Just 5 minutes of it".
- The line under the first task reads like "5 minutes, easy". Unknown values are left out.
- **Something else** passes both picks for this check-in and adds one to `skips`, at most once per task per day. When everything has been passed: "That's everything. Start again, or rest." **Start again** asks the three questions again, which also ends avoid mode.
- Deadlines are never hidden by low energy. Anything due today that isn't a pick appears as one plain line.
- Empty list: "Nothing here yet. Add one thing that's on your mind."

**Avoid mode.** "Avoiding something?" opens the user's open tasks, important ones first, inside the lit area: five, then "Show N more". Tap the one being dodged. It is also left out of the "Due today" line.

- It leaves the suggestions. A quiet line reads "Leaving alone: Taxes", with **Undo**.
- The other picks now come from tasks that are important or due soon, when there are at least two. The difficulty goes up one step if energy is OK or better.
- After 2 completed tasks, the quiet line becomes an offer, once: "Two minutes of Taxes?" with **Start** and **Not today**. If the task has no first step, ask "What's the very first move?" with one field, which may be left empty. The offer is not lit. **Not today** works as it does in List, with **Undo** for 4 seconds, and ends avoid mode.
- If the avoided task is due today or tomorrow, the line says so from the start: "Leaving alone: Taxes, due tomorrow". Be honest, not loud.
- Avoid mode ends when the check-in expires, or when the user taps Undo.

**Doing.** Start opens a screen with nothing else on it: no tabs, no capture bar.

```
   Refill meds
   First: open the pharmacy app

   ████████████░░░░░░░░░░

   [ Done ]
   Stop here              Add a thought
```

- The bar fills over the estimated time (20 minutes if unknown, 5 for "Just 5 minutes of it", 2 for the avoid offer), with no numbers unless tapped. When full it stops. No alarm.
- Doing has its own address, `#/doing`, and is remembered on the device, so a reload picks the bar up where it was. The phone's back button works as **Stop here**.
- **Stop here** returns to Now and keeps the task open. The line reads "Started. That counts."
- **Add a thought** opens the capture field, saves, and returns, without the One time to Monthly choices. This catches distractions without leaving.
- Keep the screen awake while Doing, where supported.
- **Done** gives one 200ms movement, then new suggestions and "Done today: 4".

**Rest day.** A link under the suggestions, **Rest today**. Until the day turns over, Now shows only things due today, and no nudge is sent. There is no check-in: the screen reads "Resting today." with **Undo**, the first task due today is lit with **Start**, and any others sit below it. With nothing due, nothing is lit. It syncs as `rest_on`, because the server sends the nudge.

### 3.6 First run

Shown only on a device with no tasks and no repeats. A reload resumes the step it was on.

1. If it's an iPhone browser tab, show how to add it to the home screen first, with "Continue in browser" below. Safari and the installed app do not share storage [6], so tasks added before installing would be left behind. "Continue in browser" must also say plainly that Safari deletes a site's data after 7 days without a tap on it [10]; the installed app is exempt. The app asks for persistent storage on open, but WebKit does not document that this lifts the 7-day limit.
2. "What's one thing on your mind?" Save it, or **Skip**.
3. "Want any of these to come back by themselves?" Take meds, Dishes, Trash, Laundry, Pay bills. Nothing preselected. **Add these** or **Skip**. Each shows its rule, anchored to today as in 3.1: meds and dishes daily, trash and laundry weekly, bills monthly.
4. Land on Now. No tour, no account.

From Phase 7, step 2 also has a **Sign in** link, for someone who already has an account. It is not lit, and a build without sync leaves it out. It shows the same email and code form as Settings, in place of the field, with **Back**. Signing in to an account that holds tasks or repeats says "Bringing in your tasks." until the first sync ends, then ends first run and lands on Now. If that sync fails, it lands on Now anyway and the next sync fills it in. A new account carries on with step 2.

### 3.7 Settings

Account and sync, day start time, daily nudge, theme (system, day, dusk), lower contrast for the lit area, beta counts, export everything as JSON, delete account, and links to About, Privacy and Send feedback. Nothing in Settings is lit. Daily nudge arrives in Phase 6; theme, lower contrast, beta counts and the links in Phase 7.

- Theme and lower contrast belong to the device, not the account: they don't sync, aren't exported and stay after sign-out. They apply before the first paint, so the app never flashes the other theme.
- **Beta counts** is a checkbox, on by default, with one line saying what is counted and a link to Privacy. Turning it off also drops counts not yet sent. A build without sync leaves it out.
- **Send feedback** opens an email to the address in `copy.ts`.

- Signed out, **Account and sync** takes an email (**Send code**), then the code (**Sign in**). Signed in, it shows the address, whether everything is synced, and **Sign out**.
- **Sign out** removes the account's tasks, repeats, check-ins and synced settings from the device, and stops nudges to it. What is only about the device stays, and the next open is an empty Now, not first run. If something hasn't synced, it says so in place, with **Stay signed in** and **Sign out anyway**.
- **Export everything** works signed out. The file holds tasks, repeats and synced settings: no check-ins, nothing deleted.
- **Delete account** asks first, in the app's one modal. It needs a connection and a live session. Only once the server has deleted the account is the device cleared.

**Daily nudge:** off by default, one a day, at a time the user picks, in half hours. On iPhone it only works after adding to the home screen [6], so hide the option until then. The text is generic, because lock screens are public: "Two small things are ready when you are." The push itself carries nothing. Tapping it opens Now, unless a task is under way.

- It needs an account, because the server sends it. Signed out, the section says to sign in.
- The time belongs to the account, and each device subscribes itself. On a second device the section says "Nudges go to your other device.", with **Send them here too**. If no device is subscribed, it offers **Turn on** instead.
- The time and **Turn off** apply to the whole account.
- Turning it on needs a connection. The other changes work offline and sync.

## 4. Architecture

```
 PWA (static files on GitHub Pages)
   screens ── src/lib (pure rules)
      │
   Dexie: tasks, repeats, checkins*, settings, outbox     * never synced
      │
   sync ── Supabase: Auth, Postgres with RLS, Edge Functions, Cron
```

**GitHub Pages**

- Deploy with GitHub Actions on push to `main`: run `check`, build, publish.
- Read the Vite `base` from an environment variable: `/<repo>/` at first, `/` once the custom domain is on.
- Pages has no server routing. Use hash routes: `#/now`, `#/list`, `#/repeats`.
- `/about` and `/privacy` are static pages built from `about/index.html` and `privacy/index.html`, under the same base (`/<repo>/about/` until the domain is on). The service worker must not answer them with the app. Their prose lives in those files rather than `copy.ts`, so a translation copies the whole page; the app name and feedback address still come from `copy.ts` at build time.
- **New versions.** A new service worker waits. List, Repeats and Settings then show one quiet line, "A new version is ready.", with **Update**. Never on Now, Doing or first run; never lit. Ignored, the new version arrives when the app is next fully closed.
- **Connect the custom domain before inviting anyone.** Home-screen installs, local data and push permission are tied to the web address. With the domain in place, changing hosts later is only a DNS change.
- GitHub does not allow Pages to host commercial software as a service [8]. It is fine for the free beta. Phase 8 moves hosts before charging.

**Sign-in**

- Optional until the user wants sync, cloud voice or the daily nudge. Before that, everything is on the device. A build without `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` has no account section, and one without `VITE_VAPID_PUBLIC_KEY` has no nudge setting.
- Use a 6-digit emailed code (`signInWithOtp`, then `verifyOtp`), not a magic link. A link opens in Safari, which leaves the installed app signed out.
- The code only appears if the email templates include `{{ .Token }}`. Edit both the Magic Link and Confirm Signup templates. New free projects can't edit templates on Supabase's built-in email [9], so set up custom SMTP first.
- On first sign-in, upload everything on the device. Update the profile's time zone from the browser (from Phase 6, kept current after that too). If the account already holds tasks or repeats, its day start, nudge time and rest day win; a new account takes the device's.
- The project sets the code's length (6 by default, up to 10), so the field accepts 6 to 10 digits.
- The device remembers which account it syncs with, separately from the session. Writes are queued from the first moment of an open. If a session ends and can't be renewed, local data stays and Settings asks to sign in again, to the same address only.
- Signing out uses the `local` scope, so other devices stay signed in.

**Sync**

- Writes go to Dexie and an `outbox` row in one transaction. Flush when online, on focus and after each write.
- Creates are inserts that ignore duplicate ids. Updates send only changed fields. Retrying is always safe.
- A lapse is sent with the condition `status = 'open'`, so a phone that was offline can't undo a completion.
- Pull rows with `updated_at` after the newest one already pulled (the server's clock), minus 2 minutes of overlap, and skip rows with a pending outbox change; if any were skipped, ask from the same point next time. If the last pull was over 30 days ago (the device's clock), replace local data with a full pull after flushing, keeping unsent changes. The API returns at most 1000 rows a request, so pulls are paged.
- Order on open: flush, pull, `refresh()`. Offline: just `refresh()`. A slow network holds `refresh()` back for 3 seconds at most.
- A change the server will never accept (Postgres error classes 22 and 23) is dropped, so it can't block the ones behind it. Anything else is tried again.
- A pulled day start is applied the same way as one changed on this device (3.4), so today never moves back.
- The last change to reach the server wins, per field. That is enough for one person with two devices.
- On sign-out, flush, then clear local data. If unsynced changes remain, say so first.
- Known limits: if two devices change the same repeat's schedule while both are offline, both copies stay until the older one expires. The same starter repeat ticked in first run on two devices appears twice after they sync; from Phase 7, signing in from first run (3.6) avoids this for someone returning.

**Database:** the files in `supabase/migrations/`, applied with `npm run db:push`. Deletes are soft (`deleted_at`). A weekly cron job removes tasks deleted more than 30 days ago.

**Edge Functions**

| Function | Who can call it | Does |
|---|---|---|
| `transcribe` | Signed-in user | Rejects over 2 MB or not WebM or MP4, then checks the cap with `take_usage` (the plan is read on the server: 60 a month free, 1,000 on Plus), sends audio to a speech API and returns text. Stores nothing. A clip the speech API fails on still counts: there is no giving one back |
| `send-nudges` | Cron, with a shared secret | Every 5 minutes, claims whoever is due (below), which sets `last_nudged_on`, sends each of their devices an empty web push with `npm:web-push`, and deletes dead subscriptions. Logs only counts |
| `delete-account` | Signed-in user | Deletes the auth user; everything else cascades |
| `count` | Anyone, with JWT verification off | Adds beta counts with `add_count`. Ignores any user token. Checks the install id, day, event and number. Logs only how many rows |
| Paid functions | See LAUNCH.md | Phase 8 only |

Restrict CORS to the app's own addresses, listed comma-separated in the `ALLOWED_ORIGINS` secret. Never log titles, audio or transcripts.

**Who gets a nudge:** `claim_nudges` takes everyone whose local time is less than 15 minutes past their nudge time, who hasn't been nudged for that day and isn't resting, and who has a subscribed device. It marks them nudged in the same statement, so two runs can't both send. A push that then fails is not tried again that day: once matters more than at least once. Days turn over at the user's day start. A time zone the database doesn't know is skipped.

**The cron job** reads the project's address and the shared secret from Supabase Vault, as `project_url` and `nudge_secret`, because the repo is public. `send-nudges` has JWT verification off in `supabase/config.jsonc` and checks the secret itself.

**Speech provider:** start with Groq `whisper-large-v3-turbo`, [listed at about $0.04 per hour of audio](https://lumevoice.com/blog/best-speech-to-text-api/). It handles English and Spanish. Keep the provider behind one function so it can be swapped.

**Keys:** use `sb_publishable_` and `sb_secret_` keys. The older `anon` and `service_role` keys are being retired. Hosted Edge Functions receive the secret keys as `SUPABASE_SECRET_KEYS`, a JSON object; read `default`. Secret names can't start with `SUPABASE_`.

## 5. Design

`docs/design-reference.html` shows Now and List in both themes. Open it before building any screen and match it.

**The idea: a lit doorway at dusk.** The whole interface is quiet blue-grey. One area is lit, the colour of a lamp behind a door, and it is always the next thing to do. Colour carries no other meaning, so nobody has to learn a code.

### Tokens

| Token | Day | Dusk | Use |
|---|---|---|---|
| `--ground` | `#DFE6EC` | `#1F2D40` | Page |
| `--band` | `#EEF2F5` | `#293950` | Section bands, fields |
| `--ink` | `#1B2B3D` | `#E6ECF2` | Text |
| `--quiet` | `#4A5C70` | `#A9B8C9` | Secondary text |
| `--edge` | `#6F8194` | `#7488A0` | Checkbox and field borders |
| `--lit` | `#FFC940` | `#FFC940` | The one lit area |
| `--lit-soft` | `#E3D3A0` | `#CDBB86` | Replaces `--lit` in lower contrast mode |
| `--on-lit` | `#1B2B3D` | `#1B2B3D` | Text and solid buttons on lit |
| `--on-solid` | `#FFFFFF` | `#FFFFFF` | Text on a solid button on lit |

All text pairs measure at least 5.4:1 and borders at least 3.1:1. In Day, the lit area also needs a 2px `--on-lit` border, because yellow on pale grey is weak for low vision.

What is lit on each screen: the check-in, avoid list or first suggestion on Now, the Done button on Doing, **Add these** in first run once something is ticked, the Add button only while the capture field has text. While Add is lit, anything else lit drops to `--band`. List and Repeats have nothing lit at rest.

### Type

One family: **Atkinson Hyperlegible Next**, drawn by the Braille Institute for telling letters apart. Self-host it with `@fontsource-variable/atkinson-hyperlegible-next`.

| Role | Size and line height | Weight |
|---|---|---|
| Task on Now and Doing | 34/40 | 650 |
| Section heading | 24/30 | 650 |
| Task row, body, field | 18/26 | 450 |
| Secondary | 16/22 | 450 |

Nothing is smaller than 16px. Sentence case everywhere. Left aligned everywhere. Use rem, so phone text settings work.

### Shape and layout

- One column, 560px maximum, on desktop too. Empty space stays empty.
- Spacing steps: 4, 8, 16, 32, 64. Screen edges 20px.
- The lit area runs to the left edge of the screen with square corners, like a doorway. On Now it grows to fill the free height, with its text and Start button at the bottom, near the thumb. Bands are full width. Buttons have a 6px radius. No shadows.
- Touch targets are at least 48px high. The main action sits in the lower half of the screen.
- Icons: only the mic and the checkmark, drawn as inline SVG.

### Motion and sound

- Motion only answers a tap, lasts 200ms or less, and moves one thing. Under `prefers-reduced-motion`, state changes are instant.
- The Doing bar moves in steps, once a minute, not continuously.
- No sound.

### Accessibility

WCAG 2.2 AA. Full keyboard use, a visible 3px focus ring in `--ink`, real buttons and checkboxes, and labels for screen readers. Announce saves politely with `aria-live`. The 8-second and 4-second choices stay open while focused, and the same actions remain available on the row afterwards.

## 6. Build phases

Each phase ends with something usable on a phone. Run `npm run check` and `npm run e2e` at the end of every phase.

**Phase 0: live skeleton.** Scaffold, tokens, fonts, three empty tabs, manifest, icons, deploy workflow.
Done when: the Pages address loads, installs on a phone, opens without browser bars, and `check` runs in CI.

**Phase 1: data on the device.** Dexie tables matching the SQL, `repeats.ts` and `suggest.ts` wired in, `parseCapture` and `guess` with tests.
Done when: supplied tests pass; every row of the capture table is a test; moving the clock forward 40 days leaves at most one open copy of each repeat, and exactly one when it's live that day (a weekday repeat rests at the weekend).

**Phase 2: capture and List.** Section 3.1 and 3.3, plus browser speech.
Done when: from a cold open, a typed task is saved in two actions (type, Add); it works in airplane mode; a 100-task list still shows at most 20 rows at rest.

**Phase 3: Repeats.** Section 3.4, and the day start setting from 3.7.
Done when: daily, weekly, monthly and interval tasks appear and lapse correctly in end-to-end tests with a faked clock, including a schedule change, a pause and a 1 am open.

**Phase 4: Now, avoid mode, Doing, first run.** Section 3.5 and 3.6. This is the heart of the app, so spend the most design time here.
Done when: open to Start takes 4 taps or fewer with a check-in and 2 without; only one element uses `--lit` in every state, checked by a test; avoid mode never suggests the avoided task except in its one offer; a fresh open reaches Now with no account, and an iPhone browser tab sees the install step first.

**Phase 5: accounts and sync.** Apply the migration in its own commit, then sign-in, outbox, pull, export, delete account.
Done when: `db:test` proves one user can't read or change another's rows, upgrade their own plan or reset usage; two browsers converge after both edit offline; deleting the account leaves no rows.

**Phase 6: cloud voice and nudges.** `transcribe`, the voice fallback, web push, `send-nudges`.
Keep the profile's time zone current. Phase 5 only saves it at first sign-in, so after travel a nudge would come at the wrong hour. Each time a signed-in device syncs (on open, on return and on reconnect), if its time zone differs from the profile's, it sends the new one. Checking only on open would miss an installed app that is resumed rather than reopened. With two devices in different zones, the one that synced last wins.
Done when: voice works from an installed iPhone app and an Android phone; the cap returns a clear message; a nudge arrives once, at the right local time, on both; after a device changes time zone, its next open or return updates the profile.

**Phase 7: beta ready.** Theme and lower contrast from 3.7, accessibility pass, error and empty states, update prompt for new versions, a one-page site at `/about`, privacy page, feedback link, and beta counts.
**Sign in** from first run (3.6). Today a returning user on a new device has to finish first run before reaching Settings, and any starter repeats ticked on the way appear twice.
Beta counts: a `count` Edge Function adds to a (random install id, day, event) row in a new `beta_counts` table that clients can't read. The only events are:

- opened: each open, and each return to the app
- added: a task saved from the capture field, including first run and Add a thought. Starter repeats don't count
- checked in: the third answer, or Just pick something
- started: any Start, including the avoid offer and a rest day
- done: any completion, from Doing or from List. Unticking doesn't subtract
- avoid mode used: a task picked in the avoid list. Undo doesn't add another

The day is the user's day (`localDay()`). Counts wait on the device, and go up as totals on open, on return and when back online, so offline use is counted too. The install id is a random id kept on the device: never linked to an account, kept through sign-out, and never sent with a user token (call the function with plain `fetch`, not `functions.invoke`). An iPhone browser tab and the installed app have separate storage, so they count as two installs. Settings has an off switch; counts are on by default and testers are told. Delete the table's rows when the beta ends.

Error states: a browser that won't let the app store anything gets one plain screen saying so; a screen that crashes shows "Something didn't load." with **Reload**; a save that doesn't go through says "Couldn't save that. Try again." in one shared line, where a new message replaces the old one; Account says when the phone is offline.
Done when: no axe violations; VoiceOver can add, start and finish a task; a first-time user gets to their first Done without help; a returning user signs in from first run and lands on Now with their tasks and no repeat doubled.

**Stop here.** Run the beta in LAUNCH.md. Build Phase 8 only if the numbers say so.

**Phase 8: paid tier.** Specified in LAUNCH.md.

## 7. Starting the build

1. Put these files in an empty GitHub repo, keeping the folders. On GitHub's free plan the repo must be public to use Pages.
2. Open it in Claude Code, turn on plan mode, and paste:

> Read CLAUDE.md and docs/SPEC.md fully. Plan Phase 0 only. List any step that needs me (accounts, keys, settings) first. Don't write code until I approve the plan.

3. For each later phase, start a fresh session:

> Read CLAUDE.md and docs/SPEC.md. Phases 0 to N are done. Plan Phase N+1, including its tests, and tell me about anything in the spec that looks wrong or unclear before you start.

**What Izaak must do himself**

| Before | Step |
|---|---|
| Phase 0 | Create the repo. In Settings, Pages, choose GitHub Actions as the source |
| Phase 5 | Create a Supabase project. Set up an email provider such as Resend and enter it as custom SMTP. Edit the two email templates. Buy the domain, which the email provider also needs. Check that Email OTP length is 6. Run `npx supabase login`, `npx supabase link`, `npm run db:push` and `npm run functions:deploy`. Set the `ALLOWED_ORIGINS` function secret, and the GitHub repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` |
| Phase 6 | Create a Groq API key with a monthly spending limit, and set it as the `GROQ_API_KEY` secret. Run `npx web-push generate-vapid-keys`. Set the `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (a `mailto:` address) secrets, and the GitHub repository variable `VITE_VAPID_PUBLIC_KEY`. Make a long random string and set it as the `NUDGE_SECRET` secret. In the SQL editor, run `select vault.create_secret('<the string>', 'nudge_secret');` and `select vault.create_secret('https://<ref>.supabase.co', 'project_url');`. Run `npm run db:push` and `npm run functions:deploy`. Test on a real iPhone and a real Android phone |
| Phase 7 | Choose the feedback email address. Review the About and Privacy pages. Before switching addresses, sign in and sync on the old `github.io` install, because local data is tied to the address. Point the domain at Pages and turn on Enforce HTTPS. Add the domain to the `ALLOWED_ORIGINS` secret. Run `npm run db:push` and `npm run functions:deploy`. Test VoiceOver on a real iPhone, and watch a first-time user reach Done. Invite testers only after this |

## Sources

1. ["Understanding Challenges of Task Management for Adults with ADHD"](https://arxiv.org/html/2603.17258v1), 2026 preprint. Preference counts are our tally of its Table 4.
2. ["What are you waiting for?"](https://cris.huji.ac.il/en/publications/what-are-you-waiting-for-roles-of-motivation-goal-orientation-and/), Hebrew University, survey of 640 adults.
3. [Prospective memory and procrastination in adults with ADHD](https://link.springer.com/article/10.1007/s12402-018-0273-x).
4. [Procrastivity and adult ADHD coping](https://www.psychologytoday.com/us/blog/rethinking-adult-adhd/202007/procrastivity-aka-sneaky-avoidance-and-adult-adhd-coping), Psychology Today.
5. John Perry's structured procrastination essay, [discussed here](https://psychologytoday.com/nz/blog/dont-delay/200804/structured-procrastination-when-all-else-fails).
6. [iOS web app compatibility notes](https://firt.dev/notes/pwa-ios/), Maximiliano Firtman.
7. [WebKit bug 225298](https://bugs.webkit.org/show_bug.cgi?id=225298) and an [Apple developer forum report](https://developer.apple.com/forums/thread/748048). We found no confirmation that it's fixed, so test on a device.
8. [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).
9. [Supabase changelog](https://supabase.com/changelog), including the [explicit grants change](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically) and [new API keys](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys).
10. WebKit's [tracking prevention](https://webkit.org/tracking-prevention/) and [storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/) pages.
