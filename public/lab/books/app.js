// Куда улетели книги: Georgian writers at their birthplaces, rays to the cities that published them.
// data.json (editions) and geo.json (outlines) are built by scripts/lab-books/.
(function () {
  'use strict';
  var T = window.BOOKS_T, LANGS = ['ru', 'en', 'ka'];
  var $ = function (id) { return document.getElementById(id); };
  var qs = new URLSearchParams(location.search);
  var lang = LANGS.indexOf(qs.get('lang')) >= 0 ? qs.get('lang') : null;
  if (!lang) { try { lang = localStorage.getItem('lab-books-lang'); } catch (e) { /* private mode */ } }
  if (LANGS.indexOf(lang) < 0) lang = LANGS.indexOf(document.documentElement.lang) >= 0 ? document.documentElement.lang : 'ru';
  var calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  var D, GEO, t, li;                     // li: the column of the current language in [ru, en, ka]
  var S = { tab: 'w', q: '', lang: 'all', year: 0, a: -1, c: -1 };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(n) { return n.toLocaleString(lang === 'en' ? 'en' : 'ru'); }

  // ── projection: azimuthal from Georgia, plain scale up to 300 km, logarithmic beyond ──
  var LAT0 = 42.1, LON0 = 43.6, RAD = Math.PI / 180, LENS = 300, SQ = 0.38, EDGE = 15500;
  function polar(lat, lon, lat0, lon0) {  // distance in km and bearing
    var a = lat0 * RAD, b = lat * RAD, l = (lon - lon0) * RAD;
    var c = Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(l);
    return [6371 * Math.acos(Math.max(-1, Math.min(1, c))), Math.atan2(Math.sin(l) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(l))];
  }
  function rad(km) { return km < LENS ? km / LENS * 100 : 100 * (1 + SQ * Math.log(km / LENS)); }
  function P(lat, lon) { var p = polar(lat, lon, LAT0, LON0), r = rad(p[0]); return [r * Math.sin(p[1]), -r * Math.cos(p[1])]; }
  var R = rad(EDGE);
  function outline(rings) {
    var path = new Path2D();
    rings.forEach(function (r) {
      for (var i = 0; i < r.length; i += 2) {
        var j = (i + 2) % r.length, n = Math.max(1, Math.ceil(Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]) / 2));
        for (var k = 0; k < n; k++) {
          var q = P(r[i + 1] + (r[j + 1] - r[i + 1]) * k / n, r[i] + (r[j] - r[i]) * k / n);
          if (i + k) path.lineTo(q[0], q[1]); else path.moveTo(q[0], q[1]);
        }
      }
      path.closePath();
    });
    return path;
  }

  // ── data ──
  var books, authors, cities, land, georgia, maxY, cur, rays;
  function inGeorgia(c) {
    var r = GEO.georgia[0], x = c[4], y = c[3], on = false;
    for (var i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) on = !on;
    }
    return on;
  }
  function setup() {
    land = outline(GEO.land); georgia = outline(GEO.georgia);
    cities = D.cities.map(function (c, i) {
      var p = P(c[3], c[4]);
      return { i: i, city: true, n: c, x: p[0], y: p[1], home: inGeorgia(c), slug: c[1].normalize('NFD').toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/ +/g, '-') };
    });
    authors = D.authors.map(function (a, i) {
      var b = D.births[a[6]], p = P(b[3], b[4]);
      return { i: i, slug: a[0], n: a.slice(1, 4), b: a[4], d: a[5], place: b, epi: a[7], wp: a[8], ax: p[0], ay: p[1], x: p[0], y: p[1], abroad: Math.hypot(p[0], p[1]) > 100 };
    });
    books = D.books.map(function (b) {
      return { a: b[0], c: [].concat(b[1]), y: b[2], ls: D.langs[b[3]].split('+').filter(Boolean), t: b[4], s: D.src[b[5]], id: b[6] };
    });
    maxY = S.year = books.reduce(function (m, b) { return Math.max(m, b.y); }, 0);
    var total = new Array(authors.length).fill(0), seen = {};
    books.forEach(function (b) { total[b.a]++; });
    // dots: the more editions the bigger; writers of one town start as a sunflower, then everybody is pushed apart
    authors.forEach(function (a) {
      var k = a.place.join(), n = seen[k] = (seen[k] || 0) + 1, g = n * 2.39996, d = Math.sqrt(n - 1) * 1.7;
      a.r = 0.9 + Math.sqrt(total[a.i]) * 0.1; a.x += d * Math.cos(g); a.y += d * Math.sin(g);
    });
    for (var it = 0; it < 140; it++) {
      authors.forEach(function (a) { a.x += (a.ax - a.x) * 0.04; a.y += (a.ay - a.y) * 0.04; });
      for (var i = 0; i < authors.length; i++) for (var j = i + 1; j < authors.length; j++) {
        var a = authors[i], b = authors[j], dx = b.x - a.x, dy = b.y - a.y, m = a.r + b.r + 0.8;
        if (Math.abs(dx) > m || Math.abs(dy) > m) continue;
        var d = Math.hypot(dx, dy) || 0.01, s = (m - d) / 2 / d;
        if (d < m) { a.x -= dx * s; a.y -= dy * s; b.x += dx * s; b.y += dy * s; }
      }
    }
  }
  function langOk(b) { return S.lang === 'all' || (S.lang === 'notka' ? b.ls.length > 0 && b.ls.indexOf('ka') < 0 : b.ls.indexOf(S.lang) >= 0); }
  function recount() {                  // what passes the filters; one ray per writer + city
    cur = books.filter(function (b) { return langOk(b) && (S.year >= maxY || (b.y && b.y <= S.year)); });
    authors.forEach(function (a) { a.k = 0; a.cs = new Set(); });
    cities.forEach(function (c) { c.k = 0; c.as = new Set(); });
    var m = new Map();
    cur.forEach(function (b) {
      var a = authors[b.a]; a.k++;
      b.c.forEach(function (i) {
        var c = cities[i], k = b.a * 1000 + i, r = m.get(k); c.k++; c.as.add(a); a.cs.add(c);
        if (!r) m.set(k, r = { a: a, c: c, n: 0, y: 0 });
        r.n++; r.y = Math.max(r.y, b.y);
      });
    });
    rays = Array.from(m.values()).filter(function (r) { return Math.hypot(r.a.ax - r.c.x, r.a.ay - r.c.y) > 1; });
  }

  // ── the map ──
  var cv = $('map'), cx = cv.getContext('2d'), W = 0, H = 0, dpr = 1, base = 1, V = { k: 1, x: 0, y: 0 };
  var hov = null, grow = 1, growT0 = 0, growMs = 0, dirty = false, timer = 0, C = {}, FONT = '';
  (function () { var s = getComputedStyle(document.documentElement); ['sea', 'land', 'ink', 'text', 'line', 'sun'].forEach(function (k) { C[k] = s.getPropertyValue('--' + k).trim(); }); })();
  function size() {
    var r = cv.parentNode.getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.min(2.5, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); base = (Math.min(W, H) / 2 - 6) / R; clamp(); dirty = false; draw();
  }
  function sx(x) { return W / 2 + (x - V.x) * base * V.k; }
  function sy(y) { return H / 2 + (y - V.y) * base * V.k; }
  function clamp() { var m = R * (1 - 1 / V.k), d = Math.hypot(V.x, V.y); if (d > m) { V.x *= m / d; V.y *= m / d; } cv.style.touchAction = V.k > 1 ? 'none' : 'pan-y'; }
  function zoomAt(f, px, py) {
    var g = base * V.k, wx = V.x + (px - W / 2) / g, wy = V.y + (py - H / 2) / g;
    V.k = Math.max(1, Math.min(14, V.k * f)); g = base * V.k; V.x = wx - (px - W / 2) / g; V.y = wy - (py - H / 2) / g; clamp(); draw();
  }
  function draw() { if (!dirty && W) { dirty = true; requestAnimationFrame(paint); } }
  function burst(ms) { if (!calm) { grow = 0; growT0 = performance.now(); growMs = ms; } draw(); }
  function dotR(a) { return Math.max(1.4, a.r * base * Math.pow(V.k, 0.8)); }
  function cityR(c) { return (2 + Math.sqrt(Math.min(c.k, 400)) * 0.75) * Math.min(1.5, Math.pow(V.k, 0.25)) * Math.min(1, 0.55 + W / 2000); }
  function focus() { return hov || (S.a >= 0 ? authors[S.a] : S.c >= 0 ? cities[S.c] : null); }
  function line(r, g) {
    var x = sx(r.a.x), y = sy(r.a.y);
    cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + (sx(r.c.x) - x) * g, y + (sy(r.c.y) - y) * g); cx.stroke();
  }
  function screen() { cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  function world() { var s = base * V.k; cx.setTransform(dpr * s, 0, 0, dpr * s, dpr * sx(0), dpr * sy(0)); }
  function disc(x, y, r, fill, stroke, w) {
    cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = fill; cx.fill();
    if (stroke) { cx.lineWidth = w; cx.strokeStyle = stroke; cx.stroke(); }
  }
  function paint(now) {
    dirty = false;
    if (grow < 1) { var q = Math.max(0, Math.min(1, (now - growT0) / growMs)); grow = 1 - Math.pow(1 - q, 3); if (q < 1) draw(); }
    var f = focus(), mine = f ? rays.filter(function (r) { return r.a === f || r.c === f; }) : [], hit = f ? (f.city ? f.as : f.cs) : null;
    screen(); cx.clearRect(0, 0, W, H); cx.lineCap = 'round';
    cx.save(); world(); disc(0, 0, R, C.sea); cx.clip();
    cx.fillStyle = C.land; cx.fill(land, 'evenodd');
    cx.strokeStyle = C.line; cx.lineWidth = 0.9 / base / V.k;
    [1000, 3000, 10000].forEach(function (km) { cx.beginPath(); cx.arc(0, 0, rad(km), 0, 7); cx.stroke(); });
    screen(); cx.strokeStyle = C.ink; cx.globalAlpha = f ? 0.05 : 0.2;
    rays.forEach(function (r) { cx.lineWidth = 0.7 + Math.log(r.n) * 0.45; line(r, f ? 1 : grow); });
    cx.globalAlpha = 0.85; mine.forEach(function (r) { cx.lineWidth = 1.3 + Math.log(r.n) * 0.9; line(r, hov ? 1 : grow); });
    if (timer && !f) { cx.globalAlpha = 1; cx.strokeStyle = C.sun; cx.lineWidth = 2.6; rays.forEach(function (r) { if (S.year - r.y < 2) line(r, 1); }); }
    cx.globalAlpha = 1; world(); cx.fillStyle = C.ink; cx.fill(georgia);
    cx.save(); cx.clip(georgia); screen();   // inside the country the same rays turn light
    cx.strokeStyle = C.land; cx.globalAlpha = f ? 0.04 : 0.16; cx.lineWidth = 0.7; rays.forEach(function (r) { line(r, 1); });
    cx.strokeStyle = C.sun; cx.globalAlpha = 1; mine.forEach(function (r) { cx.lineWidth = 1.2 + Math.log(r.n) * 0.6; line(r, 1); });
    cx.restore(); cx.restore(); screen();

    cities.forEach(function (c) {
      if (!c.k || c.slug === 'tbilisi') return;
      var on = !f || f === c || (hit && hit.has(c)), x = sx(c.x), y = sy(c.y);
      if (c.home && W < 600 && V.k < 1.8) return;
      if (c.home) { cx.globalAlpha = on ? 1 : 0.35; cx.strokeStyle = f && on ? C.sun : C.land; cx.lineWidth = 1.5; cx.strokeRect(x - 4, y - 4, 8, 8); return; }
      cx.globalAlpha = on ? 1 : 0.25; if (f === c) disc(x, y, cityR(c) + 2, C.sun, C.ink, 2.5); else disc(x, y, cityR(c), C.ink, C.sea, 1);
    });
    authors.forEach(function (a) {
      if (!a.k) return;
      var on = !f || f === a || (hit && hit.has(a));
      cx.globalAlpha = on ? 1 : 0.3; disc(sx(a.x), sy(a.y), dotR(a) * (f === a ? 1.8 : 1), f && on ? C.sun : C.land, a.abroad || f === a ? C.ink : null, 1.5);
    });
    cx.globalAlpha = 1; labels(f, hit);
  }
  function labels(f, hit) {
    var boxes = [], small = W < 600, px = small ? 12 : 14;
    cx.textBaseline = 'middle'; cx.lineJoin = 'round';
    function put(txt, x, y, r, size, light, bold, low) {
      cx.font = (bold ? '600 ' : '') + size + 'px ' + FONT;
      var w = cx.measureText(txt).width, up = y - r - size * 0.7, dn = y + r + size * 0.7, d = r * 0.7 + 3, e = r * 0.7 + size * 0.55, at = [[x + r + 4, y], [x - r - 4 - w, y], [x - w / 2, up], [x - w / 2, dn], [x - d - w, y - e], [x - d - w, y + e], [x + d, y - e], [x + d, y + e]];
      if (low) at = [at[3], at[2]].concat(at);
      for (var i = 0; i < at.length; i++) {
        var b = [at[i][0] - 2, at[i][1] - size * 0.55, at[i][0] + w + 2, at[i][1] + size * 0.55];
        if (b[0] < 2 || b[2] > W - 2 || b[1] < 2 || b[3] > H - 2) continue;
        if (boxes.some(function (o) { return b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]; })) continue;
        boxes.push(b); cx.lineWidth = 3.5; cx.strokeStyle = light ? C.ink : C.land; cx.strokeText(txt, at[i][0], at[i][1]);
        cx.fillStyle = light ? '#fff' : C.text; cx.fillText(txt, at[i][0], at[i][1]); return;
      }
    }
    function cityLabel(c, bold) { put(c.n[li], sx(c.x), sy(c.y), c.slug === 'tbilisi' ? 19 * base * V.k : c.home ? 5 : cityR(c), px, c.home, bold, c.home); }
    if (f) { if (f.city) cityLabel(f, true); else put(f.n[li], sx(f.x), sy(f.y), dotR(f) * 1.8 + 2, px + 1, !f.abroad, true); }
    var cs = cities.filter(function (c) { return c.k && c !== f && (!f || hit.has(c)); }).sort(function (a, b) { return b.k - a.k; });
    cs.forEach(function (c) {   // the bigger city speaks first, the smaller ones keep off its dot and name
      if (c.home && !f && V.k < 1.8 && !(c.slug === 'tbilisi' || (!small && (c.slug === 'batumi' || c.slug === 'sokhumi')))) return;
      if (!c.home) { var r = cityR(c) * 0.7, x = sx(c.x), y = sy(c.y); boxes.push([x - r, y - r, x + r, y + r]); }
      cityLabel(c, c.slug === 'tbilisi');
    });
    if (V.k > 2.6) authors.forEach(function (a) { if (a.k) { var r = dotR(a) * 0.7, x = sx(a.x), y = sy(a.y); boxes.push([x - r, y - r, x + r, y + r]); } });   // names keep off other writers' dots
    if (V.k > 2.6) authors.slice().sort(function (a, b) { return b.k - a.k; }).forEach(function (a) {
      if (!a.k || a === f || (f && !hit.has(a))) return;
      var x = sx(a.x), y = sy(a.y); if (x > 0 && x < W && y > 0 && y < H) put(a.n[li], x, y, dotR(a), 13, !a.abroad);
    });
    if (!f) [1000, 3000, 10000].forEach(function (km) { put(num(km) + ' ' + t.km, sx(rad(km) * 0.26), sy(rad(km) * 0.966), -4, 12, false); });
  }
  function pick(px, py, touch) {
    var best = null, bd = touch ? 22 : 11;
    authors.forEach(function (a) { var d = Math.hypot(sx(a.x) - px, sy(a.y) - py) - dotR(a) * 0.5; if (a.k && d < bd) { bd = d; best = a; } });
    cities.forEach(function (c) { var d = Math.hypot(sx(c.x) - px, sy(c.y) - py) - cityR(c); if (c.k && c.slug !== 'tbilisi' && d < bd) { bd = d; best = c; } });
    return best;
  }
  function years(a) {
    if (t.centuries[a.slug]) return t.centuries[a.slug];
    return !a.b ? '' : a.d ? a.b + '–' + a.d : t.since(a.b);
  }
  function bio(a) { return esc([years(a), a.place[li]].filter(Boolean).join(', ')); }
  function tip(o, px, py) {
    var el = $('tip'); if (!o) { el.className = ''; return; }
    el.innerHTML = '<b>' + esc(o.n[li]) + '</b>' + (o.city ? t.eds(o.k) : bio(o) + '<br>' + t.eds(o.k) + ' ' + t.inCities(o.cs.size)); el.className = 'on';
    var w = el.offsetWidth, h = el.offsetHeight, x = px + 16 + w > W ? px - w - 14 : px + 16;
    el.style.transform = 'translate(' + Math.round(Math.max(4, x)) + 'px,' + Math.round(Math.max(4, Math.min(H - h - 4, py + 14))) + 'px)';
  }
  var pts = new Map(), moved = 0, pinch = 0;
  function at(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  cv.addEventListener('pointerdown', function (e) { cv.setPointerCapture(e.pointerId); if (!pts.size) moved = 0; pts.set(e.pointerId, at(e)); pinch = 0; });
  cv.addEventListener('pointermove', function (e) {
    if (!D) return;
    var p = at(e), o = pts.get(e.pointerId);
    if (!o) {
      if (e.pointerType === 'touch') return;
      var h = pick(p[0], p[1]); if (h !== hov) { hov = h; cv.classList.toggle('pt', !!h); draw(); }
      return tip(h, p[0], p[1]);
    }
    pts.set(e.pointerId, p);
    if (pts.size === 2) {
      var v = Array.from(pts.values()), d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]);
      if (pinch) zoomAt(d / pinch, (v[0][0] + v[1][0]) / 2, (v[0][1] + v[1][1]) / 2);
      pinch = d; moved = 99; return;
    }
    moved += Math.hypot(p[0] - o[0], p[1] - o[1]);
    if (moved > 5 && V.k > 1) { V.x -= (p[0] - o[0]) / base / V.k; V.y -= (p[1] - o[1]) / base / V.k; hov = null; tip(); cv.classList.add('drag'); clamp(); draw(); }
  });
  function up(e) {
    if (!pts.delete(e.pointerId)) return;
    cv.classList.remove('drag'); pinch = 0;
    if (e.type !== 'pointerup' || moved > 5 || !D) return;
    var p = at(e), o = pick(p[0], p[1], e.pointerType === 'touch'); tip();
    if (o || S.a >= 0 || S.c >= 0) go(o, true);
  }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', function () { if (hov) { hov = null; draw(); } tip(); });
  cv.addEventListener('wheel', function (e) { e.preventDefault(); var p = at(e); zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), p[0], p[1]); }, { passive: false });
  $('zin').onclick = function () { zoomAt(1.6, W / 2, H / 2); };
  $('zout').onclick = function () { zoomAt(1 / 1.6, W / 2, H / 2); };

  // ── the panel ──
  var names = {};
  function langName(l) {
    if (names.l !== lang) { names = { l: lang }; try { names.d = new Intl.DisplayNames([lang], { type: 'language' }); } catch (e) { /* old browser: show the code */ } }
    return (t.langs && t.langs[l]) || (names.d ? names.d.of(l) : l);
  }
  var URLS = {
    k10: 'https://opac.k10plus.de/DB=2.299/PPNSET?PPN=#', loc: 'https://lccn.loc.gov/#', harv: 'https://id.lib.harvard.edu/alma/#/catalog', bnf: 'https://catalogue.bnf.fr/ark:/12148/#',
    sbn: 'https://opac.sbn.it/bid/#', libris: 'https://libris.kb.se/bib/#', est: 'https://www.ester.ee/record=#*est',
  };
  function norm(s) { return s.toLowerCase().replace(/ё/g, 'е').trim(); }
  function matches(arr) { var q = norm(S.q); return arr.filter(function (o) { return o.k && (!q || o.n.slice(0, 3).some(function (n) { return norm(n).indexOf(q) >= 0; })); }).sort(function (a, b) { return b.k - a.k; }); }
  function renderList() {
    if (!$('list')) return;
    var w = matches(authors), c = matches(cities);
    if (norm(S.q) && !(S.tab === 'w' ? w : c).length && w.length + c.length) S.tab = w.length ? 'w' : 'c';
    var arr = S.tab === 'w' ? w : c;
    $('list').innerHTML = !arr.length ? '<p class="none">' + (norm(S.q) ? t.none : t.noneF) + '</p>' : '<ul class="list">' + arr.map(function (o) {
      return o.city ? '<li><button class="one" data-c="' + o.i + '"><span class="nm">' + esc(o.n[li]) + '</span><span class="n">' + o.k + '</span></button></li>'
        : '<li><button data-a="' + o.i + '"><span><span class="nm">' + esc(o.n[li]) + '</span><small>' + bio(o) + '</small></span><span class="n">' + o.k + '</span><span class="n">' + o.cs.size + '</span></button></li>';
    }).join('') + '</ul>';
    document.querySelectorAll('[data-tab]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.tab === S.tab); });
    document.querySelector('.cols').textContent = S.tab === 'w' ? t.cols : t.colsC;
  }
  function renderHome() {
    $('view').innerHTML = '<div class="find"><input id="q" type="search" autocomplete="off" placeholder="' + t.search + '" aria-label="' + t.search + '" value="' + esc(S.q) + '"></div>' +
      '<div class="tabs"><button data-tab="w">' + t.writers + '</button><button data-tab="c">' + t.cities + '</button><span class="cols"></span></div><div id="list"></div>';
    $('q').oninput = function () { S.q = this.value; renderList(); };
    renderList();
  }
  function edition(b) {
    var u = b.id && URLS[b.s] ? URLS[b.s].replace('#', encodeURIComponent(b.id)) : '', ti = esc(b.t || t.noTitle);
    return '<li><span class="y">' + (b.y || t.noyear) + '</span><span>' + (u ? '<a href="' + u + '" target="_blank" rel="noopener">' + ti + '</a>' : ti) +
      (b.ls.length ? '<small>' + esc(b.ls.map(langName).join(', ')) + '</small>' : '') + '</span></li>';
  }
  function groups(list, keys, title, link) {
    var m = new Map();
    list.forEach(function (b) { keys(b).forEach(function (k) { if (!m.has(k)) m.set(k, []); m.get(k).push(b); }); });
    return '<div class="eds">' + Array.from(m).sort(function (a, b) { return b[1].length - a[1].length; }).map(function (g) {
      return '<details><summary><span>' + esc(title[g[0]].n[li]) + '</span><span class="n">' + g[1].length + '</span></summary><button class="go" data-' + link[0] + '="' + g[0] + '">' + link[1] + '</button><ul>' +
        g[1].sort(function (a, b) { return (a.y || 9999) - (b.y || 9999); }).map(edition).join('') + '</ul></details>';
    }).join('') + '</div>';
  }
  function renderAuthor(a) {
    var mine = cur.filter(function (b) { return b.a === a.i; }), ls = new Set(), far = null, km = 0;
    mine.forEach(function (b) { b.ls.forEach(function (l) { ls.add(l); }); });
    a.cs.forEach(function (c) { var d = polar(c.n[3], c.n[4], a.place[3], a.place[4])[0]; if (d > km) { km = d; far = c; } });
    var order = [li, 1, 2, 0].filter(function (i) { return a.wp[i]; }), w = order[0], onlyTb = a.cs.size === 1 && Array.from(a.cs)[0].slug === 'tbilisi';
    var born = [years(a), a.epi ? '' : t.born(a.place[li])].filter(Boolean).map(function (s) { return esc(s.replace(/\.$/, '')) + '.'; }).join(' ');
    $('view').innerHTML = '<button class="back">' + t.backList + '</button><h2 tabindex="-1">' + esc(a.n[li]) + '</h2>' + (born ? '<p class="born">' + born + '</p>' : '') + (a.epi ? '<p class="epi">' + t.epi + '</p>' : '') +
      (order.length ? '<a class="wiki" target="_blank" rel="noopener" href="https://' + LANGS[w] + '.wikipedia.org/wiki/' + encodeURIComponent(a.wp[w].replace(/ /g, '_')) + '">' + t.wiki + '</a>' : '') +
      (mine.length ? '<p class="facts"><b>' + [t.eds(mine.length), t.inCities(a.cs.size)].concat(ls.size ? t.onLangs(ls.size) : []).join(' ') + '.</b> ' +
        (onlyTb ? t.home : far && km > 60 ? t.far(esc(far.n[li]), num(Math.round(km / 10) * 10)) : '') + '</p>' : '<p class="none">' + t.noneF + '</p>') +
      groups(mine, function (b) { return b.c; }, cities, ['c', t.openCity]);
  }
  function renderCity(c) {
    var mine = cur.filter(function (b) { return b.c.indexOf(c.i) >= 0; });
    $('view').innerHTML = '<button class="back">' + t.backList + '</button><h2 tabindex="-1">' + esc(c.n[li]) + '</h2>' +
      (mine.length ? '<p class="facts"><b>' + t.eds(mine.length) + ', ' + t.authorsN(c.as.size) + '.</b></p>' : '<p class="none">' + t.noneF + '</p>') +
      groups(mine, function (b) { return [b.a]; }, authors, ['a', t.openAuthor]);
  }
  function renderView() { if (S.a >= 0) renderAuthor(authors[S.a]); else if (S.c >= 0) renderCity(cities[S.c]); else renderHome(); }
  function go(o, fromMap) {
    S.a = o && !o.city ? o.i : -1; S.c = o && o.city ? o.i : -1; hov = null; renderView(); url(); burst(700);
    if (innerWidth > 900) document.querySelector('.panel').scrollTop = 0;
    else if (!fromMap) $('picks').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });   // the map is above the list on a phone
    var h = document.querySelector('#view h2'); if (h && !fromMap) h.focus({ preventScroll: true });
    if (o && window.gtag) window.gtag('event', 'books_open', { kind: o.city ? 'city' : 'writer', item: o.slug });
  }
  $('view').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a) go(authors[b.dataset.a]); else if (b.dataset.c) go(cities[b.dataset.c]);
    else if (b.dataset.tab) { S.tab = b.dataset.tab; S.q = $('q').value = ''; renderList(); } else go(null);
  });
  // pointing at a line of the list shows it on the map
  $('view').addEventListener('pointerover', function (e) {
    if (e.pointerType === 'touch') return;
    var b = e.target.closest('.list button'), o = b ? (b.dataset.a ? authors[b.dataset.a] : cities[b.dataset.c]) : null;
    if (o !== hov) { hov = o; draw(); }
  });
  $('view').addEventListener('pointerleave', function () { if (hov) { hov = null; draw(); } });
  function url() {
    var p = new URLSearchParams(location.search); ['a', 'c', 'lang'].forEach(function (k) { p.delete(k); });
    if (lang !== 'ru') p.set('lang', lang);
    if (S.a >= 0) p.set('a', authors[S.a].slug); if (S.c >= 0) p.set('c', cities[S.c].slug);
    history.replaceState(null, '', location.pathname + (String(p) ? '?' + p : ''));
  }

  // ── languages of the editions, years ──
  function renderPicks() {
    var m = {}; books.forEach(function (b) { b.ls.forEach(function (l) { m[l] = (m[l] || 0) + 1; }); });
    var top = Object.keys(m).filter(function (l) { return l !== 'ka'; }).sort(function (a, b) { return m[b] - m[a]; }).slice(0, 6);
    $('picks').innerHTML = [['all', t.all], ['notka', t.notka]].concat(['ka'].concat(top).map(function (l) { return [l, langName(l)]; })).map(function (x) {
      return '<button data-l="' + x[0] + '" aria-pressed="' + (x[0] === S.lang) + '">' + esc(x[1]) + '</button>';
    }).join('');
  }
  $('picks').onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    S.lang = b.dataset.l; document.querySelectorAll('#picks button').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); update(); hist(); burst(900);
  };
  function hist() {
    var y0 = +$('year').min, n = Math.ceil((maxY - y0 + 1) / 2), all = new Array(n).fill(0), out = new Array(n).fill(0), mx = 1, s = '';
    books.forEach(function (b) {
      if (!b.y || !langOk(b)) return; var i = Math.max(0, Math.floor((b.y - y0) / 2)); mx = Math.max(mx, ++all[i]);
      if (b.c.some(function (c) { return !cities[c].home; })) out[i]++;
    });
    [['a', all], ['b', out]].forEach(function (k) { k[1].forEach(function (v, i) { var h = v / mx * 32; s += '<rect class="' + k[0] + '" x="' + (i + 0.1) + '" y="' + (34 - h) + '" width=".8" height="' + h + '"/>'; }); });
    $('hist').setAttribute('viewBox', '0 0 ' + n + ' 34'); $('hist').innerHTML = s;
  }
  function update() { recount(); if (S.a >= 0 || S.c >= 0) renderView(); else renderList(); $('yr').textContent = $('year').value = S.year; draw(); }
  var ICON = ['<svg viewBox="0 0 20 20"><path d="M4 2v16l14-8z"/></svg>', '<svg viewBox="0 0 20 20"><path d="M3 2h5v16H3zM12 2h5v16h-5z"/></svg>'];
  function playBtn() { $('play').innerHTML = ICON[timer ? 1 : 0]; $('play').setAttribute('aria-label', timer ? t.pause : t.play); }
  function stop() { clearInterval(timer); timer = 0; playBtn(); draw(); }
  $('year').oninput = function () { stop(); S.year = +this.value; update(); };
  $('play').onclick = function () {
    if (!D) return; if (timer) return stop();
    if (S.year >= maxY) S.year = +$('year').min;
    timer = setInterval(function () { if (S.year >= maxY) return stop(); S.year++; update(); }, 110); playBtn(); update();
  };

  function applyLang() {
    t = T[lang]; li = LANGS.indexOf(lang); document.documentElement.lang = lang; FONT = getComputedStyle(document.body).fontFamily;
    document.querySelectorAll('[data-t]').forEach(function (e) { e.textContent = t[e.dataset.t]; });
    document.querySelectorAll('#langs button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.l === lang); });
    $('zin').setAttribute('aria-label', t.zin); $('zout').setAttribute('aria-label', t.zout); $('year').setAttribute('aria-label', t.upto); cv.setAttribute('aria-label', t.map);
    $('about').innerHTML = t.about.map(function (p) { return '<p>' + p + '</p>'; }).join('');
    $('cap').innerHTML = '<span><i style="background:var(--line)"></i>' + t.cap[0] + '</span><span><i style="background:var(--ink)"></i>' + t.cap[1] + '</span>';
    playBtn(); if (!D) return;
    $('lead').textContent = t.lead(authors.length, books.length, cities.length); renderPicks(); renderView(); draw();
  }
  $('langs').onclick = function (e) {
    var l = e.target.dataset.l; if (!l) return; lang = l;
    try { localStorage.setItem('lab-books-lang', l); } catch (x) { /* private mode */ }
    applyLang(); if (D) url(); document.title = t.title;
  };
  applyLang();
  function json(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }); }
  Promise.all([json('data.json'), json('geo.json')]).then(function (x) {
    D = x[0]; GEO = x[1]; setup(); $('year').min = 1880; $('year').max = maxY; recount(); hist();
    S.a = authors.findIndex(function (o) { return o.slug === qs.get('a'); });
    S.c = S.a < 0 ? cities.findIndex(function (o) { return o.slug === qs.get('c'); }) : -1;
    applyLang(); $('yr').textContent = $('year').value = S.year; size(); burst(1500);
    new ResizeObserver(size).observe(cv.parentNode); if (document.fonts) document.fonts.ready.then(draw);
  }).catch(function (e) { console.error(e); $('lead').textContent = t.loadErr; });
})();
