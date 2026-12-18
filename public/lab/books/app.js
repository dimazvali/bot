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

  // ── the globe: orthographic, so countries keep their true size; a ray is a great-circle arc lifted above the ground ──
  var RAD = Math.PI / 180, KM = 6371, LAT0 = 42.1, LON0 = 43.6, UNIT = 3;   // UNIT: km in the plane where the dots are packed
  function vec(lat, lon) { var a = lat * RAD, b = lon * RAD, c = Math.cos(a); return [c * Math.cos(b), c * Math.sin(b), Math.sin(a)]; }
  function ang(u, v) { return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))); }
  function dist(lat, lon, lat0, lon0) { return KM * ang(vec(lat, lon), vec(lat0, lon0)); }
  function latlon(v) { return [Math.asin(Math.max(-1, Math.min(1, v[2]))) / RAD, Math.atan2(v[1], v[0]) / RAD]; }
  function wrapD(d) { return d - Math.round(d / 360) * 360; }
  function wrapA(d) { return d - Math.round(d / (2 * Math.PI)) * 2 * Math.PI; }
  function rings(list) {   // [lon, lat, …] outlines as unit vectors, long edges cut into 1.5° steps
    return list.map(function (r) {
      var out = [];
      for (var i = 0; i < r.length; i += 2) {
        var j = (i + 2) % r.length, dl = wrapD(r[j] - r[i]), dp = r[j + 1] - r[i + 1], n = Math.max(1, Math.ceil(Math.hypot(dl, dp) / 1.5));
        for (var k = 0; k < n; k++) Array.prototype.push.apply(out, vec(r[i + 1] + dp * k / n, r[i] + dl * k / n));
      }
      return new Float32Array(out);
    });
  }
  function lines() {         // a graticule every 30°
    var out = [], a, b, l;
    for (a = -150; a <= 180; a += 30) { l = []; for (b = -80; b <= 80; b += 2) Array.prototype.push.apply(l, vec(b, a)); out.push(new Float32Array(l)); }
    for (b = -60; b <= 60; b += 30) { l = []; for (a = -180; a <= 180; a += 2) Array.prototype.push.apply(l, vec(b, a)); out.push(new Float32Array(l)); }
    return out;
  }

  // ── data ──
  var books, authors, cities, land, georgia, grid, maxY, cur, rays;
  function inGeorgia(c) {
    var r = GEO.georgia[0], x = c[4], y = c[3], on = false;
    for (var i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) on = !on;
    }
    return on;
  }
  function setup() {
    land = rings(GEO.land); georgia = rings(GEO.georgia); grid = lines();
    cities = D.cities.map(function (c, i) {
      return { i: i, city: true, n: c, v: vec(c[3], c[4]), home: inGeorgia(c), slug: c[1].normalize('NFD').toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/ +/g, '-') };
    });
    var cl = Math.cos(LAT0 * RAD);
    authors = D.authors.map(function (a, i) {
      var b = D.births[a[6]], x = (b[4] - LON0) * cl * 111.32 / UNIT, y = (LAT0 - b[3]) * 110.57 / UNIT;
      return { i: i, slug: a[0], n: a.slice(1, 4), b: a[4], d: a[5], place: b, epi: a[7], wp: a[8], ax: x, ay: y, x: x, y: y, abroad: !inGeorgia(b) };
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
    authors.forEach(function (a) { a.v = vec(LAT0 - a.y * UNIT / 110.57, LON0 + a.x * UNIT / (111.32 * cl)); });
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
        if (!r) m.set(k, r = { a: a, c: c, n: 0, y: 0, key: k });
        r.n++; r.y = Math.max(r.y, b.y);
      });
    });
    rays = Array.from(m.values()).filter(function (r) { return ang(r.a.v, r.c.v) > 0.0008; });
  }
  // The flight of a ray: along the great circle, lifted in proportion to its length (a tenth of the way across the
  // country is a low hop, another continent a high arc), steeper on take-off than on landing, so the eye reads
  // where it starts. Points are kept in 3D and turned with the globe; behind the globe they are hidden.
  var ARCS = new Map();
  function arc(r) {
    var g = ARCS.get(r.key); if (g) return g;
    var A = r.a.v, B = r.c.v, d = ang(A, B), s = Math.sin(d), h = Math.min(0.32, 0.3 * d), n = Math.max(10, Math.min(96, Math.ceil(d / 0.03)));
    g = new Float32Array((n + 1) * 3);
    for (var i = 0; i <= n; i++) {
      var t = i / n, p = Math.sin((1 - t) * d) / s, q = Math.sin(t * d) / s, e = 1 + h * Math.sin(Math.PI * Math.pow(t, 0.8));
      for (var k = 0; k < 3; k++) g[i * 3 + k] = (A[k] * p + B[k] * q) * e;
    }
    ARCS.set(r.key, g); return g;
  }

  // ── the map ──
  var cv = $('map'), cx = cv.getContext('2d'), W = 0, H = 0, dpr = 1, RP = 1, V = { lat: 30, lon: 24, k: 1 };
  var hov = null, grow = 1, growT0 = 0, growMs = 0, raf = 0, timer = 0, C = {}, FONT = '', fly = null, last = 0, idle = 0, wake = 0, geoPath = null, landPath = null;
  (function () { var s = getComputedStyle(document.documentElement); ['sea', 'sea2', 'land', 'geo', 'dot', 'ink', 'paper', 'text', 'sun', 'grid'].forEach(function (k) { C[k] = s.getPropertyValue('--' + k).trim(); }); })();
  function size() {
    var r = cv.parentNode.getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.min(2.5, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); RP = Math.min(W, H) / 2 * 0.8; clampV(); paint(performance.now());
  }
  var E = [], G = 1, OX = 0, OY = 0, Q = [0, 0, 0];
  function basis() {        // the view: the point (V.lat, V.lon) faces us; E holds the screen axes in world coordinates
    var a = V.lat * RAD, b = V.lon * RAD, sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
    E = [-sb, cb, 0, -sa * cb, -sa * sb, ca, ca * cb, ca * sb, sa]; G = RP * V.k; OX = W / 2; OY = H / 2;
  }
  function pj(x, y, z) { Q[0] = E[0] * x + E[1] * y; Q[1] = E[3] * x + E[4] * y + E[5] * z; Q[2] = E[6] * x + E[7] * y + E[8] * z; }
  function place(o) { pj(o.v[0], o.v[1], o.v[2]); o.sx = OX + Q[0] * G; o.sy = OY - Q[1] * G; o.z = Q[2]; }
  function under(px, py) {  // the point of the globe under the screen point, or null
    var x = (px - OX) / G, y = (OY - py) / G, q = x * x + y * y; if (q > 1) return null;
    var z = Math.sqrt(1 - q); return [x * E[0] + y * E[3] + z * E[6], x * E[1] + y * E[4] + z * E[7], y * E[5] + z * E[8]];
  }
  function clampV() { V.lat = Math.max(-55, Math.min(68, V.lat)); V.lon = wrapD(V.lon); cv.style.touchAction = V.k > 1.05 ? 'none' : 'pan-y'; }
  function hold(ms) { idle = performance.now() + ms; clearTimeout(wake); wake = setTimeout(draw, ms + 50); }
  function zoomAt(f, px, py) {   // the point under the cursor stays under it
    fly = null; hold(20000); basis(); var v = under(px, py);
    V.k = Math.max(1, Math.min(40, V.k * f));
    for (var i = 0; v && i < 3; i++) {
      basis(); var w = under(px, py); if (!w) break;
      var a = latlon(v), b = latlon(w); V.lat += a[0] - b[0]; V.lon += wrapD(a[1] - b[1]); clampV();
    }
    clampV(); draw();
  }
  function flyTo(lat, lon, k, ms) {
    hold(20000);
    if (calm) { V.lat = lat; V.lon = lon; V.k = k; clampV(); return draw(); }
    fly = { t0: performance.now(), ms: ms || 1100, a: { lat: V.lat, lon: V.lon, k: V.k }, b: { lat: lat, lon: V.lon + wrapD(lon - V.lon), k: k } }; draw();
  }
  function frame(o) {       // turn to a writer and their cities (or a city and its writers) and zoom so they fit
    var pts = o.city ? [o.v].concat(Array.from(o.as).map(function (a) { return a.v; })) : Array.from(o.cs).map(function (c) { return c.v; });
    var w = o.city ? 1 : Math.max(1, pts.length / 2), s = [o.v[0] * w, o.v[1] * w, o.v[2] * w];
    pts.forEach(function (v) { s[0] += v[0]; s[1] += v[1]; s[2] += v[2]; });
    var l = Math.hypot(s[0], s[1], s[2]) || 1; s = [s[0] / l, s[1] / l, s[2] / l];
    function spread(c) { var m = Math.max(0.012, ang(c, o.v)); pts.forEach(function (v) { m = Math.max(m, ang(c, v)); }); return m; }
    // seen from straight above an arc looks flat: the camera steps south, so the arcs rise up the screen
    var ll = latlon(s), lat = ll[0] - Math.min(20, spread(s) / RAD * 0.5), th = spread(vec(lat, ll[1]));
    flyTo(lat, ll[1], Math.max(1, Math.min(12, 0.85 / Math.sin(Math.min(th * 1.15, Math.PI / 2)))));
  }
  function draw() { if (!raf && W) raf = requestAnimationFrame(paint); }
  function burst(ms) { if (!calm) { grow = 0; growT0 = performance.now(); growMs = ms; } draw(); }
  function upx() { return UNIT * G / KM; }   // screen pixels in one unit of the dot plane
  function dotR(a) { return Math.max(a.abroad ? 2.4 : 1.6, a.r * upx()); }
  function cityR(c) { return (2 + Math.sqrt(Math.min(c.k, 400)) * 0.7) * Math.min(1.5, Math.pow(V.k, 0.2)) * Math.min(1, 0.55 + W / 2000); }
  function focus() { return hov || (S.a >= 0 ? authors[S.a] : S.c >= 0 ? cities[S.c] : null); }
  function spinning() { return !calm && !focus() && !pts.size && !fly && V.k < 1.4 && performance.now() > idle; }
  function tick(now) {
    var dt = last ? Math.min(80, now - last) : 0, live = false; last = now;
    if (grow < 1) { var q = Math.max(0, Math.min(1, (now - growT0) / growMs)); grow = 1 - Math.pow(1 - q, 3); live = q < 1; }
    if (fly) {
      var u = Math.min(1, (now - fly.t0) / fly.ms), e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(2 - 2 * u, 3) / 2;
      V.lat = fly.a.lat + (fly.b.lat - fly.a.lat) * e; V.lon = fly.a.lon + (fly.b.lon - fly.a.lon) * e;
      V.k = Math.exp(Math.log(fly.a.k) + (Math.log(fly.b.k) - Math.log(fly.a.k)) * e); clampV();
      if (u >= 1) fly = null; live = true;
    } else if (spinning()) { V.lon -= dt * 0.004; clampV(); live = true; }   // 4° a second, west to east as the Earth turns
    if (!live) last = 0;
    return live;
  }
  function ring(p, r) {     // an outline on the visible half; where it goes behind, it follows the rim of the globe
    var n = r.length / 3, s = -1, i, k;
    for (i = 0; i < n; i++) { pj(r[i * 3], r[i * 3 + 1], r[i * 3 + 2]); if (Q[2] >= 0) { s = i; break; } }
    if (s < 0) return;
    var hid = false, a0 = 0, acc = 0, pa = 0, lx = 0, ly = 0, lz = 0, t, a;
    for (k = 0; k <= n; k++) {
      i = (s + k) % n; pj(r[i * 3], r[i * 3 + 1], r[i * 3 + 2]);
      var x = Q[0], y = Q[1], z = Q[2];
      if (z >= 0) {
        if (hid) { t = lz / (lz - z); a = Math.atan2(-(ly + (y - ly) * t), lx + (x - lx) * t); acc += wrapA(a - pa); p.arc(OX, OY, G, a0, a0 + acc, acc < 0); hid = false; }
        if (k) p.lineTo(OX + x * G, OY - y * G); else p.moveTo(OX + x * G, OY - y * G);
      } else {
        if (!hid) { t = lz / (lz - z); a0 = pa = Math.atan2(-(ly + (y - ly) * t), lx + (x - lx) * t); acc = 0; hid = true; }
        a = Math.atan2(-y, x); acc += wrapA(a - pa); pa = a;
      }
      lx = x; ly = y; lz = z;
    }
    p.closePath();
  }
  function trace(g, upto, ground) {   // the visible part of a flight (or of its shadow on the ground)
    var n = g.length / 3 - 1, m = upto * n, j = Math.floor(m), pen = false;
    for (var i = 0; i <= Math.min(n, j + 1); i++) {
      var k = i * 3, x = g[k], y = g[k + 1], z = g[k + 2];
      if (i > j) { var f = m - j; if (f <= 0) break; x = g[k - 3] + (x - g[k - 3]) * f; y = g[k - 2] + (y - g[k - 2]) * f; z = g[k - 1] + (z - g[k - 1]) * f; }
      if (ground) { var l = Math.hypot(x, y, z); x /= l; y /= l; z /= l; }
      pj(x, y, z);
      if (Q[2] < 0 && Q[0] * Q[0] + Q[1] * Q[1] < 1) { pen = false; continue; }
      if (pen) cx.lineTo(OX + Q[0] * G, OY - Q[1] * G); else { cx.moveTo(OX + Q[0] * G, OY - Q[1] * G); pen = true; }
    }
  }
  function lw(r, sel) { var z = Math.min(1.8, Math.pow(V.k, 0.25)); return (sel ? 1 + Math.log(r.n) * 0.55 : 0.6 + Math.log(r.n) * 0.4) * z; }
  function disc(x, y, r, fill, stroke, w) {
    cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = fill; cx.fill();
    if (stroke) { cx.lineWidth = w; cx.strokeStyle = stroke; cx.stroke(); }
  }
  function paint(now) {
    raf = 0; var live = tick(now); basis();
    var f = focus(), mine = f ? rays.filter(function (r) { return r.a === f || r.c === f; }) : [], hit = f ? (f.city ? f.as : f.cs) : null;
    var dots = upx() > 1.1;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H); cx.lineCap = cx.lineJoin = 'round';
    authors.forEach(place); cities.forEach(place);

    // the ball: sea lit from the upper left, the grid, land, Georgia
    var gr = cx.createRadialGradient(OX - G * 0.4, OY - G * 0.45, G * 0.05, OX, OY, G);
    gr.addColorStop(0, C.sea2); gr.addColorStop(1, C.sea);
    disc(OX, OY, G, gr); cx.save(); cx.clip();
    cx.beginPath(); grid.forEach(function (g) { trace(g, 1, false); }); cx.strokeStyle = C.grid; cx.lineWidth = 1; cx.stroke();
    landPath = new Path2D(); land.forEach(function (r) { ring(landPath, r); }); cx.fillStyle = C.land; cx.fill(landPath, 'evenodd');
    geoPath = new Path2D(); georgia.forEach(function (r) { ring(geoPath, r); }); cx.fillStyle = C.geo; cx.fill(geoPath);
    cx.strokeStyle = C.ink; cx.lineWidth = Math.min(2.5, 0.8 + V.k * 0.08); cx.stroke(geoPath);
    cx.restore();

    // shadows of the chosen rays on the ground
    if (mine.length) { cx.beginPath(); mine.forEach(function (r) { trace(arc(r), hov ? 1 : grow, true); }); cx.strokeStyle = C.paper; cx.globalAlpha = 0.28; cx.lineWidth = 1.2; cx.stroke(); }
    // all rays, batched by width
    var by = new Map();
    rays.forEach(function (r) { var w = Math.round(lw(r) * 4) / 4; if (!by.has(w)) by.set(w, []); by.get(w).push(r); });
    cx.strokeStyle = C.ink; cx.globalAlpha = (f ? 0.07 : 0.3) / Math.sqrt(Math.max(1, V.k / 2));   // close up, the thousand rays thin out
    by.forEach(function (list, w) { cx.beginPath(); cx.lineWidth = w; list.forEach(function (r) { trace(arc(r), f ? 1 : grow, false); }); cx.stroke(); });
    if (timer && !f) {   // playing: this year's rays light up
      cx.beginPath(); rays.forEach(function (r) { if (S.year - r.y < 2) trace(arc(r), 1, false); });
      cx.globalAlpha = 0.7; cx.strokeStyle = C.paper; cx.lineWidth = 4; cx.stroke(); cx.globalAlpha = 1; cx.strokeStyle = C.sun; cx.lineWidth = 2; cx.stroke();
    }

    // cities and writers on the near side
    cities.forEach(function (c) {
      if (!c.k || c.slug === 'tbilisi' || c.z < 0.02) return;
      var on = !f || f === c || (hit && hit.has(c));
      if (c.home) { if (!dots && !(f && on)) return; cx.globalAlpha = on ? 1 : 0.35; cx.strokeStyle = f && on ? C.ink : C.dot; cx.lineWidth = 1.5; cx.strokeRect(c.sx - 4, c.sy - 4, 8, 8); return; }
      cx.globalAlpha = on ? 1 : 0.3; if (f === c) disc(c.sx, c.sy, cityR(c) + 2, C.sun, C.paper, 2.5); else disc(c.sx, c.sy, cityR(c), C.ink, C.paper, 1);
    });
    authors.forEach(function (a) {
      if (!a.k || a.z < 0.02) return;
      var on = !f || f === a || (hit && hit.has(a));
      if (!dots && !a.abroad && !(f && on)) return;
      cx.globalAlpha = on ? 1 : 0.3; disc(a.sx, a.sy, dotR(a) * (f === a ? 1.6 : 1), f && on ? C.ink : C.dot, f === a || a.abroad ? C.paper : null, 1.5);
    });
    // the chosen rays fly above everything
    cx.globalAlpha = Math.min(0.85, 3 / Math.sqrt(mine.length)); cx.strokeStyle = C.ink;   // many rays of one city must not melt into a wedge
    mine.forEach(function (r) { cx.beginPath(); cx.lineWidth = lw(r, true); trace(arc(r), hov ? 1 : grow, false); cx.stroke(); });
    if (f && !f.city && !dots) disc(f.sx, f.sy, 4.5, C.ink, C.paper, 2);
    cx.globalAlpha = 1; labels(f, hit, dots);
    if (live) draw();
  }
  function labels(f, hit, dots) {
    var boxes = [], small = W < 600, px = small ? 12 : 14;
    cx.textBaseline = 'middle';
    function put(txt, x, y, r, size, bold, low) {
      cx.font = (bold ? '600 ' : '') + size + 'px ' + FONT;
      var w = cx.measureText(txt).width, up = y - r - size * 0.7, dn = y + r + size * 0.7, d = r * 0.7 + 3, e = r * 0.7 + size * 0.55, at = [[x + r + 4, y], [x - r - 4 - w, y], [x - w / 2, up], [x - w / 2, dn], [x - d - w, y - e], [x - d - w, y + e], [x + d, y - e], [x + d, y + e]];
      if (low) at = [at[3], at[2]].concat(at);
      var light = cx.isPointInPath(landPath, x * dpr, y * dpr, 'evenodd');   // dark letters on land, light ones on the sea
      for (var i = 0; i < at.length; i++) {
        var b = [at[i][0] - 2, at[i][1] - size * 0.55, at[i][0] + w + 2, at[i][1] + size * 0.55];
        if (b[0] < 2 || b[2] > W - 2 || b[1] < 2 || b[3] > H - 2) continue;
        if (boxes.some(function (o) { return b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]; })) continue;
        boxes.push(b); cx.lineWidth = 3.5; cx.strokeStyle = light ? C.geo : C.paper; cx.strokeText(txt, at[i][0], at[i][1]);
        cx.fillStyle = light ? C.paper : C.text; cx.fillText(txt, at[i][0], at[i][1]); return;
      }
    }
    function cityLabel(c, bold) { put(c.n[li], c.sx, c.sy, c.home ? 5 : cityR(c), px, bold, c.home); }
    if (f && f.z > 0) { if (f.city) cityLabel(f, true); else put(f.n[li], f.sx, f.sy, dots ? dotR(f) * 1.6 + 2 : 6, px + 1, true); }
    var cs = cities.filter(function (c) { return c.k && c !== f && c.z > 0.15 && (!f || hit.has(c)); }).sort(function (a, b) { return b.k - a.k; });
    cs.forEach(function (c) {   // the bigger city speaks first, the smaller ones keep off its dot and name
      if (c.home && !f && !dots && c.slug !== 'tbilisi') return;
      if (!c.home) { var r = cityR(c) * 0.7; boxes.push([c.sx - r, c.sy - r, c.sx + r, c.sy + r]); }
      cityLabel(c, c.slug === 'tbilisi');
    });
    if (upx() > 2.4) {
      authors.forEach(function (a) { if (a.k && a.z > 0) { var r = dotR(a) * 0.7; boxes.push([a.sx - r, a.sy - r, a.sx + r, a.sy + r]); } });   // names keep off other writers' dots
      authors.slice().sort(function (a, b) { return b.k - a.k; }).forEach(function (a) {
        if (!a.k || a === f || a.z < 0.15 || (f && !hit.has(a))) return;
        if (a.sx > 0 && a.sx < W && a.sy > 0 && a.sy < H) put(a.n[li], a.sx, a.sy, dotR(a), 13);
      });
    }
  }
  function pick(px, py, touch) {
    var best = null, bd = touch ? 22 : 11, dots = upx() > 1.1;
    authors.forEach(function (a) { if (!a.k || a.z < 0.02 || (!dots && !a.abroad)) return; var d = Math.hypot(a.sx - px, a.sy - py) - dotR(a) * 0.5; if (d < bd) { bd = d; best = a; } });
    cities.forEach(function (c) { if (!c.k || c.z < 0.02 || c.slug === 'tbilisi' || (c.home && !dots)) return; var d = Math.hypot(c.sx - px, c.sy - py) - cityR(c); if (d < bd) { bd = d; best = c; } });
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
  cv.addEventListener('pointerdown', function (e) { cv.setPointerCapture(e.pointerId); if (!pts.size) moved = 0; pts.set(e.pointerId, at(e)); pinch = 0; fly = null; hold(20000); });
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
    if (moved > 4) {          // dragging turns the globe
      V.lon -= (p[0] - o[0]) / G / RAD; V.lat += (p[1] - o[1]) / G / RAD; clampV();
      hov = null; tip(); cv.classList.add('drag'); draw();
    }
  });
  function up(e) {
    if (!pts.delete(e.pointerId)) return;
    cv.classList.remove('drag'); pinch = 0; hold(20000);
    if (e.type !== 'pointerup' || moved > 4 || !D) return;
    var p = at(e), o = pick(p[0], p[1], e.pointerType === 'touch'); tip();
    if (!o && upx() < 1.1 && geoPath && cx.isPointInPath(geoPath, p[0] * dpr, p[1] * dpr)) return flyTo(LAT0, LON0, 9);   // a tap on Georgia opens it up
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
    a.cs.forEach(function (c) { var d = dist(c.n[3], c.n[4], a.place[3], a.place[4]); if (d > km) { km = d; far = c; } });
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
    S.a = o && !o.city ? o.i : -1; S.c = o && o.city ? o.i : -1; hov = null; renderView(); url(); burst(900); if (o) frame(o);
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
    $('cap').innerHTML = '<span><i style="background:var(--hist)"></i>' + t.cap[0] + '</span><span><i style="background:var(--ink)"></i>' + t.cap[1] + '</span>';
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
    applyLang(); $('yr').textContent = $('year').value = S.year; size(); burst(1800); hold(2500);
    var o = S.a >= 0 ? authors[S.a] : S.c >= 0 ? cities[S.c] : null; if (o) frame(o);
    new ResizeObserver(size).observe(cv.parentNode); if (document.fonts) document.fonts.ready.then(draw);
  }).catch(function (e) { console.error(e); $('lead').textContent = t.loadErr; });
})();
