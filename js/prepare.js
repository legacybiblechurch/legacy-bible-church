/**
 * Sunday Starts Saturday — prepare.html
 * Renders this Sunday's order of worship from what Worship Studio published:
 *   https://worship.legacybiblechurch.com/js/worship-service.js  (the order)
 *   https://worship.legacybiblechurch.com/js/songs-data.js       (song titles and links)
 * prepare.html loads both without blocking the page and calls LBCPrepare.render()
 * when they arrive or fail. Nothing here is typed by hand.
 * window.WORSHIP_FOR is the date the order was set for. A date before today
 * (Pacific) is a past Sunday and is never shown as this Sunday.
 * scripts/sunday_mail.py builds the Saturday email from the same two files.
 */
(function () {
  'use strict';

  var SERVICE = [];
  var SAVED = {};
  var SONGS = {};
  var ZONE = 'America/Los_Angeles';
  var NOT_SET = 'This Sunday has not been set yet. Check back Saturday evening.';

  // Pacific date and weekday from js/live.js, the one church clock
  function now() {
    if (window.LBCLive && window.LBCLive.pacificNow) return window.LBCLive.pacificNow();
    var d = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
    var p = d.split('-');
    return { date: d, weekday: new Date(+p[0], +p[1] - 1, +p[2]).getDay(), minutes: 0 };
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // 'YYYY-MM-DD' as 'Sunday, December 20'
  function dayLabel(ymd) {
    var p = String(ymd).split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  }

  function songOf(slug) { return SONGS[slug] || { title: slug.replace(/-/g, ' ') }; }

  function block(kicker, title, sub) {
    var b = el('div', 'prep-item');
    b.appendChild(el('div', 'prep-item__kicker', kicker));
    if (title) b.appendChild(el('h2', 'prep-item__title', title));
    if (sub) b.appendChild(el('p', 'prep-item__sub', sub));
    return b;
  }

  function render() {
    var host = document.getElementById('prepOrder');
    var dateLine = document.getElementById('prepDate');
    if (!host) return;
    SERVICE = Array.isArray(window.WORSHIP_SERVICE) ? window.WORSHIP_SERVICE : [];
    SAVED = window.WORSHIP_SAVED || {};
    // songs-data.js declares `const LEGACY_SONGS`, a global binding but not a window property
    SONGS = (typeof LEGACY_SONGS !== 'undefined' ? LEGACY_SONGS : window.LEGACY_SONGS) || {};
    var t = now();
    var forDate = /^\d{4}-\d{2}-\d{2}$/.test(window.WORSHIP_FOR || '') ? window.WORSHIP_FOR : '';
    host.innerHTML = '';

    // the After Prayer Song is only music for when the service ends, not something to prepare for
    var items = SERVICE.filter(function (it) { return it && !it.after && (it.type === 'song' || it.type === 'scripture' || it.type === 'sermon' || it.type === 'words'); });
    // a past Sunday, an undated order or nothing at all: say so instead of showing old data as current
    if (!items.length || !forDate || forDate < t.date) {
      if (dateLine) dateLine.textContent = 'This Sunday';
      host.appendChild(el('p', 'prep-empty', NOT_SET));
      return;
    }
    if (dateLine) dateLine.textContent = dayLabel(forDate);
    var readWhen = t.weekday === 6 ? 'tonight' : (forDate === t.date ? 'before the service' : 'before Sunday');

    var sermonAt = -1;
    items.forEach(function (it, i) { if (it.type === 'sermon' && sermonAt < 0) sermonAt = i; });

    items.forEach(function (it, i) {
      if (it.type === 'scripture') {
        var ref = it.ref || 'Scripture Reading';
        var b = block('Scripture Reading', ref, it.version ? 'Read in the ' + it.version : '');
        var verses = (it.verses || []).filter(function (v) { return v && String(v.text || '').trim(); });
        if (verses.length) {
          var p = el('div', 'prep-verses');
          verses.forEach(function (v) {
            var line = el('p', 'prep-verse');
            var n = el('sup', 'prep-verse__n', String(v.n));
            line.appendChild(n);
            line.appendChild(document.createTextNode(' ' + String(v.text).replace(/\s+/g, ' ').trim()));
            p.appendChild(line);
          });
          b.appendChild(p);
          if (/NASB/i.test(it.version || '')) {
            b.appendChild(el('p', 'prep-copyright', 'Scripture quotations taken from the (NASB®) New American Standard Bible®, Copyright © 1960, 1971, 1977, 1995 by The Lockman Foundation. Used by permission. All rights reserved. lockman.org'));
          }
        } else {
          b.appendChild(el('p', 'prep-item__sub', 'Read it before you come.'));
        }
        host.appendChild(b);
        return;
      }

      if (it.type === 'song') {
        var s = songOf(it.slug);
        var label = sermonAt < 0 ? 'Song' : (i < sermonAt ? 'Opening Song' : 'Closing Song');
        var sb = block(label, s.title);
        if (s.youtube) {
          var a = el('a', 'inline-link', 'Listen before Sunday →');
          a.href = s.youtube; a.target = '_blank'; a.rel = 'noopener';
          sb.appendChild(a);
        }
        host.appendChild(sb);
        return;
      }

      if (it.type === 'sermon') {
        var mb = block('Sermon', it.title || 'Sermon', it.passage ? it.passage : '');
        if (it.passage) mb.appendChild(el('p', 'prep-item__note', 'Read ' + it.passage + ' ' + readWhen + ' so the sermon lands on ground you already know.'));
        host.appendChild(mb);
        return;
      }

      if (it.type === 'words') {
        var w = SAVED[it.id] || {};
        host.appendChild(block('Together', w.title || 'The Lord’s Table'));
      }
    });
  }

  function initSignup() {
    var form = document.getElementById('prepForm');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = document.getElementById('prepSubmit');
      btn.disabled = true; btn.textContent = 'Sending…';
      fetch(form.action, { method: 'POST', body: new FormData(form), headers: { 'Accept': 'application/json' } })
        .then(function (r) { if (!r.ok) throw new Error('server'); form.reset(); document.getElementById('prepOk').style.display = 'block'; btn.style.display = 'none'; })
        .catch(function () { document.getElementById('prepErr').style.display = 'block'; btn.disabled = false; btn.textContent = 'Send it to me'; });
    });
  }

  window.LBCPrepare = { render: render };
  if (document.readyState !== 'loading') initSignup();
  else document.addEventListener('DOMContentLoaded', initSignup);
})();
