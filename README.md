# Coach Desk

Coach Desk puts your running group’s workouts, recent runs, and review queue in one place. To try it with five sample runners, open the latest successful run on `main` and follow the site URL for **Deploy GitHub Pages**. Your runners use Intervals.icu and their watches. [Coach Desk Pages workflow](https://github.com/willowtreestrategies/coach-desk/actions/workflows/pages.yml?query=branch%3Amain)

## Set up your runners

1. Ask each runner to create a free Intervals.icu account. In **Settings → Connections**, they connect Garmin, COROS, or Suunto directly and tick **Upload planned workouts**. COROS users may need to add **Intervals.icu Training Plan** to their calendar in the COROS app.
2. Ask runners to use **Athletes → Add a coach** to send you a request. Accept the request in Intervals.icu. If you use a Supporter coaching group, add its invite link in Coach Desk **Settings** and share the **Copy message** text. Runners accept the group invitation to grant coach access. [Intervals.icu coaching groups](https://forum.intervals.icu/t/onboarding-athletes-and-coaching-groups/108864)
3. Ask each runner to open the **Apps** tab in Intervals.icu **Settings** and set **Who can access your data using apps** to **Your coaches**. [Intervals.icu sharing settings](https://forum.intervals.icu/t/let-your-coaches-or-followers-apps-access-your-data/133622)

If a runner’s access is denied, confirm the coach request and the exact athlete ID.

## Connect Coach Desk

1. In your own Intervals.icu account, open **Settings → Developer Settings** near the bottom and copy your personal API key. Generate one there if you need it. [Intervals.icu settings](https://intervals.icu/settings)
2. Open Coach Desk **Settings**, paste the key and tap **Connect & load**. Leave **API address** at **https://intervals.icu**. If a runner is missing, enter their Intervals.icu athlete ID in **Runners**.
3. In **Settings**, tap **Check connection** to see what Coach Desk can read. Tap **Send a test workout to me** to check that Intervals.icu can turn a workout into steps. Coach Desk removes the test from your calendar.
4. Use **Today** to see what needs attention, **Review** to comment on runs, and **Plan** to send a workout. Verify the first real workout reaches your runner’s watch. If Garmin activity details are unavailable in Coach Desk, open the activity in Intervals.icu. [Intervals.icu API and device updates](https://forum.intervals.icu/t/api-access-to-intervals-icu/609/1)

## Add it to your home screen

- **iPhone** — Open Coach Desk in Safari. Tap **Share → Add to Home Screen**, turn on **Open as Web App** if shown, then tap **Add**. [Apple Support](https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios)
- **Android** — Open Coach Desk in Chrome. Tap **⋮ → Add to Home screen → Install**. Some versions show **Install app** in the menu. [Chrome Help](https://support.google.com/chrome/answer/9658361)

## Privacy

Your key, settings, and reviewed-run IDs stay in the browser you use. Coach Desk sends the key directly to Intervals.icu to load live data and send your workouts and comments. Keep the key private. Demo comments and workouts stay in the demo session.

[API verification and troubleshooting](docs/API_NOTES.md)

[Set up a custom domain](docs/CUSTOM_DOMAIN.md)
