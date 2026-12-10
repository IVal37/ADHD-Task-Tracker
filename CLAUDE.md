# Sidedoor (working name)

A task tracker for people with ADHD. A home-screen web app (PWA) with a Supabase backend.
Its one job: get the user from "stuck" to "doing something useful" in under 15 seconds.

Read `docs/SPEC.md` before any feature work. `docs/LAUNCH.md` covers the paid tier; ignore it until Phase 8.

## Stack

Vite, React, TypeScript (strict), plain CSS with custom properties, Dexie (IndexedDB), supabase-js, vite-plugin-pwa, Vitest, Playwright. Node 22+.
Do not add Tailwind, a component library, an icon pack, a state library or an animation library. Ask before adding any other dependency.

## Commands

Create these npm scripts in Phase 0 and keep them working:

- `npm run dev`, `npm run build`, `npm run preview`
- `npm run check`: typecheck, lint and unit tests. Must pass before every commit.
- `npm run e2e`: Playwright at 390x844 (phone) and 1280x800
- `npm run db:test`: runs `supabase/tests/schema.test.ts`, which checks the SQL rules in PGlite, with no Docker

## Layout

- `src/lib/`: pure logic, no React and no network. `repeats.ts` and `suggest.ts` are finished and tested. Change them only with a failing test first. Imports there keep the `.ts` extension, so set `allowImportingTsExtensions`.
- `src/data/`: Dexie, the outbox and sync. The only place that touches Supabase.
- `src/screens/`: `Now`, `List`, `Repeats`, `Settings`
- `src/ui/`: shared components. `src/styles/tokens.css`: the only file that contains colour values.
- `src/copy.ts`: every user-facing string, so Spanish can be added later. The app name lives here once.
- `supabase/`: migrations and Edge Functions

## Rules that are easy to break

1. **One lit thing.** Each screen has at most one element using `--lit`. It marks where to look next. Never use that colour for decoration, status or branding.
2. **Saving a task is one field and one action.** Never require a category, date, estimate or account to save.
3. **Local first.** Every tap updates IndexedDB and the screen at once. The network is never awaited before the UI changes.
4. **Check-in answers never leave the device.** No Supabase table, analytics event or log may contain mood or energy.
5. **Nothing piles up.** A missed repeat is replaced by the next one. Never show overdue counts, streaks that can break, or red.
6. **Days are strings.** Use `localDay()` for "today". Never call `new Date()` to decide which day a task belongs to.
7. **Every new table ships with RLS, a policy and an explicit `grant` in the same migration.** Without the grant, Supabase returns error 42501. A table only the server touches gets RLS, no client policy, and a grant to `service_role` only.
8. **The repo is public.** Only the Supabase URL, the `sb_publishable_` key and the public VAPID key may reach the client. Everything else is an Edge Function secret.
9. **Plan checks happen on the server.** The client may hide a Plus button, but the Edge Function decides.

## Design

Tokens, type and wireframes are in SPEC section 5. Follow them exactly, and match `docs/design-reference.html`. Do not introduce:

- gradients, glass effects, glows, soft grey card shadows, or grids of identical rounded cards
- purple or indigo accents, cream backgrounds with serif headlines, near-black with a neon accent
- emoji, sparkle icons, mascots, confetti, illustrations, all-caps labels, pill badges
- motion the user did not trigger, shimmer loaders, toasts that stack
- modals, except to confirm deleting the account

After any UI change, take a phone-size screenshot in both themes and look at it. Ask: "Where does my eye land first?" If it isn't the lit element, fix it before moving on.

## Copy

Plain verbs, sentence case, no exclamation marks. Say what happened and what to do next.
Never mention failure, laziness, discipline or falling behind. Never claim to treat or diagnose ADHD.
Buttons keep one name everywhere: Add, Start, Done, Stop here, Something else, Not today.

## Working style

- Work one phase at a time, in SPEC order. Start each phase in plan mode and wait for approval.
- Use one branch per phase, with small commits. Keep schema changes in their own commit, before the feature that needs them.
- A phase is finished when every "Done when" line passes, with tests. Then stop and report what was tested and what still needs a real phone.
- If Supabase, Stripe or iOS behaves differently from the spec, check the current docs, follow them, and update the spec in the same commit.
- If something needs an account, key, domain or payment, stop and ask. Those steps belong to Izaak.
