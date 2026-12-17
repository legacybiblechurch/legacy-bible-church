/**
 * Builds the Hymnal's A–Z list from the song library (js/songs-data.js).
 * Because it reads LEGACY_SONGS directly, it always reflects what the worship
 * automation has approved — new songs, updated videos, corrected lyrics.
 */
(function () {
  var L = (typeof LEGACY_SONGS !== 'undefined') ? LEGACY_SONGS : {};
  // only songs the church has actually sung on a Sunday (the worship library
  // also holds songs found ahead of time that have never been used)
  if (typeof SUNG_SONGS !== 'undefined' && SUNG_SONGS.length) {
    var only = {};
    SUNG_SONGS.forEach(function (slug) { if (L[slug]) only[slug] = L[slug]; });
    L = only;
  }
  var listEl = document.getElementById('hymnalList');
  var navEl = document.getElementById('azNav');
  if (!listEl) return;

  function decode(t) {
    var d = document.createElement('textarea');
    d.innerHTML = t || '';
    return d.value;
  }
  function esc(t) {
    return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  // sort/group key: drop a leading "The ", first letter uppercased
  function letterOf(title) {
    var t = title.replace(/^the\s+/i, '').trim();
    var c = (t[0] || '#').toUpperCase();
    return /[A-Z]/.test(c) ? c : '#';
  }
  function sortKey(title) {
    return title.replace(/^the\s+/i, '').replace(/[^a-z0-9 ]/gi, '').toLowerCase().trim();
  }

  var songs = Object.keys(L).map(function (slug) {
    var title = decode(L[slug].title || slug);
    return { slug: slug, title: title, youtube: L[slug].youtube || '', letter: letterOf(title), key: sortKey(title) };
  }).sort(function (a, b) { return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; });

  // the song library did not load (or came back empty): say so plainly
  // instead of showing an empty A to Z bar and a blank list
  if (!songs.length) {
    if (navEl) navEl.hidden = true;
    var searchBox = document.querySelector('.hymnal-search');
    if (searchBox) searchBox.hidden = true;
    listEl.textContent = '';
    var msg = document.createElement('p');
    msg.className = 'hymnal-noresults';
    msg.textContent = 'The song list could not load. Try again in a moment.';
    listEl.appendChild(msg);
    return;
  }

  // group
  var groups = {};
  songs.forEach(function (s) { (groups[s.letter] = groups[s.letter] || []).push(s); });
  var letters = Object.keys(groups).sort();

  // A–Z nav (every letter shown; inactive if no songs)
  if (navEl) {
    var full = '#ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    navEl.innerHTML = full.map(function (c) {
      var id = c === '#' ? 'num' : c;
      var has = groups[c];
      return '<a href="#hym-' + id + '"' + (has ? '' : ' class="inactive"') + '>' + (c === '#' ? '#' : c) + '</a>';
    }).join('');
  }

  listEl.innerHTML = letters.map(function (c) {
    var id = c === '#' ? 'num' : c;
    var items = groups[c].map(function (s) {
      var yt = s.youtube;
      var isVideo = /youtube\.com\/watch|youtu\.be\//.test(yt);
      var titleHtml = isVideo || yt
        ? '<a href="' + esc(yt) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a>'
        : '<span>' + esc(s.title) + '</span>';
      return '<li data-title="' + esc(s.title.toLowerCase()) + '">' + titleHtml +
        '<a href="song.html?s=' + esc(s.slug) + '" class="lyrics-btn" title="View &amp; print lyrics">Lyrics</a></li>';
    }).join('');
    return '<div class="hymnal-section" id="hym-' + id + '">' +
      '<h2 class="hymnal-letter">' + (c === '#' ? '0 to 9' : c) + '</h2>' +
      '<ul class="hymnal-songs">' + items + '</ul></div>';
  }).join('');

  // ── search ────────────────────────────────────────────────────────────────
  var search = document.getElementById('hymnalSearch');
  var noResults = document.getElementById('hymnalNoResults');
  if (search) {
    var lis = [].slice.call(listEl.querySelectorAll('li'));
    var runFilter = function () {
      var q = search.value.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '');
      var any = false;
      if (!q) {
        lis.forEach(function (li) { li.hidden = false; });
        listEl.querySelectorAll('.hymnal-section').forEach(function (s) { s.hidden = false; });
        if (navEl) navEl.hidden = false;
        if (noResults) noResults.hidden = true;
        return;
      }
      lis.forEach(function (li) {
        var match = li.getAttribute('data-title').replace(/[^a-z0-9 ]/g, '').indexOf(q) !== -1;
        li.hidden = !match;
        if (match) any = true;
      });
      listEl.querySelectorAll('.hymnal-section').forEach(function (sec) {
        sec.hidden = !sec.querySelector('li:not([hidden])');
      });
      if (navEl) navEl.hidden = true;
      if (noResults) noResults.hidden = any;
    };
    search.addEventListener('input', runFilter);
    // support ?q= in the URL
    var qp = new URLSearchParams(location.search).get('q');
    if (qp) { search.value = qp; runFilter(); }
  }

  // ── remember the place ────────────────────────────────────────────────────
  // Opening a song saves where the person was (letter, scroll, search) so the
  // song page's Back link and the browser's back button return them there.
  var KEY = 'lbc.songbook.v1';
  function readPlace() {
    try {
      var v = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      return (v && typeof v === 'object') ? v : null;
    } catch (e) { return null; }
  }
  function savePlace(letter) {
    var place = { letter: letter || '', y: Math.round(window.scrollY || 0) };
    var q = search ? search.value.trim() : '';
    if (q) place.q = q;
    try { sessionStorage.setItem(KEY, JSON.stringify(place)); } catch (e) {}
  }
  listEl.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href^="song.html"]') : null;
    if (!a) return;
    var sec = a.closest('.hymnal-section');
    savePlace(sec ? sec.id.replace(/^hym-/, '') : '');
  });

  // jump straight there (the site sets smooth scrolling which would animate it)
  function jumpTo(y) {
    try { window.scrollTo({ top: y, left: 0, behavior: 'instant' }); }
    catch (e) { window.scrollTo(0, y); }
  }
  function offsetTop() {
    var nav = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--nav-height'), 10) || 72;
    return nav + (navEl && !navEl.hidden ? navEl.offsetHeight : 0) + 12;
  }
  function scrollToLetter(id) {
    var sec = document.getElementById('hym-' + id);
    if (!sec) return false;
    jumpTo(sec.getBoundingClientRect().top + window.scrollY - offsetTop());
    return true;
  }

  // the saved scroll is only trusted if the saved letter is on screen there
  function yShowsLetter(p) {
    if (typeof p.y !== 'number') return false;
    var sec = document.getElementById('hym-' + p.letter);
    if (!sec) return false;
    var top = sec.getBoundingClientRect().top + window.scrollY;
    return p.y + window.innerHeight > top && p.y < top + sec.offsetHeight;
  }

  var navType = '';
  try { navType = (performance.getEntriesByType('navigation')[0] || {}).type || ''; } catch (e) {}
  var fromSong = /\/song\.html/.test(document.referrer || '') || navType === 'back_forward';
  var hashLetter = (location.hash.match(/^#hym-([A-Za-z]|num)$/) || [])[1] || '';
  var place = fromSong ? readPlace() : null;

  if (place || hashLetter) {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    var restore = function () {
      if (place && place.q && search) {
        search.value = place.q;
        search.dispatchEvent(new Event('input'));
        jumpTo(place.y || 0);
      } else if (place && yShowsLetter(place) && (!hashLetter || hashLetter === place.letter)) {
        jumpTo(place.y);
      } else {
        scrollToLetter(hashLetter || (place && place.letter) || '');
      }
    };
    restore();
    // once more after fonts and the photo settle so the place holds
    window.addEventListener('load', function () { setTimeout(restore, 0); });
  }
})();
