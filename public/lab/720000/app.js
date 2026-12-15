(function () {
  var M = window.Model, $ = function (id) { return document.getElementById(id); };
  var SKY = '#d4d4d4', EARTH = '#000';
  var q = new URLSearchParams(location.search);      // ?f= and ?t= start the field and the grave at that second
  var still = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- words ---------- */
  var L = {
    ru: { of: function (a, b) { return a + ' из ' + b; }, dug: function (n) { return 'Могил с тех пор, как вы открыли страницу: ' + n; },
      pause: 'Пауза', play: 'Продолжить', all: 'Заполнить сразу', tilt: 'Включить наклон', again: 'Сначала' },
    en: { of: function (a, b) { return a + ' of ' + b; }, dug: function (n) { return 'Graves since you opened this page: ' + n; },
      pause: 'Pause', play: 'Resume', all: 'Fill it now', tilt: 'Turn on tilt', again: 'Start over' },
    ka: { of: function (a, b) { return a + ' / ' + b; }, dug: function (n) { return 'საფლავები გვერდის გახსნის შემდეგ: ' + n; },
      pause: 'პაუზა', play: 'გაგრძელება', all: 'მაშინვე შევსება', tilt: 'დახრის ჩართვა', again: 'თავიდან' },
  };
  var lang = 'ru', lastClock = '', lastCount = -1;
  function num(n) { return String(n).replace(/\B(?=(\d{3})+$)/g, lang === 'en' ? ',' : ' '); }
  function setLang(l, byHand) {
    lang = L[l] ? l : 'ru';
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-l]').forEach(function (e) { e.hidden = e.dataset.l !== lang; });
    document.querySelectorAll('[data-lang]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.lang === lang); });
    if (byHand) {
      var u = new URL(location.href);
      u.searchParams.set('lang', lang);
      history.replaceState(null, '', u);
    }
    document.querySelectorAll('[data-total]').forEach(function (e) { e.textContent = num(M.TOTAL); });
    lastClock = ''; lastCount = -1; shown = -1; buttons();
  }
  document.querySelectorAll('[data-lang]').forEach(function (b) { b.onclick = function () { setLang(b.dataset.lang, true); }; });

  /* ---------- screen two: the grave ---------- */
  var gs = $('grave'), gc = $('scene'), g = gc.getContext('2d');
  var born = performance.now() - (parseFloat(q.get('t')) || 0) * 1000, seed0 = Math.floor(Math.random() * 1e6);
  var px = 5, cols = 0, rows = 0, ground = 0, ox = 0, plans = {}, lastFrame = 0;

  function plan(c) {
    if (!plans[c]) { plans = {}; plans[c] = M.grave(seed0 + c); }
    return plans[c];
  }
  function sizeGrave() {
    var w = gs.clientWidth, h = gs.clientHeight;
    var r = window.devicePixelRatio || 1;             // a whole number of the screen's own pixels
    px = Math.max(1, Math.floor(Math.min(h / 175, w / 150) * r)) / r;
    cols = Math.ceil(w / px); rows = Math.ceil(h / px);
    gc.width = cols; gc.height = rows;
    gc.style.width = cols * px + 'px'; gc.style.height = rows * px + 'px';
    ground = Math.min(Math.round(rows * .64), rows - M.PIT_D - 12);
    ox = Math.max(40, Math.min(Math.round(cols * .42), cols - 108));
  }
  function cross(x, y) {                              // x: middle, y: the foot
    g.fillRect(x - 1, y - 27, 3, 27); g.fillRect(x - 7, y - 20, 15, 3);
  }
  function mound(x, part) {                           // the earth a coffin has pushed out
    var rise = [[0, 36], [2, 32], [5, 25], [10, 15]];
    for (var i = 0; i < Math.round(rise.length * part); i++) g.fillRect(x + rise[i][0], ground - 1 - i, rise[i][1], 1);
  }
  function ease(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
  function mmss(s) { s = Math.floor(s); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }

  function drawGrave(now) {
    var time = (now - born) / 1000, c = Math.floor(time / M.CYCLE), t = time - c * M.CYCLE, T = M.T;
    var p = plan(c), i, k, calm = still.matches;
    var pan = calm ? 0 : Math.round(ease((t - T.pan) / (T.end - T.pan)) * M.STEP), x0 = ox - pan;
    g.fillStyle = SKY; g.fillRect(0, 0, cols, rows);
    g.fillStyle = EARTH; g.fillRect(0, ground, cols, rows - ground);
    // the ones before
    for (i = 1; x0 - i * M.STEP > -M.STEP; i++) { mound(x0 - i * M.STEP, 1); cross(x0 - i * M.STEP + 18, ground - 3); }

    if (t < T.cross) {
      var stroke = Math.min(M.CLODS, Math.floor(t) + 1), frac = t - Math.floor(t), fill = t > T.fill ? (t - T.fill) / (T.cross - T.fill) : 0;
      var flying = !calm && t < T.coffin && frac < .62, total = p.heap.length;
      g.fillStyle = SKY;
      for (k = 0; k < stroke; k++) p.clods[k].forEach(function (d) { g.fillRect(x0 + d[0], ground + d[1], 1, 1); });
      g.fillStyle = EARTH;
      var onHeap = p.landed[flying ? stroke - 1 : stroke];
      if (fill) onHeap = Math.round(total * (1 - fill));
      for (i = 0; i < onHeap; i++) g.fillRect(x0 + p.heap[i][0], ground - 1 - p.heap[i][1], 1, 1);
      if (flying) throwClod(p, stroke - 1, p.heap[Math.min(total - 1, onHeap)], frac / .62, x0);
      if (t >= T.coffin) {                            // black on black once the earth is back
        var down = calm ? 1 : ease((t - T.coffin) / 2.2), cy = Math.round(ground - 9 + down * (M.PIT_D - 1));
        g.fillRect(x0 + 4, cy + 1, 28, 8); g.fillRect(x0 + 6, cy, 24, 1);
      }
      if (fill) closeGrave(t, fill, total, x0, calm);
    } else {
      mound(x0, 1);
      var up = calm ? 1 : ease((t - T.cross) / 1.4);
      g.save(); g.beginPath(); g.rect(0, 0, cols, ground); g.clip();
      cross(x0 + 18, ground - 3 + Math.round((1 - up) * 28));
      g.restore();
    }
    var clock = L[lang].of(mmss(t), mmss(M.CYCLE));
    if (clock !== lastClock) {
      lastClock = clock; $('clock').textContent = clock;
      $('dug').textContent = c ? L[lang].dug(num(c)) : '';
    }
  }
  function throwClod(p, k, to, f, x0) {
    var clod = p.clods[k];
    if (!clod.length) return;
    var ax = clod[0][0], ay = clod[0][1], bx = to[0], by = -to[1] - 2, peak = Math.min(0, by) - 12, mid = 2 * peak - (ay + by) / 2;
    clod.forEach(function (d, j) {
      var u = Math.max(0, Math.min(1, f * 1.05 - j * .006)), v = 1 - u;
      var y = v * v * ay + 2 * u * v * mid + u * u * by;
      g.fillRect(Math.round(x0 + ax + (bx - ax) * u + (d[0] - ax) * (1 - u * .4)), Math.round(ground + y + d[1] - ay), 1, 1);
    });
  }
  function closeGrave(t, fill, total, x0, calm) {     // the heap goes back, the hole closes from the bottom
    var back = Math.min(1, fill / .86) * total / M.PIT_W, full = Math.floor(back), r = M.rng(full + 7), i;
    g.fillRect(x0, ground + M.PIT_D - full, M.PIT_W, full);
    if (full < M.PIT_D) for (i = 0; i < M.PIT_W; i++) if (r() < back - full) g.fillRect(x0 + i, ground + M.PIT_D - full - 1, 1, 1);
    mound(x0, Math.max(0, (fill - .86) / .14));
    if (calm || fill > .86) return;
    for (i = 0; i < 70; i++) {                        // loose earth on its way down
      var s = M.rng(i * 31 + Math.floor(t * 1.7 + i / 70) * 977), u = (t * 1.7 + i / 70) % 1;
      var x = M.PIT_W + 8 - Math.min(1, u * 2.2) * (9 + s() * 34), y = -3 - s() * 5 + u * u * (M.PIT_D - full + 8);
      if (x > M.PIT_W - 1 && y > -1) continue;
      if (y < M.PIT_D - full) g.fillRect(Math.round(x0 + x), Math.round(ground + y), 1, 1);
    }
  }

  /* ---------- screen one: the field ---------- */
  // One picture, one pixel per person. A cross falls straight down its own column and shrinks into its own cell.
  var fs = $('field'), dots = $('dots'), d = dots.getContext('2d'), fly = $('fly'), a = fly.getContext('2d');
  var grid, order, least, drawn = 0, ft = parseFloat(q.get('f')) || 0, fprev = 0, paused = false, seen = false, shown = -1;

  function turn() { return (screen.orientation && screen.orientation.angle) || (((window.orientation || 0) + 360) % 360); }
  function sizeField() {
    var r = window.devicePixelRatio || 1, next = { cols: Math.round(fs.clientWidth * r), rows: Math.round(fs.clientHeight * r), turn: turn() }, old = grid, bits;
    if (old && next.cols === old.cols && next.rows === old.rows) return;
    if (old && (loose || next.turn !== old.turn) && ready()) bits = M.turned(loose ? sand.read() : heap(), old.cols, old.rows, (next.turn - old.turn + 360) % 360, next.cols, next.rows);
    grid = next; least = Math.max(7, Math.round(7 * r));
    dots.width = fly.width = grid.cols; dots.height = fly.height = grid.rows;
    d.fillStyle = a.fillStyle = EARTH;
    order = M.order(grid.cols, grid.rows);
    shown = -1;
    if (bits) pour(bits); else drawn = 0;
  }
  function line(i) { return grid.rows - 1 - Math.floor(order[i] / grid.cols); }   // above the upper edge it is negative
  function settle(n) {                                // those who have fallen
    var C = grid.cols, i;
    if (n < drawn) { d.clearRect(0, 0, C, grid.rows); drawn = 0; }
    if (n - drawn > 5000) {                           // a jump: all of them in one picture
      var all = d.createImageData(C, grid.rows), p = new Uint32Array(all.data.buffer);
      for (i = 0; i < n; i++) if (order[i] < p.length) p[(line(i) * C) + order[i] % C] = 0xff000000;
      d.putImageData(all, 0, 0); drawn = n;
    }
    for (; drawn < n; drawn++) d.fillRect(order[drawn] % C, line(drawn), 1, 1);
  }
  function drawField(now) {
    var step = fprev ? Math.min(.1, (now - fprev) / 1000) : 0; fprev = now;
    if (!paused) ft = Math.min(M.FIELD_END, ft + step);
    pull.x += (hand.x - pull.x) * Math.min(1, step * 12); pull.y += (hand.y - pull.y) * Math.min(1, step * 12);
    if (loose || astray()) { drawLoose(now, step); return; }
    if (ft === shown) return;
    shown = ft;
    var n = M.count(ft), i;
    settle(n);
    a.clearRect(0, 0, grid.cols, grid.rows);
    if (!still.matches && n < M.TOTAL) {
      var last = M.count(ft + M.fall(n + 1));
      for (i = n + 1; i <= last || i === 1; i++) drawCross(i);
    }
    tell(n);
  }
  function tell(n) {
    if (n === lastCount) return;
    lastCount = n; $('count').textContent = num(n);
    if (n === M.TOTAL) buttons();
  }

  /* ---------- the field in a tilted hand: the heap is loose (sand.js), and the crosses fall from what is now above ---------- */
  var hand = { x: 0, y: 1 }, pull = { x: 0, y: 1 }, rain = { x: 0, y: 1 }, sand, loose = false, squares, ends = [], axis, asked = 0, frame = 0, power = 16, slow = 0, fast = 0, quiet = 0, lastLean = '';

  function ready() {
    if (sand === undefined) {
      try { sand = window.Sand($('heap')); } catch (e) { sand = null; }
      if (sand) $('heap').addEventListener('webglcontextlost', function () { sand = null; settleBack(); });
    }
    return !!sand;
  }
  function astray() {                                 // tilted far enough for the earth to move
    var l = M.lean(pull.x, pull.y);
    return (l.k !== 0 || l.p > 0) && ready();
  }
  function heap() {
    var bits = new Uint8Array(grid.cols * grid.rows);
    for (var i = 0; i < drawn; i++) if (order[i] < bits.length) bits[line(i) * grid.cols + order[i] % grid.cols] = 1;
    return bits;
  }
  function pour(bits) {
    sand.load(grid.cols, grid.rows, bits);
    if (!loose) rain = { x: 0, y: 1 };
    loose = true; squares = null; asked = quiet = 0;
    d.clearRect(0, 0, grid.cols, grid.rows); $('heap').hidden = false;
  }
  function settleBack() { loose = false; $('heap').hidden = true; drawn = 0; shown = -1; d.clearRect(0, 0, grid.cols, grid.rows); }

  // the way down from the upper edge, for every strip of four pixels across the fall: where it enters, where it meets the heap
  function look() {
    var W = grid.cols, H = grid.rows, g = rain, ex = g.y, ey = -g.x, E = Math.abs(ex) * W / 2 + Math.abs(ey) * H / 2, i, n = Math.ceil(E / 2);
    axis = { ex: ex, ey: ey, E: E };
    ends.length = n;
    for (i = 0; i < n; i++) {
      var o = (i + .5) * 4 - E, px = W / 2 + ex * o, py = H / 2 + ey * o, t0 = -1e9, t1 = 1e9;
      if (Math.abs(g.x) > 1e-6) { t0 = Math.max(t0, Math.min(-px / g.x, (W - 1 - px) / g.x)); t1 = Math.min(t1, Math.max(-px / g.x, (W - 1 - px) / g.x)); }
      if (Math.abs(g.y) > 1e-6) { t0 = Math.max(t0, Math.min(-py / g.y, (H - 1 - py) / g.y)); t1 = Math.min(t1, Math.max(-py / g.y, (H - 1 - py) / g.y)); }
      if (t1 < t0) t1 = t0;
      for (var t = t0; t < t1; t += 6) {
        var cx = (px + g.x * t) >> 3, cy = (H - 1 - py - g.y * t) >> 3;
        if (cx >= 0 && cy >= 0 && squares.n[cy * squares.cols + cx] > 20) break;
      }
      ends[i] = [t0, Math.max(t0, Math.min(t, t1) - 3)];
    }
  }
  function across(n) {                                // the place of the n-th one across the fall: the same hill, whichever side is up
    return ((order[n - 1] % grid.cols + .5) / grid.cols * 2 - 1) * axis.E;
  }
  function strip(o) { return ends[Math.max(0, Math.min(ends.length - 1, Math.floor((o + axis.E) / 4)))]; }
  function put(list, o, t) {
    var x = Math.floor(grid.cols / 2 + axis.ex * o + rain.x * t), y = Math.floor(grid.rows / 2 + axis.ey * o + rain.y * t);
    list.push(Math.max(0, Math.min(grid.cols - 1, x)), Math.max(0, Math.min(grid.rows - 1, y)));
  }
  function scatter(k) {                               // many at once: anywhere in the air
    var list = [];
    for (; k > 0; k--) { var o = (Math.random() * 2 - 1) * axis.E, e = strip(o); put(list, o, e[0] + Math.random() * (e[1] - e[0])); }
    sand.add(new Float32Array(list));
  }

  function drawLoose(now, step) {
    if (!loose) pour(heap());
    var n = M.count(ft), l = M.lean(pull.x, pull.y), i, list, seen2;
    if (n < drawn) { settleBack(); return; }          // "start over"
    rain.x += (pull.x - rain.x) * Math.min(1, step * 8); rain.y += (pull.y - rain.y) * Math.min(1, step * 8);
    var len = Math.hypot(rain.x, rain.y);
    if (len < .05) rain = { x: pull.x, y: pull.y }; else { rain.x /= len; rain.y /= len; }

    // the card reports where the heap is now and how many lie in it; those who fell onto a taken place are dropped again
    if ((seen2 = sand.answer())) {
      var same = squares && squares.sum === seen2.sum, j = 0;
      if (same) for (; j < seen2.n.length && seen2.n[j] === squares.n[j]; j++);
      quiet = same && j === seen2.n.length ? quiet + 1 : 0;
      squares = seen2;
      look();
      var lack = Math.min(asked - squares.sum, Math.floor((grid.cols * grid.rows - squares.sum) * .5));
      if (lack > 0) { scatter(lack); quiet = 0; }
    }
    if (squares) {
      look();
      if (n - drawn > 5000) scatter(n - drawn);
      else if (n > drawn) {
        for (list = [], i = drawn + 1; i <= n; i++) { var o = across(i); put(list, o, strip(o)[1]); }
        sand.add(new Float32Array(list));
      }
      if (n > drawn) { drawn = n; quiet = 0; }
    }
    var key = l.k + ':' + (l.p > 0 ? l.next : '');
    if (key !== lastLean) { lastLean = key; quiet = 0; }
    if (quiet < 12) {                                 // nothing has moved for a while: let the card rest
      // the earth crosses the screen in some two seconds, or slower on a card that cannot keep up
      if (step > .02) { fast = 0; if (++slow > 8) { slow = 0; power = Math.max(4, power - 2); } }
      else { slow = Math.max(0, slow - 1); if (++fast > 300) { fast = 0; power = Math.min(16, power + 1); } }
      sand.step(l, Math.max(1, Math.min(power, Math.round(Math.max(grid.cols, grid.rows) * .45 * step))));
      sand.draw();
      if (++frame % 4 === 0 || !squares) { if (sand.ask()) asked = drawn; }
    }
    a.setTransform(1, 0, 0, 1, 0, 0); a.clearRect(0, 0, grid.cols, grid.rows);
    if (squares && !still.matches && n < M.TOTAL) {
      var last = M.count(ft + M.fall(n + 1));
      for (i = n + 1; i <= last || i === 1; i++) drawLooseCross(i);
      a.setTransform(1, 0, 0, 1, 0, 0);
    }
    tell(n);
  }
  function drawLooseCross(n) {
    var u = 1 - (M.when(n) - ft) / M.fall(n);
    if (u < 0) return;
    var o = across(n), e = strip(o), t = e[0] + (e[1] - e[0]) * Math.pow(u, 1.5);
    // upright in the room, not on the page
    a.setTransform(rain.y, -rain.x, rain.x, rain.y, grid.cols / 2 + axis.ex * o + rain.x * t, grid.rows / 2 + axis.ey * o + rain.y * t);
    shape(n, u, 0, 0);
  }

  /* ---------- the sensor ---------- */
  var felt = false;
  function feel(e) {
    if (e.beta === null || e.gamma === null) return;
    if (!felt) { felt = true; $('tilt').hidden = true; }
    var g = M.down(e.beta, e.gamma, turn()), len = Math.hypot(g.x, g.y);
    if (len < .2) return;                             // lying on a table: "down" is through the screen, keep the last one
    hand = { x: g.x / len, y: g.y / len };
  }
  window.addEventListener('deviceorientation', feel);
  var D = window.DeviceOrientationEvent;
  // iPhone keeps silent until it is asked after a tap; others may have the same question but answer without it
  if (D && D.requestPermission && matchMedia('(pointer: coarse)').matches) {
    setTimeout(function () { if (!felt) $('tilt').hidden = false; }, 1200);
    $('tilt').onclick = function () {
      var hide = function () { $('tilt').hidden = true; };
      D.requestPermission().then(hide, hide);
    };
  }

  function drawCross(n) {
    var u = 1 - (M.when(n) - ft) / M.fall(n);
    if (u < 0) return;
    var x = order[n - 1] % grid.cols, y = line(n - 1), S = M.height(n, grid.rows, least), from = 0;
    if (n === 1) { u = Math.max(0, (u - .35) / .65); from = (grid.rows + S) / 2; }   // the first one stands for a while
    shape(n, u, x, Math.round(from + (y - from) * Math.pow(u, 1.5)) + 1);
  }
  function shape(n, u, x, foot) {
    var S = M.height(n, grid.rows, least);
    // rounded up or down by the cross's own number, or they would all lose a pixel at the same height
    var s = Math.max(1, Math.floor(S * Math.pow(1 / S, u * u) + n * .618034 % 1));
    var half = Math.round((s / 9 - 1) / 2), arm = Math.round(s * 7 / 27);
    if (half < 0) half = 0;
    block(x - half, foot - s, x + half + 1, foot);
    if (s > 2) { var top = foot - s + Math.max(1, Math.round(s * 4 / 27)); block(x - Math.max(1, arm), top, x + Math.max(1, arm) + 1, top + half * 2 + 1); }
  }
  function block(x0, y0, x1, y1) { a.fillRect(x0, y0, x1 - x0, y1 - y0); }
  function buttons() {
    var end = ft >= M.FIELD_END;
    $('pause').hidden = end;
    $('pause').textContent = paused ? L[lang].play : L[lang].pause;
    $('tilt').textContent = L[lang].tilt;
    $('jump').textContent = end ? L[lang].again : L[lang].all;
  }
  $('pause').onclick = function () { paused = !paused; buttons(); };
  $('jump').onclick = function () {
    paused = false; ft = ft >= M.FIELD_END ? 0 : M.FIELD_END; lastCount = -1; shown = -1;
    buttons();
  };

  /* ---------- only what is on the screen is drawn ---------- */
  var on = { grave: false, field: false }, pw = 0, ph = 0;
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { on[e.target.id] = e.target.id === 'field' ? e.intersectionRatio > .6 : e.isIntersecting; });
    if (!on.field) fprev = 0;
    if (on.field && !seen) { seen = true; if (window.gtag) window.gtag('event', 'lab_720000_field'); }
  }, { threshold: [0, .6, .61] });
  io.observe(gs); io.observe(fs);

  function size() {
    if (gs.clientWidth === pw && gs.clientHeight === ph) return;
    pw = gs.clientWidth; ph = gs.clientHeight; sizeGrave(); sizeField();
  }
  function loop(now) {
    requestAnimationFrame(loop);
    if (on.grave && now - lastFrame > 30) { lastFrame = now; drawGrave(now); }
    if (on.field) drawField(now);
  }
  new ResizeObserver(size).observe(gs);

  setLang(q.get('lang') || document.documentElement.lang);
  size(); drawGrave(performance.now());
  requestAnimationFrame(loop);
})();
