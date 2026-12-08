# Sidedoor: paid tier and launch plan

Prices checked 6 December 2026. This is general information, not legal, tax or financial advice.

## 1. Free and Plus

The rule: everything that gets someone unstuck is free. Plus covers things that cost money to run or save extra effort.

| Free, always | Plus |
|---|---|
| Unlimited tasks and repeats | **Break it down:** turns a scary task into 3 to 5 small first steps |
| Check-in, suggestions, avoid mode | **Brain dump:** talk for up to 2 minutes, get a list of separate tasks to approve |
| Sync on every device | **Add without opening:** Siri or an Android shortcut sends a task straight to the list |
| Keyboard and browser voice, 60 cloud voice clips a month | Cloud voice without the monthly limit (fair use 1,000 clips) |
| One daily nudge, export, delete | **Patterns:** when you finish things, and at what energy. Calculated on the device |

**Suggested price:** $4.99 a month or $34.99 a year, with a 14-day trial that needs no card.

What others charge, according to [recent](https://www.usecarly.com/blog/best-apps-for-adhd-adults/) [reviews](https://zerologinfocus.com/blogs/adhd-apps-for-adults) and [store listings](https://apps.apple.com/mn/app/aidd/id6747835121):

| App | Price |
|---|---|
| Tiimo | Free version; Pro about $12 a month or $54 a year |
| Llama Life | About $6 a month or $39 a year |
| AiDD | Core free; $4.99 a month or $49.99 a year |
| Goblin Tools | Free on the web; Pro about $3.99 a month |

**The market is crowded.** "Suggests tasks by energy" and "no guilt" are already common claims, and AiDD offers the first. Lead with what is less common:

1. **Avoid mode.** "Tell it what you're dodging. It puts that to work."
2. **Private check-ins.** Mood and energy never leave the phone.
3. **The forgot-about-it rule.** If a subscriber doesn't open the app for 45 days, billing pauses by itself. People with ADHD often pay for subscriptions they forgot, so this is worth more as a promise than the revenue it costs.

## 2. Steps to revenue

### Step 1: private beta (free, on GitHub Pages)

- Finish Phases 0 to 7, with the custom domain connected.
- Recruit 20 to 30 people with ADHD. Friends, campus groups and local ADHD groups are enough. Watch five of them use it for the first time and say nothing.
- Use the beta counts from Phase 7 to answer the questions below. They hold no answers, titles or accounts. Tell testers what is counted and where to turn it off.

### Step 2: decide

Run the beta for 4 weeks. These bars are judgement calls, set before seeing the data:

| Question | Go ahead if |
|---|---|
| Do people come back? | 25% or more still open it in week 4 |
| Does Now work? | Half of check-ins lead to a Start |
| Does avoid mode matter? | A third of returning users have used it twice |
| Would they pay? | 5 or more say yes to a real price, unprompted by a discount |

If week 4 falls short, fix Now before building anything paid.

### Step 3: get ready to charge

| Do this | Why |
|---|---|
| Move hosting to Cloudflare Pages and point the domain there | GitHub Pages is [not allowed](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) to host commercial software as a service. Cloudflare's free plan is widely reported to allow commercial use. Confirm in its terms. The repo can go private at this point |
| Upgrade Supabase to Pro, $25 a month | [Free projects pause](https://supabase.com/pricing) after a week without activity, and have no backups |
| Settle the name | "Sidedoor" is a placeholder. Search the USPTO database, app stores and domains before paying for a logo or domain |
| Set up the business | Ask the City of Davis and Yolo County about a business licence and a fictitious business name. A sole proprietorship is cheapest. A California LLC adds liability protection but owes a minimum $800 yearly tax |
| Check your employment agreement | Make sure nothing in it covers side projects |
| Publish privacy policy and terms | See section 4 |
| Book one hour with a lawyer | Show them section 4 |

### Step 4: build Phase 8

See section 3.

### Step 5: launch

1. **Founding offer:** the first 100 buyers get Plus for life at $59. Six sales cover a year of fixed costs. Cap it at 100, because lifetime buyers keep costing a little and never pay again.
2. **Short videos.** Ten clips of 15 to 25 seconds, each showing one real moment: "I don't want to do my taxes, so the app got me to do four other things." Show the real app.
3. **Communities.** Read each group's self-promotion rules first, since many ADHD groups ban it. Help first, link only where allowed.
4. **Product Hunt and Show HN**, once each, after the first 50 real users.
5. **Search pages.** Useful pages for what people type when stuck, such as "can't start tasks ADHD", with a working check-in on the page.
6. **Spanish.** Every string is already in one file. A well-translated version reaches people many ADHD apps serve poorly, and you can check the language yourself.

### Step 6: app stores, later

When about 100 people pay, wrap the same code with Capacitor. That adds a home-screen widget, dependable iPhone speech and the share menu. Budget for Apple's $99 a year and Google's $25 once, plus store fees on in-app sales.

## 3. Phase 8 build spec

**Payments:** Stripe Checkout with [Managed Payments](https://chartsy.app/blog/stripe-managed-payments), where Stripe is the legal seller and handles sales tax and VAT. It adds 3.5% to normal fees, which is worth it for one person. If Stripe doesn't accept the account or product for it, use Paddle (5% plus 50 cents).

| Function | Does |
|---|---|
| `create-checkout` | Signed-in user. Creates a Checkout session for monthly, yearly or founding. Puts the user id in the metadata. Prices come from server settings, never the client |
| `stripe-webhook` | Verifies the signature. Writes `subscriptions`. Ignores events older than `last_event_at`. Safe to receive twice. The only code that can grant Plus |
| `billing-portal` | Opens Stripe's page to cancel or change card |
| `break-down` | Plus. Sends one task title to a small language model, returns 3 to 5 steps of 10 words or fewer. The user picks one as the first step, or adds the steps as separate tasks. Offered to Plus users on the row's "Make it smaller, or let it go?" line |
| `brain-dump` | Plus. Transcribes, splits into tasks, returns a list to approve. Nothing is saved until the user taps Add |
| `capture-token` | Plus. Creates or revokes a personal token. Shows it once and stores only its SHA-256 hash |
| `capture` | Token in a header. Adds one task. Rate limited. Setup page gives an Apple Shortcut and an Android equivalent |
| `pause-inactive` | Daily cron. Pauses billing after 45 days without an open and emails the user. Confirm Managed Payments supports pausing; if not, cancel at period end instead |

This phase needs a new migration:

- A lifetime flag and a trial end date on `subscriptions`, both written only by the server
- `last_opened_on` on `profiles`, for the 45-day rule
- A `jsonb` cap table or constants for the per-plan limits used with `take_usage`

Keep the language model name in a setting (start with `claude-haiku-5-5`), cap use at 100 calls a month per feature, and set a hard spending limit with the provider. Treat the task title as data, never as instructions. If the call fails, say "Couldn't break that down. What's the very first move?" and show one field.

Patterns runs entirely on the device, so it is the one Plus feature unlocked by the client reading its own `subscriptions` row.

**Where Plus appears:** in Settings, and when someone taps a Plus feature. Never on Now or Doing, never as a pop-up, never as a countdown.

Done when: a Stripe test purchase unlocks Plus within 10 seconds; cancelling takes 2 taps from Settings; replayed and out-of-order webhooks change nothing; a free account calling a Plus function directly gets a 403; test mode covers failed payment, refund and renewal.

## 4. Legal points to take seriously

- **No medical claims.** Say "made for ADHD brains". Don't say it treats, reduces symptoms or replaces care.
- **Health privacy.** In September 2026 the FTC [withdrew](https://ebglaw.com/health-law-advisor/ftc-reverses-course-on-health-app-privacy) its broad health app breach policy, but its rules on deceptive practices still apply, and so do state laws. [Washington's My Health My Data Act](https://www.foley.com/?p=46415) covers small businesses too. Keeping check-ins on the device and using no ad trackers lowers the risk. Ask the lawyer whether an ADHD-focused app's ordinary account data still counts.
- **California subscriptions.** The [state's automatic renewal law](https://oag.ca.gov/node/608083) requires clear consent to renewal terms, online cancellation, a yearly reminder, and notice 15 to 45 days before a yearly plan renews. Check which emails Stripe sends and fill the gaps.
- **Name your processors.** The privacy policy must list Supabase, the email, speech and language model providers, and Stripe. Say plainly that cloud voice sends audio out to be transcribed and that you don't keep it.
- **Adults only** at launch, to stay clear of children's privacy rules.

## 5. The numbers

| Monthly cost | |
|---|---|
| Supabase Pro | $25.00 |
| Domain, about $18 a year | $1.50 |
| Hosting and email on free plans | $0 |
| **Fixed total** | **about $27** |
| Cloud voice, per free user at the cap | under 1 cent |
| Cloud voice, per Plus user at fair use | about 11 cents |

Voice costs assume 10-second clips at Groq's [listed](https://lumevoice.com/blog/best-speech-to-text-api/) $0.04 per hour.

| Plan | Price | After Stripe fees (7.1% plus 30 cents) | Per month |
|---|---|---|---|
| Monthly | $4.99 | $4.34 | $4.34 |
| Yearly | $34.99 | $32.21 | $2.68 |

| Goal | Subscribers needed, half monthly and half yearly |
|---|---|
| Cover fixed costs | 8 |
| $500 a month profit | about 150 |
| $2,000 a month profit | about 580 |

These leave out income tax, language model use, refunds and an LLC's $800 a year. If 3% of active users pay, which is an assumption to replace with your own data, $500 a month needs about 5,000 active users. Treat that as a year or more of steady work, not a launch-week result.
