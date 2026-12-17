# Legacy Bible Church website: what each page does

The living spec for the public site. Update it in the same change as the code.
The rules every page is held to are in `docs/LEGACY-BUILD-STANDARD.md` in the church archive repo.

## Shared

- **Time.** "Today" and Sunday windows are worked out in Pacific time by `js/live.js`:
  `LBCLive.pacificNow()` gives `{date, weekday, minutes}`, `LBCLive.pacificToday()` and `LBCLive.isLiveWindow()`.
  The live window is Sunday `LIVE_START` 10:15 to `LIVE_END` 12:30. The church app uses the same window.
  Change it there and nowhere else.
- **This Sunday.** The Worship Studio publishes `worship.legacybiblechurch.com/js/worship-service.js`
  with `window.WORSHIP_SERVICE` and `window.WORSHIP_FOR` (the date it is for). A page only treats it as
  this Sunday when `WORSHIP_FOR` is today or later. Missing or past means "not set yet".
- **Songs.** `worship.legacybiblechurch.com/js/songs-data.js` gives `LEGACY_SONGS`. Pages check it exists before use.
- **Motion.** `js/main.js` sets `REDUCED` from prefers-reduced-motion. With it on there is no page fade,
  ripple, blur on scroll or smooth scroll, and `css/styles.css` ends with a block that shows everything at once.
  Pressing Back never returns a faded out page (`pageshow` clears `page-exit`).
- **Sizes.** Body text 17px. Buttons 54px tall. Hamburger 54px.
- **Cache.** Bump `css/styles.css?v=` and `js/main.js?v=` on every page when either changes.

## Pages

| Page | What it shows | When data fails |
|---|---|---|
| index.html | Group photo hero. Gold "Your First Sunday" and an outline "Watch Live". During the live window Watch Live takes the gold and moves first. Rechecks every minute and when the phone comes back. The entry curtain shows once per visit, never with reduced motion, and is gone by 1.2s. | Nothing waits on data. |
| watch.html | Outside the live window: the placeholder only, with no YouTube call. Inside it: asks YouTube every 3 minutes, embeds the stream and turns the badge off when the stream ends. `LBCLive.VIDEO` only embeds inside the window. | No answer from YouTube falls back to the channel live player. |
| prepare.html | The order of service for the date in `WORSHIP_FOR`. "Read X tonight" on Saturday, "before the service" on Sunday, "before Sunday" otherwise. | Not set, past or failed: "This Sunday has not been set yet. Check back Saturday evening." The scripts load async with an 8 second cap. |
| links.html | Watch card moves first during the live window. The This Sunday card shows only when `WORSHIP_FOR` is today or later. | The This Sunday card stays hidden. |
| sermons.html | The full archive with search and filters, and the audio player. | The finder has its own empty sentence. A sermon that will not play says so in the player. |
| hymnal.html | Song Book A to Z from `LEGACY_SONGS`. | "The song list could not load. Try again in a moment." The A to Z bar and search hide. |
| song.html | One song's words with no Verse or Chorus labels. | Title from the address and "The words could not load. Try again in a moment." |
| give.html | Church Center giving form on a computer. On a phone a full width Give online button opens the same form. Zelle copy button with a fallback for older phones. | The note links to the form in a new tab. |
| connect.html | Church Center contact form on a computer, Share Your Info button on a phone. Entries go straight into Planning Center. | |
| leadership.html | Photos are kept in `images/` (no outside hotlinks). A person with no photo or bio shows name and role only. | |
| resources.html | Testimonies and Song Book. Song Book carries the one gold line. | |

## Saved on the device

All keys are read inside try/catch and damaged data is ignored.

| Key | Where | What |
|---|---|---|
| `lbc.resume.v1` | localStorage, sermons.html | `{audioUrl: {t, at}}` the spot in each sermon. Saved every 5s, on pause and on leaving, once past 10s. Cleared in the last 30s. Old plain-seconds values still read. |
| `lbc.speed.v1` | localStorage, sermons.html | Playback speed 1, 1.25, 1.5 or 0.75. |
| `lbc.sermonsFind.v1` | sessionStorage, sermons.html | Search text, filters, sort and open years for this visit. |
| `lbc.songbook.v1` | sessionStorage, hymnal.html | Letter, scroll spot and search for this visit, restored on coming back from a song. |
| `lbc.curtain.session` | sessionStorage, index.html | The entry curtain has shown this visit. |
| `lbc-site-token`, `lbc-draft-v2`, `lbc-going-live` | localStorage, js/edit-mode.js | The team's ?edit page editor. Older naming, left as is so saved drafts keep working. |

The sermon player also has a sleep timer (15, 30, 60 minutes), lock screen controls with the title and
cover art, and a "Continue <title> at 12:40" line above the archive when a spot is saved.
The app saves sermon spots by sermon id and the site by audio address, so they do not carry between them.

## Known gaps

- The sermon archive and feed.xml end at 2024-12-08. Legacy sermons from 2025 on are not listed yet.
- Marko has no photo or bio yet.
