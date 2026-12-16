(function () {
  'use strict';
  var I = window.HARVEST_I18N, G = window.HARVEST_GLYPHS, $ = function (s) { return document.querySelector(s); };
  var q = new URLSearchParams(location.search), stored = null;
  try { stored = localStorage.getItem('harvest-lang'); } catch (e) { }
  var lang = [q.get('lang'), stored, document.documentElement.lang, 'ru'].filter(function (l) { return I[l]; })[0];
  var T = I[lang], D, sel = null, year = 2018, pid = 'grapes', mode = 'A', timer = null;
  var small = matchMedia('(max-width:700px)'), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  var REG = ['AJ', 'GU', 'SZ', 'IM', 'RL', 'SJ', 'SK', 'MM', 'KK', 'TB', 'KA'];
  // every region is planted in its own direction
  var ANGLE = { AJ: 25, GU: -20, SZ: 40, IM: 8, RL: -35, SJ: -12, SK: 5, MM: 60, KK: 18, TB: 0, KA: -38 };

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(v, d) {
    if (d === undefined) d = Math.abs(v) < 100 && v % 1 ? 1 : 0;
    return v.toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function pct(r) { var p = Math.round(r * 100); return (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p) + '%'; }
  function icon(id) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#g-' + id + '"/></svg>'; }
  function prod() { return D.products.filter(function (p) { return p.id === pid; })[0]; }
  function yi() { return year - D.years[0]; }
  function known(v) { return v !== null; }
  function track(ev, o) { if (window.gtag) window.gtag('event', ev, o); }

  // ── geometry ──
  var K = Math.cos(42.2 * Math.PI / 180), X0 = 39.93, Y0 = 43.62, S = 1200 / ((46.78 - X0) * K);
  // The map lies tilted away from the viewer, and every region is a slab on it: the more it grows, the higher it stands.
  // scripts/geostat-agriculture/relief.py draws the mountains in the same frame.
  var TILT = .78, BASE = 9, LIFT = 66;
  function xy(p) { return [(p[0] - X0) * K * S, (Y0 - p[1]) * S * TILT]; }
  function pathOf(rings) { return rings.map(function (r) { return 'M' + r.map(function (p) { p = xy(p); return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L') + 'Z'; }).join(''); }
  function inside(x, y, rings) {
    var c = false;
    rings.forEach(function (r) {
      for (var i = 0, j = r.length - 1; i < r.length; j = i++) {
        if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
      }
    });
    return c;
  }
  function rnd(seed) { return function () { seed = (seed + 0x6D2B79F5) | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  var shape = {}, occ;
  function free(x, y, rings) { return inside(x, y, rings) && !occ.some(function (o) { return inside(x, y, o); }); }
  function prepare() {
    occ = D.occupied.map(function (rs) { return rs.map(function (r) { return r.map(xy); }); });
    REG.forEach(function (id) {
      var rings = D.regions[id].map(function (r) { return r.map(xy); }), pts = [].concat.apply([], rings), cells = [], x, y;
      var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
      var box = [Math.min.apply(0, xs), Math.min.apply(0, ys), Math.max.apply(0, xs), Math.max.apply(0, ys)];
      for (x = box[0]; x < box[2]; x += 6) for (y = box[1]; y < box[3]; y += 6) if (free(x, y, rings)) cells.push([x, y]);
      var cx = cells.reduce(function (s, p) { return s + p[0]; }, 0) / cells.length, cy = cells.reduce(function (s, p) { return s + p[1]; }, 0) / cells.length;
      shape[id] = { rings: rings, box: box, area: cells.length * 36, cells: cells, mass: [cx, cy] };
    });
  }
  // The name stands where it fits inside the region, as near the centre of mass as possible.
  function placeNames() {
    REG.forEach(function (id) {
      var s = shape[id], w = T.r[id].length * (lang === 'ka' ? 5 : 4.6) + 4, best = null;
      s.cells.forEach(function (c) {
        var d = Math.hypot(c[0] - s.mass[0], c[1] - s.mass[1]), miss = 0;
        for (var k = -4; k <= 4; k++) [-11, 5].forEach(function (dy) { if (!free(c[0] + w * k / 4, c[1] + dy, s.rings)) miss++; });
        if (!best || d + miss * 40 < best.d) best = { d: d + miss * 40, c: c };
      });
      s.c = best.c; s.w = w;
    });
  }
  // Beds: a lattice turned by the region's own angle, as dense as its fullest year needs, then shuffled:
  // the n-th glyph always stands in the same place, so a year only adds or removes plants.
  function beds(id, need, size) {
    var s = shape[id], r = size * .42, a = ANGLE[id] * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), best = [], named = !small.matches;
    var mx = (s.box[0] + s.box[2]) / 2, my = (s.box[1] + s.box[3]) / 2, R = Math.hypot(s.box[2] - s.box[0], s.box[3] - s.box[1]) / 2;
    for (var step = Math.min(size * 1.5, Math.sqrt(s.area / Math.max(1, need))); step > 3; step *= .95) {
      best = [];
      var m = Math.min(r, step * .5);
      for (var v = -R; v <= R; v += step) for (var u = -R; u <= R; u += step) {
        var x = mx + u * ca - v * sa, y = my + u * sa + v * ca;
        if (named && Math.abs(x - s.c[0]) < s.w + r && Math.abs(y - s.c[1] + 5) < 8 + r) continue;
        if (free(x - m, y - m, s.rings) && free(x + m, y - m, s.rings) && free(x - m, y + m, s.rings) && free(x + m, y + m, s.rings)) best.push([x, y]);
      }
      if (best.length >= need) break;
    }
    var f = rnd(id.charCodeAt(0) * 99 + id.charCodeAt(1)), i, j, t;
    for (i = best.length - 1; i > 0; i--) { j = Math.floor(f() * (i + 1)); t = best[i]; best[i] = best[j]; best[j] = t; }
    return best.slice(0, need);
  }

  // ── map ──
  var plants = {}, now = {}, aim = {}, raf = 0;
  function drawMap() {
    placeNames();
    var h = '<defs><pattern id="relief" width="1200" height="484" patternUnits="userSpaceOnUse"><image href="relief.webp" width="1200" height="484" preserveAspectRatio="none"/></pattern></defs>';
    // north to south, so that a raised slab covers what is behind it
    h += D.order.map(function (id) {
      var o = id[0] === 'O', d = pathOf(o ? D.occupied[id[1]] : D.regions[id]), face = ' fill-rule="evenodd" d="' + d + '"';
      return '<g class="slab" data-b="' + id + '">' + '<path class="wall"/><path class="wall"/><path class="wall"/>' +
        '<g class="top">' + (o ? '<path class="occ"' + face + '/>' : '<path class="reg" data-r="' + id + '" tabindex="0" role="button"' + face + '/>') +
        '<path class="hills" fill="url(#relief)"' + face + '/><g class="plants"></g></g></g>';
    }).join('');
    h += REG.map(function (id) { var c = shape[id].c; return '<g class="name" data-b="' + id + '"><text class="lbl" x="' + c[0].toFixed(0) + '" y="' + c[1].toFixed(0) + '">' + esc(T.r[id]) + '</text></g>'; }).join('');
    var m = $('#map'); m.innerHTML = h; m.setAttribute('aria-label', T.map);
    slabs = D.order.map(function (id) {
      var g = m.querySelector('.slab[data-b=' + id + ']');
      return { id: id, walls: g.querySelectorAll('.wall'), top: g.querySelector('.top'), name: m.querySelector('.name[data-b=' + id + ']'), edges: fronts(id[0] === 'O' ? D.occupied[id[1]] : D.regions[id]) };
    });
    slabs.forEach(raise);
    m.querySelectorAll('.reg').forEach(function (reg) {
      var id = reg.dataset.r, p = reg.closest('.slab');
      p.onclick = function () { pick(id); };
      p.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(id); } };
      p.onpointermove = function (e) { reg.classList.add('hov'); tip(e, regionTip(id)); };
      p.onpointerleave = function () { reg.classList.remove('hov'); tip(); };
    });
    m.querySelectorAll('.occ').forEach(function (p) { p.onpointermove = function (e) { tip(e, esc(T.occ)); }; p.onpointerleave = function () { tip(); }; });
  }
  // Edges that face the viewer, by the way they look: to the west (lit), south, east (in shade).
  // Outer rings run counter-clockwise, so the front ones go from west to east.
  var slabs = [];
  function fronts(rings) {
    var out = [[], [], []];
    rings.forEach(function (r) {
      r = r.map(xy);
      r.forEach(function (a, i) {
        var b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1];
        if (dx > 0) out[dy > dx * .6 ? 0 : dy < -dx * .6 ? 2 : 1].push([a, b]);
      });
    });
    return out;
  }
  function raise(s) {
    var h = now[s.id] === undefined ? BASE : now[s.id];
    s.edges.forEach(function (es, i) {
      s.walls[i].setAttribute('d', es.map(function (e) { var a = e[0], b = e[1]; return 'M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + 'L' + b[0].toFixed(1) + ' ' + b[1].toFixed(1) + 'V' + (b[1] - h).toFixed(1) + 'L' + a[0].toFixed(1) + ' ' + (a[1] - h).toFixed(1) + 'Z'; }).join(''));
    });
    s.top.setAttribute('transform', 'translate(0 ' + (-h).toFixed(1) + ')');
    if (s.name) s.name.setAttribute('transform', 'translate(0 ' + (-h).toFixed(1) + ')');
  }
  // Full height is the record of this product over all regions and years, so the years can be compared.
  function lift(jump) {
    var p = prod(), max = 0, from = {}, t0 = performance.now();
    REG.forEach(function (id) { if (p.s[id]) max = Math.max(max, Math.max.apply(0, p.s[id])); });
    REG.forEach(function (id) { aim[id] = BASE + (p.s[id] ? p.s[id][yi()] / max * LIFT : 0); from[id] = now[id] === undefined ? BASE : now[id]; });
    hideNames(); cancelAnimationFrame(raf);
    (function step(t) {
      var k = jump || calm ? 1 : Math.max(0, Math.min(1, (t - t0) / 650)), e = 1 - Math.pow(1 - k, 3);
      slabs.forEach(function (s) {
        if (aim[s.id] === undefined) return;
        var h = from[s.id] + (aim[s.id] - from[s.id]) * e;
        if (h !== now[s.id]) { now[s.id] = h; raise(s); }
      });
      if (k < 1) raf = requestAnimationFrame(step);
    })(t0);
  }
  // a name goes away while a slab in front of it covers its place
  function hideNames() {
    function high(id) { return aim[id] === undefined ? BASE : aim[id]; }
    slabs.forEach(function (s, i) {
      if (!s.name) return;
      var c = shape[s.id].c, y = c[1] - high(s.id) - 5;
      s.name.classList.toggle('off', slabs.slice(i + 1).some(function (f) {
        if (high(f.id) < high(s.id) + 12) return false;
        var rings = f.id[0] === 'O' ? occ[f.id[1]] : shape[f.id].rings;
        for (var t = 0; t <= high(f.id); t += 4) for (var k = -1; k <= 1; k++) if (inside(c[0] + k * shape[s.id].w * .7, y + t, rings)) return true;
        return false;
      }));
    });
  }
  function regionTip(id) {
    var p = prod(), s = p.s[id];
    return '<b>' + esc(T.r[id]) + ', ' + year + '</b>' + (s ? num(s[yi()], 1) + ' ' + esc(T.u[p.unit]) + '<br>' + esc(T.share.replace('{p}', num(s[yi()] / p.s.GE[yi()] * 100, 0) + '%')) : esc(T.lumped));
  }
  function plant() {
    var p = prod(), unit = p.glyph[small.matches ? 1 : 0], size = small.matches ? 38 : 17;
    plants = {};
    REG.forEach(function (id) {
      var box = $('.slab[data-b=' + id + '] .plants'), h = '';
      if (!p.s[id]) { box.innerHTML = ''; return; }
      var n = plants[id] = p.s[id].map(function (v) { return Math.round(v / unit); });
      // lower plants over upper ones
      beds(id, Math.max.apply(0, n), size).map(function (c, i) { return { x: c[0], y: c[1], i: i }; }).sort(function (a, z) { return a.y - z.y; }).forEach(function (c) {
        h += '<g transform="translate(' + (c.x - size / 2).toFixed(1) + ' ' + (c.y - size / 2).toFixed(1) + ')"><use class="g" data-i="' + c.i + '" data-r="' + id + '" href="#g-' + pid + '" width="' + size + '" height="' + size + '" style="transition-delay:' + (c.i * 37 % 260) + 'ms"/></g>';
      });
      box.innerHTML = h;
    });
    void $('#map').getBoundingClientRect();
    grow(); lift();
  }
  function grow() {
    var i = yi();
    document.querySelectorAll('#map .g').forEach(function (g) {
      var n = plants[g.dataset.r], k = +g.dataset.i;
      g.classList.toggle('on', k < n[i]); g.classList.toggle('ghost', k >= n[i] && k < n[0]);
    });
  }

  // ── side panel ──
  function side() {
    var p = prod(), i = yi(), lumped = sel && !p.s[sel], s = p.s[sel && !lumped ? sel : 'GE'];
    $('#sName').textContent = T.p[pid] + ', ' + (sel ? T.r[sel] : T.country);
    $('#sVal').textContent = lumped ? '…' : num(s[i], s[i] < 100 ? 1 : 0);
    $('#sUnit').textContent = lumped ? T.lumped : T.u[p.unit] + ', ' + year;
    $('#sDelta').textContent = lumped || (i && !s[0]) ? '' : i ? T.since.replace('{d}', pct(s[i] / s[0] - 1)) : T.sinceNone;
    $('#sChart').innerHTML = lumped ? '' : line([{ s: s, c: 'var(--land)' }], { w: 320, h: 120, right: 8, mark: i, unit: T.u[p.unit], zero: true });
    bindTips($('#sChart'));
    $('#clear').textContent = T.back; $('#clear').classList.toggle('on', !!sel);
    $('#sWhy').textContent = T.note[pid];
    var ids = REG.filter(function (r) { return p.s[r]; }).sort(function (a, b) { return p.s[b][i] - p.s[a][i]; }), max = p.s[ids[0]][i];
    function row(name, v) { return '<span>' + esc(name) + '</span><span class="b"><i style="width:' + Math.min(100, v / max * 100).toFixed(1) + '%"></i></span><span class="num">' + num(v, 1) + '</span>'; }
    $('#rank').innerHTML = ids.slice(0, 7).map(function (r) { return '<li><button data-r="' + r + '" aria-pressed="' + (r === sel) + '">' + row(T.r[r], p.s[r][i]) + '</button></li>'; }).join('') +
      (p.s.other ? '<li><div>' + row(T.other, p.s.other[i]) + '</div></li>' : '');
    $('#rank').querySelectorAll('button').forEach(function (b) { b.onclick = function () { pick(b.dataset.r); }; });
    document.querySelectorAll('.reg').forEach(function (x) {
      var r = x.dataset.r, v = p.s[r];
      x.classList.toggle('sel', r === sel); x.setAttribute('aria-pressed', r === sel);
      x.setAttribute('aria-label', T.r[r] + ': ' + (v ? num(v[i], 1) + ' ' + T.u[p.unit] : T.lumped));
    });
  }
  function table() {
    var p = prod(), ids = ['GE'].concat(REG.filter(function (r) { return p.s[r]; }), p.s.other ? ['other'] : []);
    $('#tblBox').innerHTML = '<table class="num"><caption>' + esc(T.tcap.replace('{p}', T.p[pid]).replace('{u}', T.u[p.unit])) + '</caption><thead><tr><th scope="col">' + esc(T.region) + '</th>' + D.years.map(function (y) { return '<th scope="col">' + y + '</th>'; }).join('') + '</tr></thead><tbody>' +
      ids.map(function (r) { return '<tr><th scope="row">' + esc(r === 'GE' ? T.country : r === 'other' ? T.other : T.r[r]) + '</th>' + p.s[r].map(function (v) { return '<td>' + num(v, 1) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
  }
  function key() {
    var p = prod(), u = p.glyph[small.matches ? 1 : 0], g = T.g[p.unit];
    $('#key').innerHTML = '<span>' + esc(T.high) + '</span><span>' + icon(pid) + esc(T.glyph.replace('{n}', u < 1 ? num(u * 1000) + ' ' + g[0] : num(u) + ' ' + g[1])) + '</span><span class="pale">' + icon(pid) + esc(T.ghost) + '</span><span>' + esc(T.scatter) + '</span>';
  }

  // ── charts ──
  // series: {s: [a value or null per year], c: colour, n: label at the end of the line; if s is a change since 2018, a: the real values, u: their unit}. One y axis, from zero or from o.min.
  function line(series, o) {
    var w = o.w, h = o.h, L = o.left === undefined ? 6 : o.left, R = o.right, B = 24, TT = 14, ys = D.years, first = 7, last = 0, out;
    var all = [].concat.apply([], series.map(function (x) { return x.s; })).filter(known), lo = o.zero ? 0 : o.min, hi = o.max || Math.max.apply(0, all) * 1.05;
    series.forEach(function (x) { x.s.forEach(function (v, i) { if (known(v)) { first = Math.min(first, i); last = Math.max(last, i); } }); });
    function X(i) { return +(L + (i - first) / (last - first) * (w - L - R)).toFixed(1); }
    function Y(v) { return +(TT + (hi - v) / (hi - lo) * (h - TT - B)).toFixed(1); }
    out = '<svg class="ch num" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(series.map(function (x) { return (x.n ? x.n + ': ' : '') + x.s.map(function (v, i) { return known(v) ? ys[i] + ' — ' + (x.a ? num(x.a[i], 0) + ' ' + x.u : num(v)) : ''; }).filter(Boolean).join('; '); }).join('. ')) + '">';
    (o.ticks || [lo]).forEach(function (t) { out += '<line class="grid" x1="' + L + '" x2="' + (w - R) + '" y1="' + Y(t) + '" y2="' + Y(t) + '"/>' + (o.ticks ? '<text x="' + (L - 8) + '" y="' + (Y(t) + 5) + '" text-anchor="end">' + pct(t) + '</text>' : ''); });
    out += '<text x="' + X(first) + '" y="' + (h - 4) + '">' + ys[first] + '</text><text x="' + X(last) + '" y="' + (h - 4) + '" text-anchor="end">' + ys[last] + '</text>';
    series.forEach(function (x) {
      var pts = x.s.map(function (v, i) { return known(v) ? X(i) + ' ' + Y(v) : null; }).filter(Boolean), m = o.mark === undefined ? last : o.mark;
      out += '<path class="ln" stroke="' + x.c + '" d="M' + pts.join('L') + '"/><circle class="dot" r="5.5" fill="' + x.c + '" cx="' + X(m) + '" cy="' + Y(x.s[m]) + '"/>';
      if (x.n) out += '<text class="v" x="' + (w - R + 12) + '" y="' + (Y(x.s[last]) + 1) + '">' + pct(x.s[last]) + '</text><text class="nm" x="' + (w - R + 12) + '" y="' + (Y(x.s[last]) + 18) + '">' + esc(x.n) + '</text><text x="' + (w - R + 12) + '" y="' + (Y(x.s[last]) + 35) + '">' + num(x.a[first], 0) + ' → ' + num(x.a[last], 0) + ' ' + esc(x.u) + '</text>';
    });
    for (var i = first; i <= last; i++) {
      var bw = (w - L - R) / (last - first), html = '<b>' + ys[i] + '</b>' + series.map(function (x) { return (x.n ? esc(x.n) + ': ' : '') + (x.a ? num(x.a[i], 0) + ' ' + esc(x.u) + (i ? ' (' + pct(x.s[i]) + ')' : '') : num(x.s[i])) + (o.unit ? ' ' + esc(o.unit) : ''); }).join('<br>');
      out += '<rect class="hit" x="' + (X(i) - bw / 2) + '" y="0" width="' + bw + '" height="' + h + '" data-tip="' + esc(html) + '"/>';
    }
    return out + '</svg>';
  }
  function bindTips(box) { box.querySelectorAll('[data-tip]').forEach(function (r) { r.onpointermove = function (e) { tip(e, r.dataset.tip); }; r.onpointerleave = function () { tip(); }; }); }

  function movers() {
    var s0 = small.matches, CAP = 1.3, DOWN = .7, ZERO = s0 ? .42 : .38, list = D.movers.map(function (m) {
      var s = m.s, a = mode === 'A' ? (s[0] + s[1]) / 2 : s[3], b = mode === 'A' ? (s[6] + s[7]) / 2 : s[7];
      return { id: m.id, r: b / a - 1, a: a, b: b };
    }).sort(function (x, y) { return y.r - x.r; });
    // the same length means the same percentage on both sides of zero
    var per = Math.min((1 - ZERO - (s0 ? .29 : .18)) / CAP, (ZERO - (s0 ? .26 : .14)) / DOWN);
    $('#movers').style.setProperty('--zero', ZERO * 100 + '%');
    $('#movers').innerHTML = list.map(function (m) {
      var cut = m.r > CAP, up = m.r >= 0, w = Math.min(Math.abs(m.r), CAP) * per * 100, left = up ? ZERO * 100 : ZERO * 100 - w;
      var html = '<b>' + esc(T.p[m.id]) + '</b>' + num(m.a, m.a < 100 ? 1 : 0) + ' → ' + num(m.b, m.b < 100 ? 1 : 0) + (cut ? '<br>' + esc(T.off) : '');
      return '<div class="mv" data-tip="' + esc(html) + '">' + icon(m.id) + '<span>' + esc(T.p[m.id]) + '</span><span class="tr num"><i class="' + (up ? 'p' : 'm') + (cut ? ' cut' : '') + '" style="left:' + left.toFixed(2) + '%;width:' + w.toFixed(2) + '%"></i><b style="' + (up ? 'left:' + (left + w).toFixed(2) : 'right:' + (100 - left).toFixed(2)) + '%">' + pct(m.r) + '</b></span></div>';
    }).join('');
    bindTips($('#movers'));
    $('#segNote').textContent = mode === 'A' ? T.mAn : T.mBn;
    $('#seg').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.m === mode); });
  }
  function cows() {
    var s = D.story, idx = function (a) { return a.map(function (v) { return v / a[0] - 1; }); };
    $('#cows').innerHTML = line([{ s: idx(s.perCow), c: 'var(--up)', n: T.perCow, a: s.perCow, u: T.uPer }, { s: idx(s.milk), c: 'var(--blue)', n: T.milk2, a: s.milk, u: T.uMilk }, { s: idx(s.cows), c: 'var(--down)', n: T.cows, a: s.cows, u: T.uCows }],
      { w: small.matches ? 380 : 560, h: small.matches ? 270 : 320, left: 48, right: small.matches ? 172 : 180, min: -.22, max: .2, ticks: [-.2, -.1, 0, .1, .2] });
    bindTips($('#cows'));
  }
  // pork: every year's column is split into companies (below) and families (above)
  function pork() {
    var s = D.story, W = small.matches ? 380 : 560, H = 290, B = 26, TOP = 24, bw = small.matches ? 36 : 44, step = W / 8, base = H - B;
    function len(v) { return (base - TOP) * v / 33; }
    var lg = '<div class="lg low"><span><i style="background:var(--land)"></i>' + esc(T.farm) + '</span><span><i style="background:var(--pig)"></i>' + esc(T.fam) + '</span></div>';
    var o = '<svg class="ch num" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' +
      esc(T.fh + ': ' + s.pork.map(function (v, i) { return D.years[i] + ' — ' + num(v, 1) + ', ' + T.farm + ' ' + num(s.porkFarm[i], 1) + '%'; }).join('; ')) + '">';
    s.pork.forEach(function (v, i) {
      var f = v * s.porkFarm[i] / 100, x = i * step + (step - bw) / 2, yf = base - len(f), yt = base - len(v), mid = x + bw / 2;
      var html = '<b>' + D.years[i] + '</b>' + esc(T.farm) + ': ' + num(f, 1) + ' (' + num(s.porkFarm[i], 1) + '%)<br>' + esc(T.fam) + ': ' + num(v - f, 1);
      o += '<rect x="' + x + '" y="' + yf + '" width="' + bw + '" height="' + len(f) + '" fill="var(--land)"/><path d="M' + x + ' ' + (yf - 2) + 'V' + (yt + 4) + 'q0-4 4-4h' + (bw - 8) + 'q4 0 4 4V' + (yf - 2) + 'z" fill="var(--pig)"/>' +
        '<text class="v" text-anchor="middle" x="' + mid + '" y="' + (yt - 7) + '">' + num(v, 1) + '</text><text text-anchor="middle" x="' + mid + '" y="' + (H - 6) + '">' + D.years[i] + '</text>' +
        (len(f) > 20 ? '<text text-anchor="middle" style="fill:#fff" x="' + mid + '" y="' + (base - 8) + '">' + num(s.porkFarm[i], 0) + '%</text>' : '') +
        '<rect class="hit" x="' + i * step + '" y="0" width="' + step + '" height="' + H + '" data-tip="' + esc(html) + '"/>';
    });
    $('#pork').innerHTML = o + '</svg>' + lg; bindTips($('#pork'));
  }
  function self() {
    function P(v) { return (v / (small.matches ? 190 : 150) * 100).toFixed(2) + '%'; }
    $('#self').innerHTML = '<div class="cap"><span style="left:' + P(100) + '">' + esc(T.full) + '</span></div>' + D.self.slice().sort(function (a, b) { return b.s[7] - a.s[7]; }).map(function (m) {
      var a = m.s[0], b = m.s[7], c = b >= a ? 'var(--up)' : 'var(--down)', html = '<b>' + esc(T.p[m.id]) + '</b>' + D.years.map(function (y, i) { return y + ': ' + m.s[i] + '%'; }).join('<br>');
      return '<div class="r" data-tip="' + esc(html) + '">' + icon(m.id) + '<span>' + esc(T.p[m.id]) + '</span><span class="tr num"><span class="full" style="left:' + P(100) + '"></span><span class="bar" style="background:' + c + ';left:' + P(Math.min(a, b)) + ';width:' + P(Math.abs(a - b)) + '"></span><span class="d a" style="left:' + P(a) + '"></span><span class="d" style="background:' + c + ';left:' + P(b) + '"></span><span class="t" style="' + (b >= a ? 'left:calc(' + P(b) + ' + 12px)' : 'right:calc(100% - ' + P(b) + ' + 12px)') + '">' + b + '%</span></span></div>';
    }).join('');
    bindTips($('#self'));
  }
  function four() {
    var s = D.story;
    $('#four').innerHTML = [['days', s.days.map(function (v) { return known(v) ? v / 1000 : v; }), 0], ['gdp', s.gdp, 1], ['own', s.own, 0], ['old', s.old, 0]].map(function (f) {
      var v = f[1].filter(known);
      return '<div><div class="fr num">' + num(v[0], f[2]) + ' → ' + num(v[v.length - 1], f[2]) + '</div><p>' + esc(T[f[0]]) + '</p>' + line([{ s: f[1], c: 'var(--land)' }], { w: small.matches ? 180 : 280, h: 120, right: 8, zero: true }) + '</div>';
    }).join('');
    bindTips($('#four'));
  }

  // ── tooltip ──
  function tip(e, html) {
    var t = $('#tip'); if (!e) { t.classList.remove('on'); return; }
    t.innerHTML = html; t.classList.add('on');
    var w = t.offsetWidth, h = t.offsetHeight, y = e.clientY - h - 14;
    t.style.left = Math.max(8, Math.min(innerWidth - w - 8, e.clientX + 14)) + 'px'; t.style.top = (y < 8 ? e.clientY + 18 : y) + 'px';
  }
  addEventListener('scroll', function () { tip(); }, { passive: true });

  // ── state ──
  function setYear(y) { year = y; $('#year').value = y; $('#yr').textContent = y; grow(); lift(); side(); }
  function pick(r) { sel = sel === r ? null : r; side(); url(); if (sel) track('harvest_region', { region: sel, product: pid }); }
  function url() {
    var u = new URLSearchParams(location.search); u.set('p', pid); u.set('y', year);
    if (sel) u.set('r', sel); else u.delete('r');
    history.replaceState(null, '', '?' + u);
  }
  function stop() { clearInterval(timer); timer = null; playBtn(); }
  function play() {
    if (year === 2025) setYear(2018);
    timer = setInterval(function () { setYear(year + 1); if (year >= 2025) stop(); }, 1000);
    playBtn();
  }
  function playBtn() {
    var b = $('#play'); b.setAttribute('aria-label', timer ? T.pause : T.play);
    b.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + (timer ? 'M4 2h4v16H4zM12 2h4v16h-4z' : 'M5 1.5 18 10 5 18.5z') + '"/></svg>';
  }
  function picks() {
    function b(p) { return '<button class="pick" data-p="' + p.id + '" aria-pressed="' + (p.id === pid) + '">' + icon(p.id) + esc(T.p[p.id]) + '</button>'; }
    $('#picks').innerHTML = '<fieldset><legend>' + esc(T.crops) + '</legend>' + D.products.slice(0, 8).map(b).join('') + '</fieldset><fieldset><legend>' + esc(T.herds) + '</legend>' + D.products.slice(8).map(b).join('') + '</fieldset>';
    $('#picks').querySelectorAll('button').forEach(function (x) {
      x.onclick = function () {
        pid = x.dataset.p; $('#picks').querySelectorAll('button').forEach(function (y) { y.setAttribute('aria-pressed', y === x); });
        plant(); side(); key(); table(); url(); track('harvest_product', { product: pid });
      };
    });
  }
  var SRC = { 2021: '46405/soflis_meurneoba_2021.pdf', 2022: '54293/soflis_meurneoba_2022.pdf', 2023: '63197/AGRICULTURE-OF-GEORGIA-2023.pdf', 2024: '71258/2024-wlis-soflis-meurneoba.pdf', 2025: '80108/2025-wlis-soflis-meurneoba.pdf' };
  function render() {
    T = I[lang]; document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach(function (e) { e.textContent = T[e.dataset.t]; });
    $('#langs').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.l === lang); });
    $('#year').setAttribute('aria-label', T.year);
    $('#notes').innerHTML = T.n.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');
    $('#srcs').innerHTML = esc(T.srcs) + ' ' + Object.keys(SRC).map(function (y) { return '<a href="https://www.geostat.ge/media/' + SRC[y] + '" rel="noopener">' + y + '</a>'; }).join(', ');
    playBtn();
    if (D) { picks(); drawMap(); plant(); side(); key(); table(); movers(); cows(); pork(); self(); four(); }
  }
  $('#langs').onclick = function (e) {
    var l = e.target.dataset.l; if (!l) return;
    lang = l; try { localStorage.setItem('harvest-lang', l); } catch (x) { }
    var u = new URLSearchParams(location.search); u.set('lang', l); history.replaceState(null, '', '?' + u);
    render(); document.title = T.title;
  };
  $('#year').oninput = function () { if (timer) stop(); setYear(+this.value); };
  $('#year').onchange = url;
  $('#play').onclick = function () { if (!D) return; if (timer) stop(); else { play(); track('harvest_play', { product: pid }); } };
  $('#clear').onclick = function () { sel = null; side(); url(); };
  $('#seg').onclick = function (e) { if (e.target.dataset.m) { mode = e.target.dataset.m; movers(); } };
  small.addEventListener('change', function () { if (D) { plant(); key(); movers(); cows(); pork(); self(); four(); } });

  $('#defs').innerHTML = Object.keys(G).map(function (k) { return '<symbol id="g-' + k + '" viewBox="0 0 24 24">' + G[k] + '</symbol>'; }).join('');
  render();
  fetch('data.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    D = d; prepare();
    if (D.products.some(function (p) { return p.id === q.get('p'); })) pid = q.get('p');
    if (REG.indexOf(q.get('r')) >= 0) sel = q.get('r');
    var y = +q.get('y'), asked = y >= 2018 && y <= 2025 && y % 1 === 0, touched = false;
    year = asked ? y : calm ? 2025 : 2018; $('#year').value = year; $('#yr').textContent = year;
    render();
    // the one thing that moves by itself: the grapes of 2018–2025, once, unless the visitor is already busy
    if (asked || calm) return;
    ['pointerdown', 'keydown'].forEach(function (ev) { addEventListener(ev, function () { touched = true; }, { once: true }); });
    setTimeout(function () { if (!touched && !timer && year === 2018) play(); }, 1200);
  }).catch(function (e) { console.error(e); $('#key').textContent = T.err; });
})();
