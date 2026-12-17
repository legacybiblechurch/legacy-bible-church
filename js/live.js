/* ============================================================
   Legacy Bible Church — livestream config
   ------------------------------------------------------------
   This is the ONLY file you edit for the Watch Live page.
   ============================================================ */

window.LBCLive = {

  // ── The church YouTube channel (set once) ───────────────
  // Used for the "Watch on YouTube" button, which always points
  // at the channel's live page.
  CHANNEL_ID: "UC4-30VxnP2q3lZGqfMUecuw",

  // ── Live detection (set once) ───────────────────────────
  // With a YouTube Data API key the page asks YouTube "is the channel
  // live right now?" every few minutes on Sunday morning. The moment
  // the stream starts it appears here with a Live now badge. Nobody
  // pastes anything.
  // Get one: console.cloud.google.com -> New project -> APIs & Services
  // -> Enable "YouTube Data API v3" -> Credentials -> Create API key.
  // Under restrictions pick Websites and add this site's address.
  // Then paste the key here.
  // Without a key the page can only show the channel's live player on
  // Sunday mornings and let YouTube say whether anything is on.
  API_KEY: "AIzaSyByfiO92GzWEgKzzOqoYQtGTz70xgdZANk",

  // ── Each Sunday: paste this week's stream link ──────────
  // Before the service, put the livestream's watch URL (or the
  // 11-character video ID) here. That embeds it right on the page.
  // Clear it back to "" after the service — the recording still
  // lives on the Sermons page and on YouTube.
  //   e.g. "https://www.youtube.com/watch?v=abc123XYZ_0"  or  "abc123XYZ_0"
  VIDEO: "",

  // ── Advanced ───────────────────────────────────────────
  // No longer used. The page only shows a player during the live
  // window below and never outside it.
  AUTO_EMBED: false,

  // ── The live window (Pacific time, Sundays) ─────────────
  // One source of truth for every page. Matches the church app
  // (legacy-app/backend/routers/public.py LIVE_START and LIVE_END).
  LIVE_START: "10:15",
  LIVE_END: "12:30",

  // ── Service time shown on the page ──────────────────────
  SERVICE_TIME: "Sundays at 10:30 AM Pacific",
};

/* ── Church clock helpers. Nothing below needs editing. ─────────
   The church's clock decides "today" and the Sunday window, never the
   phone's. Pages call LBCLive.pacificNow() and LBCLive.isLiveWindow(). */
(function (L) {
  var ZONE = 'America/Los_Angeles';
  var DAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  function mins(hhmm) { var p = String(hhmm).split(':'); return (+p[0]) * 60 + (+p[1] || 0); }

  // { date: 'YYYY-MM-DD', weekday: 0 (Sunday) to 6, minutes: minutes since midnight } in Pacific time
  L.pacificNow = function () {
    var o = {};
    new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hour12: false, weekday: 'short', year: 'numeric',
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date()).forEach(function (x) { o[x.type] = x.value; });
    return {
      date: o.year + '-' + o.month + '-' + o.day,
      weekday: DAYS[o.weekday],
      minutes: (+o.hour % 24) * 60 + (+o.minute)
    };
  };

  // Today in Pacific time as YYYY-MM-DD
  L.pacificToday = function () { return L.pacificNow().date; };

  // Sunday from LIVE_START to LIVE_END Pacific
  L.isLiveWindow = function () {
    var n = L.pacificNow();
    return n.weekday === 0 && n.minutes >= mins(L.LIVE_START || '10:15') && n.minutes <= mins(L.LIVE_END || '12:30');
  };
})(window.LBCLive);
