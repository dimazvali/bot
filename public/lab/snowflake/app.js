// /lab/snowflake/: grow a snowflake in the real clouds over any place (Open-Meteo profile) or in your own weather
// (tilt = temperature, breath into the microphone = vapour, shake = wind, or the Nakaya diagram as a pad).
// Physics in sim.js, the crystal and its picture in gpu.js, texts in i18n.js.
(function () {
  'use strict';
  var F = window.SNOWFLAKE, I = window.SNOWFLAKE_I18N;
  var $ = function (s) { return document.querySelector(s); };
  var q = new URLSearchParams(location.search), stored = null;
  try { stored = localStorage.getItem('lab-lang'); } catch (e) { }
  var lang = [q.get('lang'), stored, document.documentElement.lang, 'ru'].filter(function (l) { return I[l]; })[0];
  var T = I[lang];
  var dpr = Math.min(2, window.devicePixelRatio || 1);
  var UM = 8;          // µm per lattice site
  var BASE = 170;      // model steps per second where plates grow fastest
  var FAST = Math.min(30, Math.max(1, +q.get('fast') || 1));   // ?fast=: time runs faster, for tests
  var coarse = matchMedia('(pointer:coarse)').matches;

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(s, o) { return s.replace(/\{(\w+)\}/g, function (m, k) { return o[k] != null ? o[k] : m; }); }
  var NF = {};
  function num(v, d) {
    var k = lang + d;
    if (!NF[k]) NF[k] = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d });
    return NF[k].format(v);
  }
  // the page's URL without a reload: null deletes a key
  function setParams(o) {
    var u = new URL(location.href);
    Object.keys(o).forEach(function (k) { if (o[k] == null) u.searchParams.delete(k); else u.searchParams.set(k, o[k]); });
    history.replaceState(null, '', u);
  }
  function setText(el, s) { if (el.textContent !== s) el.textContent = s; }
  function setHtml(el, s) { if (el._h !== s) { el.innerHTML = s; el._h = s; } }
  function deg(v) { return (v < -0.05 ? '−' : v > 0.05 ? '+' : '') + num(Math.abs(v), 1) + ' °C'; }
  function pct(s) { return (s < -0.005 ? '−' : '') + num(Math.abs(s * 100), 0) + ' %'; }
  function track(ev, o) { if (window.gtag) window.gtag('event', ev, o || {}); }
  function toast(s) { var t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(function () { t.classList.remove('on'); }, 2200); }

  // ── the engine ──
  var cv = $('#gl'), eng = null;
  try { eng = new window.SnowEngine(cv, { cpu: q.has('cpu') }); } catch (e) { console.error(e); }

  // ── state of the current fall ──
  var S = {
    mode: 'sky', running: false, done: false, demo: true, t: 0, dur: 60, acc: 0,
    cond: { T: -15, S: 0.1, turb: 0, z: 0 }, track: [], hist: [], weights: {}, first: {}, axisL: 0,
    meltE: 0, dryE: 0, meltF: 0, dryF: 0, outcome: null, outZ: 0, endAt: 0, scale: 6 * dpr, seed: 1,
    replay: null,   // a shared fall of your own weather: { track, seed }
  };
  var sky = { lat: null, lon: null, name: '', time: null, json: null, prof: null, z0: 0, zg: 0, why: null, next: null, nextH: 0 };
  var own = { padT: -15, padS: 0.1, drag: false, tilt: null, breath: null, shake: null, tiltV: 0, breathV: 0, shakeV: 0, floor: null, an: null, stream: null };

  // ── language ──
  function applyLang() {
    T = I[lang];
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach(function (el) { el.textContent = T[el.dataset.t]; });
    document.querySelectorAll('.langs button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.lang === lang); });
    $('#q').placeholder = T.search; $('#zin').setAttribute('aria-label', T.zoomIn); $('#zout').setAttribute('aria-label', T.zoomOut);
    $('#globe').setAttribute('aria-label', T.globe);
    $('#about').innerHTML = T.about.map(function (p) { return '<p>' + p + '</p>'; }).join('') + '<small>' + esc(T.src) + '</small>';
    $('#ownHelp').textContent = coarse ? T.ownIntro : T.ownDesk;
    $('#chips').hidden = !coarse;
    $('#replayNote').textContent = T.replay;
    if (sky.lat != null) showPlace();
    chips(); invalidate(); caption(); if (S.done || S.outcome === 'none') showResult();
  }
  document.querySelectorAll('.langs button').forEach(function (b) {
    b.onclick = function () {
      lang = b.dataset.lang;
      try { localStorage.setItem('lab-lang', lang); } catch (e) { }
      setParams({ lang: lang === 'ru' ? null : lang });
      applyLang();
    };
  });

  // ── layout ──
  var stage = null;   // the stage's box, measured on resize
  function resize() {
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
    sizeCanvas($('#globe')); sizeCanvas($('#prof')); sizeCanvas($('#nak'));
    stage = null; invalidate();
  }
  // the charts and the crystal are drawn again: after a resize, a new language, a new place
  function invalidate() { nakBg = null; profBg = null; nakKey = null; dirty = true; drawAll(); }
  function sizeCanvas(c) {
    var r = c.getBoundingClientRect();
    if (!r.width) return;
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
  }
  addEventListener('resize', resize);
  function stageBox() { return stage || (stage = $('#stage').getBoundingClientRect()); }

  // ── modes ──
  var NOPLACE = { lat: null, lon: null, place: null, t: null };
  // the Nakaya diagram lives in whichever section is open
  function placeNak() { (S.mode === 'sky' ? $('#nakSky') : $('#nakHolder')).appendChild($('#nak')); }
  // your own weather, waiting for the start button
  function ownReady() { S.replay = null; $('#replayNote').hidden = true; $('#start').parentNode.hidden = false; demo(); }
  function setMode(m, keep) {
    S.mode = m;
    document.querySelectorAll('.modes button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.mode === m); });
    $('#skyPick').hidden = m !== 'sky' || sky.lat != null;
    $('#skyRun').hidden = m !== 'sky' || sky.lat == null;
    $('#ownRun').hidden = m !== 'own';
    $('#result').hidden = true;
    placeNak();
    if (!keep) {
      stopFall();
      if (m === 'own') ownReady();
      else if (sky.lat != null) loadSky(); else demo();
    }
    setParams(m === 'own' ? Object.assign({ own: null, mode: 'own' }, NOPLACE) : { own: null, mode: null });
    requestAnimationFrame(resize);
  }
  document.querySelectorAll('.modes button').forEach(function (b) { b.onclick = function () { if (b.dataset.mode !== S.mode) setMode(b.dataset.mode); }; });

  // ── a fall ──
  function resetFall(seed) {
    S.t = 0; S.acc = 0; S.track = []; S.hist = []; S.weights = {}; S.first = {}; S.axisL = 0;
    S.meltE = 0; S.dryE = 0; S.meltF = 0; S.dryF = 0; S.outcome = null; S.outZ = 0; S.endAt = 0; S.done = false;
    S.seed = seed || (Math.random() * 0xffffffff) >>> 0 || 1;
    var p = F.params(S.cond.T, Math.max(S.cond.S, 0.02), 0);
    if (eng) eng.reset(p.rho, S.seed);
    S.lastHist = -1; S.lastTrack = -1; dirty = true;
  }
  function stopFall() { S.running = false; S.demo = false; micOff(); $('#fall').hidden = true; }
  // while nothing is chosen, a crystal grows by itself
  function demo() {
    S.demo = true; S.running = false; S.done = false;
    S.cond = { T: -14.5, S: 0.16, turb: 0, z: 0 };
    resetFall();
    $('#sidebox').hidden = true; $('#scale').hidden = false; caption();
  }
  function startFall(dur, seed) {
    S.demo = false; S.running = true; S.dur = dur;
    resetFall(seed);
    $('#result').hidden = true; $('#sidebox').hidden = false; $('#scale').hidden = false; $('#fall').hidden = false;
    track('snowflake_start', { mode: S.mode });
  }

  // conditions for this moment of the fall
  function conditions(dt) {
    var c = S.cond;
    if (S.demo) {
      var u = performance.now() / 1000;
      c.T = -14.5 + 2.5 * Math.sin(u * 0.21); c.S = 0.13 + 0.06 * Math.sin(u * 0.37 + 1); c.turb = 0;
      return;
    }
    var f = clamp(S.t / S.dur, 0, 1);
    if (S.mode === 'sky') {
      c.z = sky.z0 + (sky.zg - sky.z0) * f;
      var a = F.at(sky.prof, c.z);
      c.T = a.T; c.S = a.S; c.turb = 0.08 * clamp(a.cc / 100, 0, 1);
      return;
    }
    c.z = 4000 * (1 - f);
    if (S.replay) {
      var R = S.replay.track, k = S.t / 0.5, i = Math.floor(k), A = R[Math.min(i, R.length - 1)], B = R[Math.min(i + 1, R.length - 1)], w = k - i;
      c.T = A[0] + (B[0] - A[0]) * w; c.S = A[1] + (B[1] - A[1]) * w; c.turb = A[2] + (B[2] - A[2]) * w;
      return;
    }
    // own weather: the pad while dragged, otherwise the sensors on top of the pad
    var tT = own.padT, tS = own.padS;
    if (!own.drag) {
      if (own.tilt === 'on') tT = clamp(-15 - own.tiltV / 38 * 17, -32, 3);
      if (own.breath === 'on') tS = own.padS + own.breathV * 0.26;
    }
    var k1 = Math.min(1, dt * 3), k2 = Math.min(1, dt * (tS > c.S ? 2.5 : 0.5));
    c.T += (tT - c.T) * k1; c.S += (tS - c.S) * k2;
    if (own.drag || own.tilt !== 'on') c.T = tT;
    if (own.drag || own.breath !== 'on') c.S = tS;
    c.turb = own.shake === 'on' ? own.shakeV : 0;
  }

  var PLATES = ['plate', 'sectored', 'stellar', 'dendrite', 'fern'], COLS = ['column', 'needle', 'hollow', 'bullet'];
  function advance(dt) {
    conditions(dt);
    var c = S.cond, p = F.params(c.T, c.S, c.turb), growing = !p.erode && c.S > 0.002;
    var r = eng.extent, cap = (eng.N >> 1) - 26;
    var rate = p.erode ? BASE : growing ? BASE * Math.max(0.06, F.plateRate(c.T)) * (S.demo ? 1.6 : 1) : 0;
    if (!p.erode && eng.radius >= cap) rate = 0;
    S.acc += rate * dt;
    var n = Math.floor(S.acc); S.acc -= n;
    n = Math.min(n, (eng.gpu ? 16 : 60) * FAST);
    if (n > 0) eng.step(p, n);
    if (S.demo) {
      if (eng.radius >= cap) { if (!S.endAt) S.endAt = performance.now() + 2500; else if (performance.now() > S.endAt) demo(); }
      return;
    }
    if (!S.running) return;
    S.t += dt;
    // how far it fell during dt, in metres: the real fall, or 4 km in the minute of your own weather
    var dz = (S.mode === 'sky' ? (sky.z0 - sky.zg) : 4000) / S.dur * dt;
    if (c.T > 0) S.meltE += c.T * dz;
    else if (c.S < 0) S.dryE += -c.S * dz;
    S.meltF = clamp(S.meltE / (300 + 1.5 * r), 0, 1);
    S.dryF = clamp(S.dryE / (80 + 12 * r), 0, 1);   // a crystal of r sites survives about (80 + 12 r) / −S metres of dry air
    if (growing) {
      S.axisL += 42 * F.axisRate(c.T) * Math.min(1, c.S / 0.08) * dt;
      var h = F.habit(c.T, c.S), w = dt * Math.max(F.plateRate(c.T), F.axisRate(c.T));
      S.weights[h] = (S.weights[h] || 0) + w;
      var g = PLATES.indexOf(h) >= 0 ? 'plate' : COLS.indexOf(h) >= 0 ? 'col' : null;
      if (g && S.first[g] == null) S.first[g] = S.t;
    }
    if (S.t - S.lastHist >= 0.25) { S.lastHist = S.t; S.hist.push([S.axisL, r * UM, growing && F.axisRate(c.T) > F.plateRate(c.T)]); }
    if (S.t - S.lastTrack >= 0.5) { S.lastTrack = S.t; S.track.push([c.T, c.S, c.turb]); }
    // how it ends
    if (!S.outcome) {
      if (S.meltF >= 1) { S.outcome = 'rain'; S.outZ = c.z; S.endAt = S.t + 2.2; }
      else if (S.dryF >= 1 || (eng && !eng.alive)) { S.outcome = 'virga'; S.outZ = c.z; S.endAt = S.t + 1.6; }
      else if (S.t >= S.dur) { S.outcome = S.meltF > 0.3 ? 'sleet' : 'snow'; S.endAt = S.t; }
    }
    if (S.outcome && S.t >= S.endAt) finish();
  }
  function finish() {
    S.running = false; S.done = true; micOff();
    $('#fall').hidden = true;
    showResult();
    track('snowflake_end', { mode: S.mode, outcome: S.outcome, habit: finalHabit() });
  }
  function finalHabit() {
    var w = S.weights, sum = 0, best = 'seed', bw = 0, pw = 0, cw = 0;
    Object.keys(w).forEach(function (k) {
      sum += w[k];
      if (PLATES.indexOf(k) >= 0) pw += w[k]; if (COLS.indexOf(k) >= 0) cw += w[k];
      if (w[k] > bw) { bw = w[k]; best = k; }
    });
    if (sum && cw > 0.2 * sum && pw > 0.2 * sum && S.first.col < S.first.plate) return 'capped';
    return best;
  }
  function sizeMm() { var r = eng ? eng.extent : 0, mm = 2 * r * UM / 1000; return num(mm, mm < 1 ? 2 : 1); }

  // ── what the caption says ──
  function liveHabit() {
    var c = S.cond;
    if (S.done) return S.outcome === 'rain' ? '' : T.h[finalHabit()];
    if (c.T > 0) return T.h.melt;
    if (c.S < 0) return T.h.dry;
    var h = F.habit(c.T, c.S);
    return T.h[h] || T.h.none;
  }
  function caption() {
    if (!eng) { setText($('#habit'), 'WebGL2'); setHtml($('#cond'), esc(T.noGl)); return; }
    var c = S.cond;
    if (S.outcome === 'none') { setText($('#habit'), T.h.none); setHtml($('#cond'), ''); return; }
    if (S.demo) { setText($('#habit'), ''); setHtml($('#cond'), ''); return; }
    setText($('#habit'), liveHabit());
    var parts = [T.temp + ' <b>' + deg(c.T) + '</b>', T.sat + ' <b>' + pct(c.S) + '</b>'];
    parts.push(T.alt + ' <b>' + num(Math.max(0, c.z) / 1000, 1) + ' ' + T.km + '</b>');
    if (c.turb > 0.05 && S.mode === 'own') parts.push(T.wind + ' <b>' + num(c.turb * 10, 0) + '</b>');
    parts.push(T.size + ' <b>' + sizeMm() + ' ' + T.mm + '</b>');
    setHtml($('#cond'), parts.join(' · '));
  }
  // the end of a fall, or no crystal at all ('none': sky.why says why, sky.next is the next hour with one)
  function showResult() {
    var o = S.outcome, none = o === 'none', txt, nb = $('#nextBtn');
    var hz = { habit: T.h[finalHabit()], size: sizeMm(), z: num(Math.max(0, S.outZ) / 1000, 1) };
    if (none) {
      txt = fmt(T.out.none, { why: T.out[sky.why] });
      if (sky.next) txt += ' ' + fmt(T.out.next, { h: sky.nextH });
    } else if (o === 'snow') txt = fmt(S.mode === 'own' ? T.out.ownEnd : T.out.snow, hz);
    else txt = fmt(T.out[o], hz);
    $('#outText').textContent = txt;
    nb.hidden = !(none && sky.next);
    if (!nb.hidden) nb.textContent = fmt(T.out.nextBtn, { h: sky.nextH });
    $('#save').hidden = none; $('#share').hidden = none;
    $('#result').hidden = false;
    caption();
  }

  // ── the frame ──
  var last = 0, dirty = true;   // dirty: the crystal is drawn again even when nothing grows
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000 || 0) * FAST; last = now;
    var live = S.running || S.demo;
    if (eng && live) advance(dt);
    if (eng) draw(dt, live);
    if (live) { caption(); drawCharts(); }
    requestAnimationFrame(frame);
  }
  function draw(dt, live) {
    var b = stageBox(), r = eng.extent;
    var target = 0.4 * Math.min(b.width, b.height) * dpr / Math.max(r + 5, 16);
    target = Math.min(target, 18 * dpr);
    // a still crystal with the scale settled: the last picture stays
    if (!live && !dirty && Math.abs(target - S.scale) < 0.01 * S.scale) return;
    dirty = false;
    S.scale += (target - S.scale) * Math.min(1, dt * 2.5);
    var ox = (b.left + b.width / 2 - innerWidth / 2) * dpr, oy = (b.top + b.height / 2 + (b.height > 420 ? 24 : 12) - innerHeight / 2) * dpr;
    var m = S.meltF, dry = S.dryF;
    eng.render(S.scale, {
      ox: ox, oy: oy, melt: smooth(0, 0.8, m), drop: m > 0.3 ? Math.max(r, 8) * 0.34 * smooth(0.3, 0.95, m) : 0,
      fade: Math.max(smooth(0.65, 1, m), smooth(0.4, 1, dry)), glow: 1 - dry,
    });
    S.ox = ox; S.oy = oy;
    // the scale bar
    var pxum = S.scale / dpr / UM, L = [5000, 2000, 1000, 500, 200, 100, 50, 20].filter(function (l) { return l * pxum <= b.width * 0.28; })[0] || 20;
    var bar = $('#scale'), bw = Math.round(L * pxum) + 'px';
    if (bar.firstChild.style.width !== bw) bar.firstChild.style.width = bw;
    setText(bar.lastChild, num(L / 1000, L >= 1000 ? 0 : L >= 100 ? 1 : 2) + ' ' + T.mm);
    if (S.running) $('#fall').firstChild.style.top = (clamp(S.t / S.dur, 0, 1) * 100) + '%';
    if (!$('#sidebox').hidden) drawSide();
  }

  // ── the side view: the column it grew along the axis, with its plates ──
  function drawSide() {
    var c = $('#side'), x = c.getContext('2d'), W = c.width, H = c.height;
    x.clearRect(0, 0, W, H);
    var h = S.hist, base = 3;
    var rNow = h.length ? h[h.length - 1][1] : 4, Lh = S.axisL / 2 + base;
    var k = (W * 0.84) / Math.max(2 * Lh, 2 * rNow, 50);
    x.save(); x.translate(W / 2, H / 2);
    var grad = x.createLinearGradient(-rNow * k, 0, rNow * k, 0);
    grad.addColorStop(0, 'rgba(160,200,240,.55)'); grad.addColorStop(0.5, 'rgba(235,246,255,.95)'); grad.addColorStop(1, 'rgba(120,160,210,.55)');
    x.fillStyle = grad;
    // the body: a stretch grown in the column band stays as narrow as the crystal was then; one grown while
    // plates spread is a thick plate, as wide as the crystal is now
    var prev = 0;
    h.forEach(function (e) {
      var z1 = e[0] / 2;
      if (z1 > prev) {
        var hw = Math.max(e[2] ? e[1] : rNow, 4) * k;
        x.fillRect(-hw, (base + prev) * k, 2 * hw, (z1 - prev) * k + 0.5);
        x.fillRect(-hw, -(base + z1) * k, 2 * hw, (z1 - prev) * k + 0.5);
        prev = z1;
      }
    });
    // the plates at the ends and the centre slab: as wide as it is now
    var w = Math.max(rNow, 4) * k, th = Math.max(base * k, 1.2);
    x.fillRect(-w, -Lh * k, 2 * w, th); x.fillRect(-w, Lh * k - th, 2 * w, th);
    x.fillRect(-w, -base * k, 2 * w, 2 * base * k);
    x.restore();
  }

  // ── the Nakaya diagram ──
  var NAK = { T0: 3, T1: -32, S0: -0.06, S1: 0.36 };
  var HCOL = { plate: '#1b3a66', sectored: '#22497a', stellar: '#295a8d', dendrite: '#306da2', fern: '#3881b8', column: '#43356a', needle: '#563a78',
    hollow: '#4b3d72', bullet: '#373d66', mixed: '#2e4874', melt: '#4d2a2e', none: '#111b33', dry: '#29281f' };
  var nakBg = null, nakKey = null, profBg = null;
  var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  // the plot area inside the canvas
  function nakBox(c) { var l = 34 * dpr, t = 8 * dpr; return { l: l, t: t, w: c.width - l - 8 * dpr, h: c.height - t - 26 * dpr }; }
  // (T, S) → pixel, with the point kept on the diagram
  function nakXY(c, Tv, Sv) {
    var b = nakBox(c);
    Tv = clamp(Tv, NAK.T1, NAK.T0); Sv = clamp(Sv, NAK.S0, NAK.S1);
    return [b.l + (Tv - NAK.T0) / (NAK.T1 - NAK.T0) * b.w, b.t + (1 - (Sv - NAK.S0) / (NAK.S1 - NAK.S0)) * b.h];
  }
  // pixel → (T, S), kept on the diagram
  function nakInv(c, px, py) {
    var b = nakBox(c);
    return [clamp(NAK.T0 + (px - b.l) / b.w * (NAK.T1 - NAK.T0), NAK.T1, NAK.T0), clamp(NAK.S0 + (1 - (py - b.t) / b.h) * (NAK.S1 - NAK.S0), NAK.S0, NAK.S1)];
  }
  function nakBackground(c) {
    var o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
    var x = o.getContext('2d'), step = Math.max(2, Math.round(2 * dpr));
    var a = nakXY(c, NAK.T0, NAK.S1), b = nakXY(c, NAK.T1, NAK.S0);
    var nx = Math.ceil((b[0] - a[0]) / step), ny = Math.ceil((b[1] - a[1]) / step), grid = [], i, j;
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var px = a[0] + i * step, py = a[1] + j * step, v = nakInv(c, px + step / 2, py + step / 2);
      var k = v[1] < 0 && v[0] <= 0 ? 'dry' : F.habit(v[0], v[1]);
      grid.push(k); x.fillStyle = HCOL[k] || HCOL.none; x.fillRect(px, py, step, step);
    }
    // a label in every connected patch of a habit that has room for it
    x.fillStyle = 'rgba(232,243,255,.66)'; x.textAlign = 'center'; x.textBaseline = 'middle';
    var sans = getComputedStyle(document.body).getPropertyValue('--sans'), seen = new Uint8Array(nx * ny);
    for (var s0 = 0; s0 < nx * ny; s0++) {
      if (seen[s0]) continue;
      var key = grid[s0], st = [s0], n = 0, sx = 0, sy = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      seen[s0] = 1;
      while (st.length) {
        var id = st.pop(), ci = id % nx, cj = (id - ci) / nx;
        n++; sx += ci; sy += cj; x0 = Math.min(x0, ci); x1 = Math.max(x1, ci); y0 = Math.min(y0, cj); y1 = Math.max(y1, cj);
        for (var di = 0; di < 4; di++) {
          var ii = ci + DIRS[di][0], jj = cj + DIRS[di][1], nid = jj * nx + ii;
          if (ii >= 0 && jj >= 0 && ii < nx && jj < ny && !seen[nid] && grid[nid] === key) { seen[nid] = 1; st.push(nid); }
        }
      }
      var lab = (T.hs || {})[key] || (key === 'dry' ? T.dryZone : key === 'melt' ? T.meltZone : '');
      if (!lab || n < 30) continue;
      var w = (x1 - x0 + 1) * step, h = (y1 - y0 + 1) * step, cx = a[0] + (sx / n + 0.5) * step, cy = a[1] + (sy / n + 0.5) * step;
      for (var fs = 10; fs >= 8; fs--) {
        x.font = (fs * dpr) + 'px ' + sans;
        var tw = x.measureText(lab).width;
        if (tw < w - 4 * dpr && fs * dpr * 1.4 < h) { x.fillText(lab, cx, cy); break; }
        if (h > w * 1.6 && tw < h - 4 * dpr && fs * dpr * 1.4 < w) { x.save(); x.translate(cx, cy); x.rotate(-Math.PI / 2); x.fillText(lab, 0, 0); x.restore(); break; }
      }
    }
    // water saturation
    x.strokeStyle = 'rgba(232,243,255,.55)'; x.setLineDash([4 * dpr, 3 * dpr]); x.lineWidth = dpr; x.beginPath();
    for (var t = 0; t >= NAK.T1; t -= 0.5) { var p = nakXY(c, t, F.sWater(t)); if (t === 0) x.moveTo(p[0], p[1]); else x.lineTo(p[0], p[1]); }
    x.stroke(); x.setLineDash([]);
    var wp = nakXY(c, -27, F.sWater(-27));
    x.fillStyle = 'rgba(232,243,255,.7)'; x.textAlign = 'right'; x.font = 'italic ' + (10 * dpr) + 'px ' + sans;
    if (wp[1] > a[1] + 10 * dpr) x.fillText(T.water, wp[0], wp[1] - 8 * dpr);
    // axes
    x.font = (10 * dpr) + 'px "IBM Plex Mono", monospace'; x.fillStyle = 'rgba(142,163,196,.9)'; x.textBaseline = 'top'; x.textAlign = 'center';
    [0, -5, -10, -15, -20, -25, -30].forEach(function (t) { var p = nakXY(c, t, NAK.S0); x.fillText(t ? '−' + (-t) : '0', p[0], p[1] + 4 * dpr); x.fillRect(p[0], p[1], dpr, 3 * dpr); });
    x.textAlign = 'right'; x.textBaseline = 'middle';
    [0, 0.1, 0.2, 0.3].forEach(function (s) { var p = nakXY(c, NAK.T0, s); x.fillText(Math.round(s * 100) + '%', p[0] - 4 * dpr, p[1]); });
    x.textAlign = 'left'; x.textBaseline = 'bottom';
    var ax = nakXY(c, NAK.T0, NAK.S0); x.fillText(T.axisT, ax[0], c.height);
    return o;
  }
  function drawNak() {
    var c = $('#nak'); if (!c.width || !c.offsetParent) return;
    var showDot = !(S.demo && S.mode === 'sky');
    var cT = S.running || S.done ? S.cond.T : own.padT, cS = S.running || S.done ? S.cond.S : own.padS;
    var key = [c.width, c.height, S.track.length, showDot, cT.toFixed(2), cS.toFixed(4)].join();
    if (key === nakKey) return;
    nakKey = key;
    if (!nakBg || nakBg.width !== c.width || nakBg.height !== c.height) nakBg = nakBackground(c);
    var x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); x.drawImage(nakBg, 0, 0);
    var tr = S.track;
    if (tr.length > 1) {
      x.lineWidth = 1.6 * dpr; x.lineJoin = 'round';
      for (var i = 1; i < tr.length; i++) {
        var a = nakXY(c, tr[i - 1][0], tr[i - 1][1]), b = nakXY(c, tr[i][0], tr[i][1]);
        x.strokeStyle = 'rgba(143,220,255,' + (0.25 + 0.75 * i / tr.length).toFixed(2) + ')';
        x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke();
      }
    }
    if (!showDot) return;
    var p = nakXY(c, cT, cS);
    x.fillStyle = 'rgba(143,220,255,.25)'; x.beginPath(); x.arc(p[0], p[1], 10 * dpr, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(p[0], p[1], 4.5 * dpr, 0, 7); x.fill();
  }
  // the diagram as a pad in your own weather
  (function () {
    var c = $('#nak');
    function set(e) {
      var r = c.getBoundingClientRect(), v = nakInv(c, (e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr);
      own.padT = v[0]; own.padS = v[1];
      if (!S.running) drawNak();
    }
    c.addEventListener('pointerdown', function (e) {
      if (S.mode !== 'own' || S.replay) return;
      own.drag = true; c.setPointerCapture(e.pointerId); set(e);
    });
    c.addEventListener('pointermove', function (e) { if (own.drag) set(e); });
    ['pointerup', 'pointercancel'].forEach(function (ev) { c.addEventListener(ev, function () { own.drag = false; }); });
    addEventListener('keydown', function (e) {
      if (S.mode !== 'own' || S.replay || /INPUT/.test(document.activeElement.tagName)) return;
      var d = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 0.01], ArrowDown: [0, -0.01] }[e.key];
      if (!d) return;
      e.preventDefault();
      own.padT = clamp(own.padT + d[0], NAK.T1, NAK.T0); own.padS = clamp(own.padS + d[1], NAK.S0, NAK.S1);
      if (!S.running) drawNak();
    });
  })();

  // ── the profile of the air over the place ──
  // the chart's scales: temperature across, height up
  function profScale(c) {
    var W = c.width, H = c.height, P = sky.prof, pts = P.pts, zTop = pts[pts.length - 1].z, zg = P.ground.z;
    var Ts = pts.map(function (p) { return p.T; }), tMin = Math.min.apply(0, Ts) - 4, tMax = Math.max(Math.max.apply(0, Ts), 4) + 4;
    var pl = 30 * dpr, pr = 6 * dpr, pt = 8 * dpr, pb = 22 * dpr;
    return {
      W: W, H: H, zTop: zTop, zg: zg, tMin: tMin, tMax: tMax, pl: pl, pr: pr, pt: pt, pb: pb,
      X: function (t) { return pl + (t - tMin) / (tMax - tMin) * (W - pl - pr); },
      Y: function (z) { return pt + (1 - (z - zg) / (zTop - zg)) * (H - pt - pb); },
    };
  }
  // everything but the falling crystal, drawn once per place and size
  function profBackground(c) {
    var o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
    var x = o.getContext('2d'), A = profScale(c), P = sky.prof, pts = P.pts;
    var W = A.W, H = A.H, zTop = A.zTop, zg = A.zg, pl = A.pl, pr = A.pr, pt = A.pt, pb = A.pb, X = A.X, Y = A.Y;
    var mono = (10 * dpr) + 'px "IBM Plex Mono", monospace';
    // clouds: a soft band across the chart
    for (var i = 0; i < pts.length - 1; i++) {
      var cc = ((pts[i].cc || 0) + (pts[i + 1].cc || 0)) / 2;
      if (cc > 2) { x.fillStyle = 'rgba(200,215,240,' + (cc / 100 * 0.22).toFixed(3) + ')'; x.fillRect(pl, Y(pts[i + 1].z), W - pl - pr, Y(pts[i].z) - Y(pts[i + 1].z) + 0.5); }
    }
    // above freezing: a warm wash
    x.fillStyle = 'rgba(255,159,122,.08)'; x.fillRect(X(0), pt, W - pr - X(0), H - pt - pb);
    x.strokeStyle = 'rgba(255,159,122,.7)'; x.setLineDash([3 * dpr, 3 * dpr]); x.lineWidth = dpr;
    x.beginPath(); x.moveTo(X(0), pt); x.lineTo(X(0), H - pb); x.stroke(); x.setLineDash([]);
    // altitude ticks
    x.font = mono; x.fillStyle = 'rgba(142,163,196,.9)'; x.textAlign = 'right'; x.textBaseline = 'middle';
    var stepKm = zTop - zg > 8000 ? 2 : 1;
    for (var km = Math.ceil(zg / 1000 / stepKm) * stepKm; km * 1000 <= zTop; km += stepKm) { x.fillText(km, pl - 5 * dpr, Y(km * 1000)); x.fillRect(pl - 3 * dpr, Y(km * 1000), 3 * dpr, dpr); }
    x.textAlign = 'center'; x.textBaseline = 'top';
    [-60, -40, -20, 0, 20, 40].forEach(function (t) { if (t > A.tMin && t < A.tMax) x.fillText(t < 0 ? '−' + (-t) : t, X(t), H - pb + 5 * dpr); });
    x.textAlign = 'right'; x.textBaseline = 'top'; x.fillText(T.altKm, W - pr - 2 * dpr, pt);
    x.textAlign = 'right'; x.textBaseline = 'bottom'; x.fillText('°C', W - pr, H - pb - 2 * dpr);
    // temperature, thick where the air is supersaturated over ice
    x.lineJoin = 'round';
    for (var z = zg; z < zTop; z += 50) {
      var a = F.at(P, z), b = F.at(P, Math.min(z + 50, zTop)), sup = a.S > 0 && a.T < 0;
      x.strokeStyle = sup ? '#8fdcff' : a.T > 0 ? 'rgba(255,159,122,.85)' : 'rgba(232,243,255,.55)';
      x.lineWidth = (sup ? 3 : 1.5) * dpr;
      x.beginPath(); x.moveTo(X(a.T), Y(z)); x.lineTo(X(b.T), Y(Math.min(z + 50, zTop))); x.stroke();
    }
    x.textBaseline = 'middle'; x.font = mono;
    if (sky.z0) {
      var bp = [X(F.at(P, sky.z0).T), Y(sky.z0)];
      x.fillStyle = '#8fdcff'; x.beginPath(); x.arc(bp[0], bp[1], 3.5 * dpr, 0, 7); x.fill();
      x.textAlign = bp[0] > W * 0.6 ? 'right' : 'left';
      x.fillText(T.born, bp[0] + (bp[0] > W * 0.6 ? -8 : 8) * dpr, bp[1]);
    }
    o.scale = A;
    return o;
  }
  function drawProfile() {
    var c = $('#prof'); if (!c.width || !c.offsetParent || !sky.prof) return;
    if (!profBg || profBg.width !== c.width || profBg.height !== c.height) profBg = profBackground(c);
    var x = c.getContext('2d'), A = profBg.scale;
    x.clearRect(0, 0, c.width, c.height); x.drawImage(profBg, 0, 0);
    if ((S.running || S.done) && S.mode === 'sky') {
      var cp = [A.X(S.cond.T), A.Y(S.cond.z)];
      x.strokeStyle = 'rgba(232,243,255,.35)'; x.lineWidth = dpr;
      x.beginPath(); x.moveTo(A.pl, cp[1]); x.lineTo(A.W - A.pr, cp[1]); x.stroke();
      x.fillStyle = '#fff'; x.beginPath(); x.arc(cp[0], cp[1], 5 * dpr, 0, 7); x.fill();
    }
  }
  function drawCharts() { drawNak(); drawProfile(); }
  function drawAll() { drawCharts(); drawGlobe(); }

  // ── the globe ──
  var G = { lon0: 44.8, lat0: 30, zoom: 1, land: null, sel: null, raf: 0 };
  fetch('land.json').then(function (r) { return r.json(); }).then(function (d) { G.land = d; drawGlobe(); });
  var RAD = Math.PI / 180;
  function gproj(lon, lat, R, cx, cy) {
    var l = (lon - G.lon0) * RAD, p = lat * RAD, p0 = G.lat0 * RAD;
    var cosc = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l);
    var xx = Math.cos(p) * Math.sin(l), yy = Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l);
    if (cosc < 0) { var n = Math.hypot(xx, yy) || 1; xx /= n; yy /= n; }
    return [cx + xx * R, cy - yy * R, cosc >= 0];
  }
  function ginv(px, py, R, cx, cy) {
    var xx = (px - cx) / R, yy = -(py - cy) / R, rho = Math.hypot(xx, yy);
    if (rho > 1) return null;
    var c = Math.asin(rho), p0 = G.lat0 * RAD;
    if (rho < 1e-9) return [G.lon0, G.lat0];
    var lat = Math.asin(Math.cos(c) * Math.sin(p0) + yy * Math.sin(c) * Math.cos(p0) / rho);
    var lon = G.lon0 * RAD + Math.atan2(xx * Math.sin(c), rho * Math.cos(p0) * Math.cos(c) - yy * Math.sin(p0) * Math.sin(c));
    lon = ((lon / RAD + 540) % 360) - 180;
    return [lon, lat / RAD];
  }
  function gR(c) { return c.width / 2 * 0.94 * G.zoom; }
  function globeLater() { if (!G.raf) G.raf = requestAnimationFrame(function () { G.raf = 0; drawGlobe(); }); }
  function drawGlobe() {
    var c = $('#globe'); if (!c.width || !c.offsetParent) return;
    var x = c.getContext('2d'), W = c.width, cx = W / 2, cy = c.height / 2, R = gR(c);
    x.clearRect(0, 0, W, c.height);
    var g = x.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R);
    g.addColorStop(0, '#173064'); g.addColorStop(1, '#0a1838');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill();
    x.save(); x.beginPath(); x.arc(cx, cy, R, 0, 7); x.clip();
    // graticule: a line along the visible side only
    x.strokeStyle = 'rgba(143,220,255,.09)'; x.lineWidth = dpr;
    function line(pt, a0, a1) {
      x.beginPath();
      for (var v = a0, on = false; v <= a1; v += 3) { var p = pt(v); if (p[2]) { if (on) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); on = true; } else on = false; }
      x.stroke();
    }
    for (var lo = -180; lo < 180; lo += 30) line(function (la) { return gproj(lo, la, R, cx, cy); }, -90, 90);
    for (var la = -60; la <= 60; la += 30) line(function (lo) { return gproj(lo, la, R, cx, cy); }, -180, 180);
    if (G.land) {
      x.fillStyle = '#2a4a7c'; x.strokeStyle = '#5279b4'; x.lineWidth = 0.8 * dpr;
      G.land.forEach(function (r) {
        var any = false, path = new Path2D();
        for (var j = 0; j < r.length; j += 2) {
          var p = gproj(r[j], r[j + 1], R, cx, cy);
          if (p[2]) any = true;
          if (j) path.lineTo(p[0], p[1]); else path.moveTo(p[0], p[1]);
        }
        if (!any) return;
        path.closePath(); x.fill(path); x.stroke(path);
      });
    }
    x.restore();
    x.strokeStyle = 'rgba(143,220,255,.35)'; x.lineWidth = dpr; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke();
    if (G.sel) {
      var s = gproj(G.sel[0], G.sel[1], R, cx, cy);
      if (s[2]) {
        x.fillStyle = 'rgba(143,220,255,.3)'; x.beginPath(); x.arc(s[0], s[1], 11 * dpr, 0, 7); x.fill();
        x.fillStyle = '#fff'; x.beginPath(); x.arc(s[0], s[1], 4.5 * dpr, 0, 7); x.fill();
      }
    }
  }
  (function () {
    var c = $('#globe'), ptrs = {}, start = null, moved = 0, pinch = null;
    c.addEventListener('pointerdown', function (e) {
      c.setPointerCapture(e.pointerId); ptrs[e.pointerId] = [e.clientX, e.clientY];
      var ids = Object.keys(ptrs);
      if (ids.length === 1) { start = [e.clientX, e.clientY]; moved = 0; }
      if (ids.length === 2) { var a = ptrs[ids[0]], b = ptrs[ids[1]]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: G.zoom }; moved = 99; }
    });
    c.addEventListener('pointermove', function (e) {
      if (!ptrs[e.pointerId]) return;
      var p = ptrs[e.pointerId], dx = e.clientX - p[0], dy = e.clientY - p[1];
      ptrs[e.pointerId] = [e.clientX, e.clientY];
      var ids = Object.keys(ptrs);
      if (ids.length === 2 && pinch) {
        var a = ptrs[ids[0]], b = ptrs[ids[1]];
        G.zoom = clamp(pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, 1, 12); globeLater(); return;
      }
      moved += Math.abs(dx) + Math.abs(dy);
      var R = gR(c) / dpr;
      G.lon0 -= dx / R / RAD; G.lat0 = clamp(G.lat0 + dy / R / RAD, -85, 85);
      globeLater();
    });
    function up(e) {
      if (!ptrs[e.pointerId]) return;
      delete ptrs[e.pointerId];
      if (Object.keys(ptrs).length < 2) pinch = null;
      if (e.type === 'pointerup' && moved < 6 && start) {
        var r = c.getBoundingClientRect(), v = ginv((e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr, gR(c), c.width / 2, c.height / 2);
        if (v) choose(v[1], v[0], '');
      }
      if (!Object.keys(ptrs).length) start = null;
    }
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', function (e) { e.preventDefault(); G.zoom = clamp(G.zoom * Math.exp(-e.deltaY * 0.0015), 1, 12); globeLater(); }, { passive: false });
    $('#zin').onclick = function () { G.zoom = clamp(G.zoom * 1.5, 1, 12); drawGlobe(); };
    $('#zout').onclick = function () { G.zoom = clamp(G.zoom / 1.5, 1, 12); drawGlobe(); };
  })();

  // ── choosing a place ──
  var searchT = null, searchN = 0;
  $('#q').addEventListener('input', function () {
    clearTimeout(searchT);
    var v = this.value.trim();
    if (v.length < 2) { $('#results').innerHTML = ''; return; }
    searchT = setTimeout(function () {
      var n = ++searchN;
      fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&format=json&language=' + lang + '&name=' + encodeURIComponent(v))
        .then(function (r) { return r.json(); }).then(function (d) {
          if (n !== searchN) return;
          $('#results').innerHTML = (d.results || []).map(function (p, i) {
            return '<li><button type="button" data-i="' + i + '">' + esc(p.name) + ' <small>' + esc([p.admin1, p.country].filter(Boolean).join(', ')) + '</small></button></li>';
          }).join('');
          $('#results').querySelectorAll('button').forEach(function (b) {
            b.onclick = function () {
              var p = d.results[+b.dataset.i];
              $('#results').innerHTML = ''; $('#q').value = '';
              choose(p.latitude, p.longitude, [p.name, p.country].filter(Boolean).join(', '));
            };
          });
        }).catch(function () { });
    }, 280);
  });
  $('#q').addEventListener('keydown', function (e) { if (e.key === 'Enter') { var b = $('#results button'); if (b) b.click(); } if (e.key === 'Escape') $('#results').innerHTML = ''; });
  $('#here').onclick = function () {
    if (!navigator.geolocation) { toast(T.hereFail); return; }
    navigator.geolocation.getCurrentPosition(function (p) { choose(p.coords.latitude, p.coords.longitude, ''); },
      function () { toast(T.hereFail); }, { timeout: 12000, maximumAge: 600000 });
  };
  $('#another').onclick = function () {
    stopFall(); sky.lat = null; sky.time = null;
    setParams(NOPLACE);
    setMode('sky', true); demo();
  };
  $('#nextBtn').onclick = function () { sky.time = sky.next; runSky(sky.next); };
  function coords(lat, lon) {
    var L = { ru: [['с. ш.', 'ю. ш.'], ['в. д.', 'з. д.']], en: [['N', 'S'], ['E', 'W']], ka: [['ჩ. გ.', 'ს. გ.'], ['ა. გ.', 'დ. გ.']] }[lang];
    return num(Math.abs(lat), 2) + '° ' + L[0][lat < 0 ? 1 : 0] + ', ' + num(Math.abs(lon), 2) + '° ' + L[1][lon < 0 ? 1 : 0];
  }
  function choose(lat, lon, name, time) {
    sky.lat = lat; sky.lon = lon; sky.name = name || ''; sky.time = time || null;
    G.sel = [lon, lat]; G.lon0 = lon; G.lat0 = clamp(lat, -60, 60);
    setParams({ lat: lat.toFixed(3), lon: lon.toFixed(3), place: name || null, t: time || null, mode: null, own: null });
    if (S.mode !== 'sky') setMode('sky', true);
    $('#skyPick').hidden = true; $('#skyRun').hidden = false; $('#result').hidden = true;
    placeNak();
    requestAnimationFrame(function () { resize(); loadSky(); });
  }
  function showPlace() {
    $('#place').textContent = sky.name || coords(sky.lat, sky.lon);
    var P = sky.prof;
    if (!P) { $('#when').textContent = ''; return; }
    var d = new Date((P.time + P.utcOffset) * 1000), loc = { ru: 'ru-RU', en: 'en-GB', ka: 'ka-GE' }[lang];
    var day = d.toLocaleDateString(loc, { timeZone: 'UTC', day: 'numeric', month: 'long' }), hr = d.toLocaleTimeString(loc, { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' });
    $('#when').textContent = fmt(T.hourAt, { d: day, h: hr });
  }
  var loadN = 0;
  function loadSky() {
    var n = ++loadN;
    stopFall(); demo();
    showPlace(); $('#skyMsg').hidden = false; $('#skyMsg').className = 'lead'; $('#skyMsg').textContent = T.loading; $('#charts').hidden = true;
    fetch(F.profileQuery(sky.lat, sky.lon, sky.time)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (json) {
      if (n !== loadN) return;
      sky.json = json;
      runSky(sky.time);
    }).catch(function (e) {
      if (n !== loadN) return;
      console.error(e);
      $('#skyMsg').className = 'lead err'; $('#skyMsg').innerHTML = esc(T.err) + ' <button type="button" class="btn" id="retry">' + esc(T.retry) + '</button>';
      $('#retry').onclick = loadSky;
    });
  }
  function runSky(time) {
    var P = sky.prof = F.profile(sky.json, time);
    showPlace();
    $('#charts').hidden = false; $('#skyMsg').hidden = true;
    var b = F.birth(P), z0 = b.z;
    sky.z0 = z0 || 0; sky.zg = P.ground.z;
    requestAnimationFrame(function () { sizeCanvas($('#prof')); sizeCanvas($('#nak')); invalidate(); });
    if (z0 == null) { noCrystal(P, b.why); return; }
    S.cond = { T: F.at(P, z0).T, S: F.at(P, z0).S, turb: 0, z: z0 };
    var seed = (Math.round((sky.lat + 90) * 1000) * 360000 + Math.round((sky.lon + 180) * 1000) + P.time) >>> 0;
    startFall(clamp((z0 - sky.zg) / 1000 * 7.5, 22, 60), seed);
  }
  // no crystal now: say why, and look for the next hour with one in the forecast
  function noCrystal(P, why) {
    S.demo = false; S.running = false; S.done = false;
    if (eng) eng.reset(0.3, 1);
    S.track = []; dirty = true;
    var ts = sky.json.hourly.time;
    sky.why = why; sky.next = null;
    for (var i = 0; i < ts.length && !sky.next; i++) if (ts[i] > P.time && F.birth(F.profile(sky.json, ts[i])).z != null) sky.next = ts[i];
    sky.nextH = sky.next && Math.round((sky.next - P.time) / 3600);
    S.outcome = 'none';
    showResult();
    track('snowflake_end', { mode: 'sky', outcome: 'none' });
  }

  // ── your own weather: sensors ──
  function chips() {
    function one(id, label, st, v) {
      var el = $(id), cls = 'chip' + (st === 'on' ? ' on' : st === 'denied' || st === 'none' ? ' no' : '');
      if (el.className !== cls) el.className = cls;
      setHtml(el, esc(label) + (st === 'on' ? '<i style="--v:' + Math.round(clamp(v, 0, 1) * 100) + '%"></i>' : st === 'denied' ? ' · ' + esc(T.denied) : st === 'none' ? ' · ' + esc(T.noSensor) : ''));
    }
    one('#chTilt', T.tilt, own.tilt, (own.tiltV + 38) / 76);
    one('#chBreath', T.breath, own.breath, own.breathV);
    one('#chShake', T.shake, own.shake, own.shakeV);
  }
  function onOrient(e) {
    if (e.gamma == null) return;
    var a = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    var t = a === 90 ? e.beta : a === -90 || a === 270 ? -e.beta : a === 180 ? -e.gamma : e.gamma;
    own.tiltV = clamp(t, -38, 38); own.tilt = 'on';
  }
  var lastMot = null;
  function onMotion(e) {
    var a = e.acceleration, m;
    if (a && a.x != null) m = Math.hypot(a.x, a.y, a.z);
    else if (e.accelerationIncludingGravity && e.accelerationIncludingGravity.x != null) {
      var g = e.accelerationIncludingGravity, mm = Math.hypot(g.x, g.y, g.z);
      m = lastMot == null ? 0 : Math.abs(mm - lastMot); lastMot = mm;
    } else return;
    own.shake = 'on';
    own.shakeV = Math.max(own.shakeV, clamp((m - 2.5) / 14, 0, 1));
  }
  function sensors() {
    // iOS asks inside the tap, before anything else
    var asks = [];
    [window.DeviceOrientationEvent, window.DeviceMotionEvent].forEach(function (E) {
      if (E && typeof E.requestPermission === 'function') asks.push(E.requestPermission().catch(function () { return 'denied'; }));
    });
    Promise.all(asks).then(function (res) {
      if (res.some(function (r) { return r === 'denied'; })) { own.tilt = own.tilt || 'denied'; own.shake = own.shake || 'denied'; chips(); return; }
      addEventListener('deviceorientation', onOrient);
      addEventListener('devicemotion', onMotion);
      // no events after a while: no sensors here
      setTimeout(function () { if (own.tilt !== 'on') own.tilt = 'none'; if (own.shake !== 'on') own.shake = 'none'; chips(); }, 1500);
    });
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && coarse) {
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(function (st) {
        own.stream = st;
        var Ctx = window.AudioContext || window.webkitAudioContext, ac = new Ctx(), src = ac.createMediaStreamSource(st), an = ac.createAnalyser();
        an.fftSize = 1024; an.smoothingTimeConstant = 0.5; src.connect(an);
        own.ac = ac; own.an = an; own.buf = new Uint8Array(an.frequencyBinCount); own.floor = null; own.breath = 'on';
        chips();
      }).catch(function () { own.breath = 'denied'; chips(); });
    } else own.breath = coarse ? 'none' : null;
  }
  // breath: the energy of the low band (wind noise on the microphone) above the room's floor
  function listen(dt) {
    if (own.an) {
      own.an.getByteFrequencyData(own.buf);
      var bin = own.ac.sampleRate / own.an.fftSize, n = Math.max(2, Math.round(500 / bin)), s = 0;
      for (var i = 1; i <= n; i++) s += own.buf[i];
      var e = s / n / 255;
      own.floor = own.floor == null ? e : Math.min(own.floor + dt * 0.02, e < own.floor ? e : own.floor);
      own.breathV = clamp((e - own.floor - 0.06) / 0.3, 0, 1);
    }
    own.shakeV = Math.max(0, own.shakeV - dt * 0.8);
  }
  function micOff() {
    if (own.stream) { own.stream.getTracks().forEach(function (t) { t.stop(); }); own.stream = null; }
    if (own.ac) { own.ac.close().catch(function () { }); own.ac = null; }
    own.an = null; if (own.breath === 'on') own.breath = null;
    chips();
  }
  $('#start').onclick = function () {
    if (!S.replay) sensors();
    S.cond = { T: own.padT, S: own.padS, turb: 0, z: 4000 };
    $('#start').parentNode.hidden = true;
    startFall(S.replay ? S.replay.track.length * 0.5 : 60, S.replay ? S.replay.seed : null);
  };
  // the microphone and the shake decay: only while a sensor is on
  setInterval(function () { if (S.mode === 'own' && (own.an || own.shake === 'on' || own.tilt === 'on')) { listen(0.1); chips(); } }, 100);

  // ── again, save, share ──
  $('#again').onclick = function () {
    $('#result').hidden = true;
    if (S.mode === 'sky') { if (sky.json) runSky(sky.time); else loadSky(); }
    else { ownReady(); S.demo = false; }
  };
  function shareUrl() {
    var u = new URL(location.origin + location.pathname);
    if (lang !== 'ru') u.searchParams.set('lang', lang);
    if (S.mode === 'sky') {
      u.searchParams.set('lat', sky.lat.toFixed(3)); u.searchParams.set('lon', sky.lon.toFixed(3));
      if (sky.name) u.searchParams.set('place', sky.name);
      if (sky.prof) u.searchParams.set('t', sky.prof.time);
    } else u.searchParams.set('own', encodeTrack());
    return u.toString();
  }
  function encodeTrack() {
    var tr = S.replay ? S.replay.track : S.track, b = [1, (S.seed >>> 8) & 255, S.seed & 255];
    tr.slice(0, 240).forEach(function (e) { b.push(clamp(Math.round(e[0] * 4), -128, 127) & 255, clamp(Math.round((e[1] + 0.1) * 500), 0, 255), clamp(Math.round(e[2] * 255), 0, 255)); });
    return btoa(String.fromCharCode.apply(null, b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeTrack(s) {
    try {
      var bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')), b = [];
      for (var i = 0; i < bin.length; i++) b.push(bin.charCodeAt(i));
      if (b[0] !== 1 || b.length < 9) return null;
      var tr = [];
      for (i = 3; i + 2 < b.length; i += 3) tr.push([(b[i] << 24 >> 24) / 4, b[i + 1] / 500 - 0.1, b[i + 2] / 255]);
      return { seed: (b[1] << 8 | b[2]) || 1, track: tr };
    } catch (e) { return null; }
  }
  $('#share').onclick = function () {
    var url = shareUrl();
    track('snowflake_share', { mode: S.mode });
    if (navigator.share && coarse) { navigator.share({ title: T.title, text: $('#outText').textContent, url: url }).catch(function () { }); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast(T.copied); }, function () { prompt('', url); });
  };
  $('#save').onclick = function () {
    var W = 1080, H = 1350, o = document.createElement('canvas'); o.width = W; o.height = H;
    var x = o.getContext('2d');
    x.fillStyle = '#070f22'; x.fillRect(0, 0, W, H);
    var b = stageBox(), side = Math.min(b.width, b.height) * dpr * 0.96;
    var sx = cv.width / 2 + S.ox - side / 2, sy = cv.height / 2 + S.oy - side / 2;
    x.drawImage(cv, sx, sy, side, side, 0, 40, W, W);
    var serif = lang === 'ka' ? '"Noto Serif Georgian"' : '"IBM Plex Serif"', mono = '"IBM Plex Mono"';
    x.fillStyle = '#e8f3ff'; x.textAlign = 'center';
    x.font = (lang === 'ka' ? '' : 'italic ') + '500 54px ' + serif;
    var head = S.outcome === 'rain' ? T.h.melt : T.h[finalHabit()];
    x.fillText(head, W / 2, 1150);
    x.font = '28px ' + mono; x.fillStyle = '#8ea3c4';
    var line = S.mode === 'sky' ? (sky.name || coords(sky.lat, sky.lon)) + ' · ' + $('#when').textContent : T.own;
    x.fillText(line, W / 2, 1210);
    x.fillText(sizeMm() + ' ' + T.mm, W / 2, 1252);
    x.font = '24px ' + mono; x.fillStyle = '#5d7096'; x.fillText('dimazvali.com/lab/snowflake', W / 2, 1310);
    o.toBlob(function (blob) {
      var name = 'snowflake.png';
      track('snowflake_save', { mode: S.mode });
      try {
        var file = new File([blob], name, { type: 'image/png' });
        if (coarse && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: T.title }).catch(function () { }); return; }
      } catch (e) { }
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }, 'image/png');
  };

  // ── start ──
  applyLang();
  var shared = q.get('own') && decodeTrack(q.get('own'));
  if (shared) {
    setMode('own', true);
    S.replay = shared;
    $('#replayNote').hidden = false; $('#start').parentNode.hidden = false;
    demo();
  } else if (q.get('lat') && q.get('lon') && isFinite(+q.get('lat')) && isFinite(+q.get('lon'))) {
    setMode('sky', true);
    choose(clamp(+q.get('lat'), -90, 90), ((+q.get('lon') + 540) % 360) - 180, (q.get('place') || '').slice(0, 80), +q.get('t') || null);
  } else {
    setMode(q.get('mode') === 'own' ? 'own' : 'sky', true);
    demo();
  }
  requestAnimationFrame(function () { resize(); requestAnimationFrame(frame); });
})();
