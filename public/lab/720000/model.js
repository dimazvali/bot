// /lab/720000/ — the arithmetic behind both screens, without any drawing (also run by test/lab-720000.test.js).
// Everything is a pure function of time, so a tab that was asleep wakes up in the right second.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.Model = make();
})(typeof self !== 'undefined' ? self : this, function () {
  var KNOWN = 720000, DAYS = 1679;                   // the estimate: 24 February 2022 – 30 September 2026
  var PACE = DAYS * 86400 / KNOWN;                   // one in 201.48 s
  var CYCLE = Math.floor(PACE);                      // 3:21
  var START = Date.UTC(2022, 1, 24);
  var UNTIL = null;                                  // when the war is over: the day, e.g. Date.UTC(2027, 0, 1), and the count stops
  // the estimate carried on at the same pace to this moment; never below what is known, whatever the visitor's clock says
  function total(now) { return Math.max(KNOWN, Math.floor((Math.min(now, UNTIL || now) - START) / 1000 / PACE)); }
  var TOTAL = total(Date.now());                     // fixed when the page opens

  function rng(seed) {
    var a = (seed * 2654435761 + 1013904223) | 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- the grave: one clod of earth a second, then the burial ---------- */
  var PIT_W = 36, PIT_D = 38, STEP = 62;             // in pixels of the scene; STEP is the way to the next grave
  var COLS = 9, ROWS = 21, CLODS = COLS * ROWS;      // 189 clods + 12 s of burial = 201 s
  var T = { coffin: CLODS, fill: CLODS + 2.5, cross: CLODS + 7, pan: CLODS + 9, end: CYCLE };

  function grave(seed) {
    var r = rng(seed + 1), seeds = [], i, x, y;
    for (var j = 0; j < ROWS; j++) for (i = 0; i < COLS; i++) {
      var across = j % 2 ? COLS - 1 - i : i;         // there and back, layer by layer
      seeds.push({ x: (i + .15 + r() * .7) * PIT_W / COLS, y: (j + .1 + r() * .8) * PIT_D / ROWS, key: j * COLS + across + (r() - .5) * 9 });
    }
    seeds.sort(function (a, b) { return a.key - b.key; });
    var clods = seeds.map(function () { return []; });
    for (x = 0; x < PIT_W; x++) {
      var col = [];
      for (y = 0; y < PIT_D; y++) {
        var best = 0, bd = 1e9;
        for (i = 0; i < CLODS; i++) {
          var dx = x + .5 - seeds[i].x, dy = (y + .5 - seeds[i].y) * 1.7, d = dx * dx + dy * dy;
          if (d < bd) { bd = d; best = i; }
        }
        col.push(best);
      }
      // nothing hangs in the air: the deeper, the later
      col.sort(function (a, b) { return a - b; }).forEach(function (c, depth) { clods[c].push([x, depth]); });
    }
    // the same earth on the heap to the right: every clod lands as a lump, and only steep sides run down
    var h = {}, heap = [], cx = PIT_W + 3 + 33, lumps = [];
    clods.forEach(function (c) { var at = (r() + r() - 1) * 27; c.forEach(function () { lumps.push(at + (r() - .5) * 7); }); });
    function at(q) { return q < PIT_W + 3 ? 1e9 : (h[q] || 0); }
    for (i = 0; i < lumps.length; i++) {
      var p = Math.round(cx + lumps[i]), steep = r() < .3 ? 2 : 1;
      for (;;) {
        var left = at(p - 1), right = at(p + 1), me = at(p);
        if (me - left >= steep && me - right >= steep) p += r() < .5 ? -1 : 1;
        else if (me - left >= steep) p--;
        else if (me - right >= steep) p++;
        else break;
      }
      heap.push([p, at(p)]);
      h[p] = at(p) + 1;
    }
    var landed = [0];
    clods.forEach(function (c, k) { landed.push(landed[k] + c.length); });
    return { clods: clods, heap: heap, landed: landed };
  }

  /* ---------- the field: one person, one pixel of the screen itself ---------- */
  // Always one to one: in a window too small for all of them the hill goes on above the upper edge.
  // Its spread (cols and rows are the screen's own pixels): no steeper than earth lies, no higher than
  // four fifths of the screen while that still leaves it a hill.
  function spread(cols, rows) {
    for (var s = 400; s < cols * .45; s *= 1.02) {
      for (var x = 0, sum = 0; x < cols; x++) sum += Math.exp(-Math.pow((x + .5 - cols / 2) / s, 2) / 2);
      if (TOTAL / sum <= rows * .8) break;
    }
    return s;
  }
  // the first crosses come one by one, then faster and faster, then at a steady pace;
  // the whole field takes as long as one grave
  var FIRST = 3.4, K = .35, KNEE = 1000, TK, RATE, FIELD_END = CYCLE;
  (function () {
    for (var lo = 100, hi = 100000, i = 0; i < 60; i++) {
      KNEE = (lo + hi) / 2; RATE = KNEE * K; TK = FIRST + Math.log(KNEE) / K;
      if (TK + (TOTAL - KNEE) / RATE > FIELD_END) lo = KNEE; else hi = KNEE;
    }
  })();
  function count(t) {
    if (t < FIRST) return 0;
    if (t >= FIELD_END) return TOTAL;
    return Math.min(TOTAL, Math.floor((t < TK ? Math.exp((t - FIRST) * K) : KNEE + (t - TK) * RATE) + 1e-6));
  }
  function when(n) { return n <= KNEE ? FIRST + Math.log(n) / K : TK + (n - KNEE) / RATE; }
  // every cell has a cross of its own: how long it falls (seconds) and how tall it starts (in cells).
  // Neither ever grows with n, so whoever is in the air now is among the next count(t + fall(next)) ones.
  function fall(n) { return n === 1 ? FIRST : Math.max(1.1, 3 * Math.pow(n, -.3)); }
  function height(n, rows, least) { return Math.max(least, .7 * rows * Math.pow(n, -.45)); }
  // where the n-th one comes to lie, as height * cols + column: a column by the normal distribution, the top of whatever lies there;
  // where it is too steep it rolls down to a neighbour. The very first falls in the middle.
  function order(cols, rows) {
    var out = new Int32Array(TOTAL), r = rng(720), h = new Int32Array(cols), s = spread(cols, rows), n, x, l, e;
    for (n = 0; n < TOTAL; n++) {
      if (!n) x = cols >> 1;
      else do { x = Math.floor(cols / 2 + s * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())); } while (x < 0 || x >= cols);
      for (;;) {
        l = x > 0 ? h[x] - h[x - 1] : 0; e = x < cols - 1 ? h[x] - h[x + 1] : 0;
        if (l < 3 && e < 3) break;
        x += l > e || (l === e && r() < .5) ? -1 : 1;
      }
      out[n] = h[x]++ * cols + x;
    }
    return out;
  }

  /* ---------- a screen that is being tilted ---------- */
  // where "down" is on the screen (x to the right, y down the page), from the angles of deviceorientation and the
  // angle the page itself is turned by; its length is below 1 when the screen does not stand upright
  function down(beta, gamma, angle) {
    var b = beta * Math.PI / 180, g = gamma * Math.PI / 180, t = -(angle || 0) * Math.PI / 180;
    var x = Math.cos(b) * Math.sin(g), y = Math.sin(b);
    return { x: x * Math.cos(t) - y * Math.sin(t), y: x * Math.sin(t) + y * Math.cos(t) };
  }
  // the same for the sand: one of eight directions (0 down the page, 2 to the right, 4 up, 6 to the left) and how often
  // its neighbour takes over. Within 12° of a direction it is that one alone: the earth holds until it is tilted enough.
  function lean(x, y) {
    var a = Math.atan2(x, y) * 180 / Math.PI, k = Math.round(a / 45), d = a - k * 45;
    return { k: (k + 8) % 8, next: (k + (d < 0 ? 7 : 9)) % 8, p: Math.max(0, (Math.abs(d) - 12) / 21) };
  }
  // the picture of the heap after the page has turned by so many degrees: every grain stays where it was in the room
  function turned(bits, w, h, by, W, H) {
    var out = new Uint8Array(W * H), side = by === 90 || by === 270, dx = (W - (side ? h : w)) >> 1, dy = H - (side ? w : h), x, y, i, X, Y;
    for (i = y = 0; y < h; y++) for (x = 0; x < w; x++, i++) if (bits[i]) {
      X = (by === 90 ? y : by === 180 ? w - 1 - x : by === 270 ? h - 1 - y : x) + dx;
      Y = (by === 90 ? w - 1 - x : by === 180 ? h - 1 - y : by === 270 ? x : y) + dy;
      if (X >= 0 && X < W && Y >= 0 && Y < H) out[Y * W + X] = 1;
    }
    return out;
  }

  return { down: down, lean: lean, turned: turned, TOTAL: TOTAL, total: total, KNOWN: KNOWN, DAYS: DAYS, CYCLE: CYCLE, rng: rng, PIT_W: PIT_W, PIT_D: PIT_D, STEP: STEP, CLODS: CLODS, T: T, grave: grave,
    count: count, when: when, fall: fall, height: height, order: order, FIELD_END: FIELD_END };
});
