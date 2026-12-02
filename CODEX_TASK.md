# Codex task: build and ship Coach Desk

Build "Coach Desk": a phone-first web app for one running coach (the repo owner's wife) who coaches about 5 runners. Ship it on GitHub Pages from this repo.

This repo already contains `index.html`, a tested prototype of this app: demo mode works, but live mode has never run against the real API. Read it fully and build on it rather than starting over. Where it and this spec disagree, follow this spec.

## 1. How it works
- Runners connect their Garmin, COROS or Suunto watch to Intervals.icu (free) and make the coach their coach there. Intervals.icu is the data hub. The app never talks to Garmin, COROS or Suunto directly and needs no developer-program sign-ups.
- Only the coach uses the app. Runners never log in. They see her workouts on their watch and her comments in Intervals.icu.
- Static site: plain HTML, CSS and JavaScript. No framework, no build step, no backend. It calls the Intervals.icu REST API (https://intervals.icu/api/v1) from the browser with her personal API key. The key is typed into Settings, stored only in her browser's localStorage, and sent only to Intervals.icu (or to the optional relay in section 5).

## 2. Screens (bottom tab bar on phones, top tabs on desktop)
- **Today:**
  - greeting and date
  - 4 stat tiles: today's planned workouts done vs planned, runs to review, runners flagged, and plan completion % over the last 7 days
  - a "Needs attention" list of flags across all runners, most severe first
  - a card per runner: name, watch model, today's planned workout and whether it's done (with distance and pace if so), this week's distance vs planned with a progress bar, planned runs done in the last 7 days, and flag chips. Tapping a card opens that runner.
- **Runner detail:**
  - a header with a "Plan workout" button
  - all flags, each with an explanation
  - tiles: last-7-days distance vs the 4-week average, planned runs done, form (fitness minus fatigue), and 3-day resting HR vs usual
  - a Monday-start week strip with previous/next week buttons, showing each day's planned workouts with done/missed/today/planned status, plus any unplanned runs
  - a weekly distance bar chart for the last 12 weeks (current week lighter and labeled "so far")
  - a fitness vs fatigue line chart for the last 8 weeks
  - recent activities, each expanding into a run card
- **Review:** runs from the last 4 days she hasn't reviewed, newest first. Each run card shows:
  - distance, time, pace, average HR, training load and RPE
  - the planned workout it matched, and whether it was on target, longer or shorter (±10%)
  - the workout steps
  - the comment thread, including the runner's own notes
  - quick-reply chips, a comment box, and "Send comment" and "Mark reviewed" buttons

  Sending posts the comment to the run in Intervals.icu and marks it reviewed. Keep reviewed IDs in localStorage.
- **Plan:**
  - pick one or more runners (or Everyone), a date and a name
  - start from a template: Easy, Long run, Tempo, Threshold 3x8 min, Intervals 6x800m, Hills 8x60s, Easy + strides, Recovery
  - choose pace zones or heart-rate zones
  - edit sections (title, repeat count) and steps (optional label; amount; unit min/sec/mi/km/meters; target Z1-Z5, or an exact pace range when using pace)
  - show the generated workout text live in an editable box, with an estimated duration and distance
  - "Send" creates a planned workout on each selected runner's calendar
  - below that, upcoming planned workouts, each with delete and an inline confirm (never window.confirm)
- **Settings:**
  - Demo / Live switch
  - API key field with instructions for where to find it, and a "Connect & load" button
  - Advanced: API address (for the relay)
  - runners list with show/hide, plus add by athlete ID
  - miles/km
  - flag thresholds
  - a copyable runner setup message (section 7)
  - "Check connection" diagnostics (section 5)

## 3. Flags (thresholds editable in Settings; defaults in brackets)
Severity levels are critical, serious and warning. Always show an icon and text, never color alone.
- Mileage jump: last-7-days distance is more than [30]% above the 4-week weekly average before it, counted only when that average is above 3 mi. Critical at +50%.
- Deep fatigue: form (CTL minus ATL) below [-30]. Otherwise, flag a load spike (serious) if ATL/CTL is above 1.5.
- Missed sessions: [2] or more planned workouts in the last 7 days with no matching activity.
- Resting HR: 3-day average at least [5] bpm above the prior 4-week average (serious at +8).
- HRV: 3-day average at least [15]% below the prior 4-week average.
- Soreness or injury rated 3+ in wellness in the last 3 days (serious).
- No runs synced in 6+ days while workouts were missed: check the watch connection.
- Activities arriving via Strava (stubs with no data): ask the runner to connect the watch directly.

Match planned workouts to activities by `paired_event_id` first, then by same day and same sport. Use Intervals.icu's ctl/atl from wellness when present. Otherwise compute them from `icu_training_load` (42-day and 7-day exponential averages).

## 4. Workout text
Generate Intervals.icu's workout text format, for example:

    Warmup
    - 15m Z2 Pace

    Main Set 6x
    - 800mtr Z5 Pace
    - 2m Z1 Pace

    Cooldown
    - 10m Z1 Pace

Units: "m" minutes, "s" seconds, "mtr" meters, "mi", "km". Repeats go on the section header as "Nx". Targets look like "Z2 Pace", "Z3 HR" or "7:10-7:25/mi Pace". Verify this syntax against the official docs and the forum before relying on it.

## 5. Intervals.icu API: verify before building
Sources:
- https://intervals.icu/api-docs.html
- the OpenAPI spec behind https://intervals.icu/api/v1/docs/swagger-ui/index.html
- the forum.intervals.icu threads "API access to Intervals.icu", "Intervals.icu API Integration Cookbook" and "Onboarding athletes and coaching groups"

The Swagger docs are incomplete in places, so cross-check against the forum. Starting assumptions, each to be confirmed or corrected:
- Auth is HTTP Basic: username `API_KEY`, password = the key. A coach's key can read athletes who have accepted her as coach.
- `GET /athlete/0` (key owner). `GET /athlete/0/athlete-summary.json` (list of coached athletes?). `GET /athlete/{id}`
- `GET /athlete/{id}/activities?oldest=YYYY-MM-DD&newest=YYYY-MM-DD`
- `GET /athlete/{id}/events?oldest=&newest=` (planned workouts have category "WORKOUT")
- `GET /athlete/{id}/wellness?oldest=&newest=` (id = date; fields ctl, atl, restingHR, hrv, soreness, injury)
- `GET` and `POST /activity/{id}/messages` (POST body `{content}`)
- `POST /athlete/{id}/events` with `{category:"WORKOUT", type:"Run", name, description, start_date_local:"YYYY-MM-DDT00:00:00"}`
- `DELETE /athlete/{id}/events/{eventId}`
- Whether a coach can create and delete events on an athlete's calendar, and whether that needs a paid account level.

Record everything in `docs/API_NOTES.md` with links, marking each item VERIFIED or ASSUMED.

**CORS:** test whether intervals.icu accepts browser requests from another origin (`curl -i -X OPTIONS` with an Origin header and `Access-Control-Request-Headers: authorization,content-type`). If it doesn't, add `proxy/worker.js`: a minimal Cloudflare Worker that forwards `/api/v1/*` to intervals.icu, passes the Authorization header through, sets CORS headers only for the GitHub Pages origin (https://willowtreestrategies.github.io), and stores and logs nothing. Point the app's "API address" setting at it. Document its setup step by step for a non-developer.

**Diagnostics in Settings:**
- "Check connection" runs read-only calls and shows a pass/fail checklist: key accepted, N runners found, and activities/events/wellness/comments readable for each runner.
- A separate, clearly labeled "Send a test workout to me" button posts a tiny workout to the coach's own calendar, confirms Intervals.icu parsed it into steps (for example, `workout_doc` on the returned event), then deletes it.

**Errors:** every live call fails gracefully with a plain-English message (bad key, no coach access to this runner, rate limit, network or CORS). One runner's failure never breaks the others.

## 6. Demo mode
Demo mode is the default until a key is entered. It has 5 invented runners with 12 weeks of realistic generated data (activities, planned workouts, wellness, a few runner notes) on a mix of Garmin, COROS and Suunto watches. Arrange the data so the flags show off:
- one runner with a mileage spike
- one with deep fatigue, high resting HR and low HRV
- one with 2 missed sessions plus logged soreness
- two healthy runners

In demo mode, sending comments and workouts only updates local state, and the app says so.

## 7. Runner setup message (copyable from Settings)
- Create a free Intervals.icu account.
- In Settings, connect your Garmin, COROS or Suunto account directly (not through Strava), and tick "Upload planned workouts" in that watch's box. COROS users may need to add the "Intervals.icu Training Plan" to their calendar in the COROS app.
- On the Athletes page, use "Add a coach" to send her a coach request. If she has set a coaching group link in Settings, include it as an alternative.

## 8. Design and quality
- Phone-first, but good on desktop. Light and dark mode via prefers-color-scheme. Respect safe-area insets. Tap targets at least 44px. System font.
- Charts are inline SVG with hover/tap tooltips and a "Show as table" option. Colorblind-safe series colors: fitness #2a78d6, fatigue #eb6834 (dark mode #3987e5 and #d95926).
- Accessible: real buttons, form labels, visible keyboard focus. No alert, confirm or prompt dialogs.
- No analytics, trackers or third-party scripts. Never commit keys, tokens or real athlete data.

## 9. Tests and shipping
- A Node mock server (`tests/mock-intervals.mjs`) that serves invented fixtures matching the verified response shapes.
- Playwright tests in demo mode and in live mode against the mock, at 390x844 and 1280x900, in light and dark. Cover:
  - loading runners and opening one
  - posting a comment
  - sending a workout to 2 runners, then deleting one
  - a bad key (401)
  - a 403 on one runner only
  - a Strava stub activity
  - the diagnostics

  Fail on any console error. `npm test` runs everything. Playwright may be a devDependency; the app itself has no dependencies.
- A GitHub Actions workflow that runs the tests and deploys the site to GitHub Pages (Pages is already set to the "GitHub Actions" source). Deploy only from `main`.
- A web app manifest and icons, so "Add to Home Screen" works on iPhone and Android.
- `README.md`: one page for a non-technical coach covering runner setup, where to find her API key, how to open the app (https://willowtreestrategies.github.io/coach-desk/) and add it to her home screen, and privacy (the key stays in her browser). If the relay is needed, include its setup.
- Delete this CODEX_TASK.md file in your final commit.

## When done, reply with
- what you verified and what is still assumed
- the test results
- whether the Cloudflare relay is needed
- the exact steps the repo owner must do by hand
