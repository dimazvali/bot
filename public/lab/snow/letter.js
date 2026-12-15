// /lab/snow/ — the Georgian style: the greeting grows as curls on the letter ღ. No DOM here, like flake.js.
//
// The text becomes bits in flake.js. One curl = one bit, the way it winds: clockwise on the screen = 1.
// The bits are XORed with a fixed MASK first, or runs of equal bits would wind all the curls one way.
// 14 big curls sit on the letter, 3 middle ones on every big one, 3 small ones on every middle one; they
// are filled breadth first, so the beginning of the greeting is in the biggest curls.
// CHANGING the strokes, SLOTS, KIDS, LEN or the MASK breaks the pictures people have already sent.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./flake')); else root.Letter = factory(root.Flake);
})(typeof self !== 'undefined' ? self : this, function (Flake) {
  var S = 2.05, OX = -185, OY = -330;
  // strokes of ღ: start point, then cubic (6 numbers) or straight (2 numbers) segments
  var STROKES = [
    [[363, 322], [376, 290, 380, 245, 372, 217], [364, 190, 345, 183, 328, 183], [302, 183, 285, 202, 284, 240], [284, 284]],
    [[284, 240], [283, 202, 266, 183, 240, 183], [208, 183, 192, 210, 192, 256], [192, 315, 230, 350, 270, 365], [302, 376, 318, 390, 331, 413]],
    [[215, 376], [240, 366, 265, 366, 284, 371]],
  ];
  var SLOTS = [[0, [.03, .14, .25, .36, .47, .58]], [1, [.2, .29, .38, .47, .56, .65, .79, .9]]];
  var N = 40, LEN = [165, 74, 31], KIDS = [.2, .42, .64], MAX = 14 + 42 + 126;
  // the frame: a square around everything the curls can reach; it is also what the reader finds first
  var CX = 396.6, CY = 254, HALF = 345;
  function unit(p) { return [(p[0] - CX) / HALF, (p[1] - CY) / HALF]; }

  function flatten(st) {
    var pts = [st[0]], a = st[0];
    st.slice(1).forEach(function (c) {
      var b = c.slice(-2), n = c.length === 2 ? 1 : 200;
      for (var i = 1; i <= n; i++) {
        var t = i / n, u = 1 - t;
        pts.push(n === 1 ? b : [0, 1].map(function (k) { return u * u * u * a[k] + 3 * u * u * t * c[k] + 3 * u * t * t * c[2 + k] + t * t * t * b[k]; }));
      }
      a = b;
    });
    return pts;
  }
  function walker(pts) {
    var acc = [0];
    for (var i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { length: acc[acc.length - 1], at: function (d) {
      var i = 1; while (i < acc.length - 1 && acc[i] < d) i++;
      var k = (d - acc[i - 1]) / (acc[i] - acc[i - 1]);
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k];
    } };
  }
  function scale(p) { return [p[0] * S + OX, p[1] * S + OY]; }
  var lines = STROKES.map(flatten), ROOTS = [];
  SLOTS.forEach(function (s) {
    var w = walker(lines[s[0]]);
    s[1].forEach(function (t) {
      var a = w.at(w.length * t), b = w.at(w.length * t + 1), q = scale(a);
      ROOTS.push({ x: q[0], y: q[1], h: Math.atan2(b[1] - a[1], b[0] - a[0]) });
    });
  });
  var base = lines.map(function (l) { return l.map(function (p) { return unit(scale(p)); }); });

  function rng(s) { return function () { s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var mr = rng(3), MASK = []; while (MASK.length < MAX) MASK.push(mr() > .5 ? 1 : 0);

  function curl(o, side, lv) {
    var x = o.x, y = o.y, h = o.h, st = LEN[lv] / N, pts = [[x, y]], hs = [h];
    for (var i = 1; i <= N; i++) {
      var s = i / N; h += side * (1.2 + 15 * s * s * s) / N * 1.75; x += Math.cos(h) * st; y += Math.sin(h) * st; pts.push([x, y]); hs.push(h);
    }
    return { pts: pts, kids: KIDS.map(function (k) { var i = Math.round(k * N); return { x: pts[i][0], y: pts[i][1], h: hs[i] }; }) };
  }
  // breadth first over the first n curls; pick(root, level, index) gives the curl that grows there
  function grow(n, pick) {
    var level = ROOTS, out = [];
    for (var lv = 0; lv < 3 && out.length < n; lv++) {
      var next = [];
      for (var i = 0; i < level.length && out.length < n; i++) {
        var c = pick(level[i], lv, out.length); next = next.concat(c.kids);
        out.push({ lv: lv, pts: c.pts.map(unit) });
      }
      level = next;
    }
    return out;
  }
  function side(bits, i) { return (+bits[i] ^ MASK[i]) ? 1 : -1; }
  // message → { curls: [{ lv, pts }], sides: [1 = clockwise | -1] } or null when there are more bits than curls
  function cut(msg) {
    var bits = msg.bits; if (bits.length > MAX) return null;
    return { curls: grow(bits.length, function (o, lv, i) { return curl(o, side(bits, i), lv); }),
      sides: Array.from(bits).map(function (_, i) { return side(bits, i); }) };
  }

  /* ---------- reading a picture ----------
     Every curl can be in two places only: look which of the two has a line under it. Big ones first,
     because they tell where the smaller ones start. */
  function read(img) {
    var found = null;
    Flake.areas(img, function (box, lum, W, H) {
      var w = box.x1 - box.x0 + 1, h = box.y1 - box.y0 + 1;
      if (h < 240 || Math.abs(w / h - 1) > .012 || box.n > w * h * .2) return false;
      var cx = (box.x0 + box.x1 + 1) / 2, cy = (box.y0 + box.y1 + 1) / 2, R = (w + h) / 4;
      [.9967, 1, .994, 1.003, .991].some(function (k) {
        return [[0, 0], [.5, 0], [-.5, 0], [0, .5], [0, -.5]].some(function (d) { return (found = readAt(lum, W, H, cx + d[0], cy + d[1], R * k)); });
      });
      return !!found;
    });
    return found;
  }
  function readAt(lum, W, H, cx, cy, R) {
    function at(p) { var q = unit(p); return [cx + q[0] * R - .5, cy + q[1] * R - .5]; }
    function light(x, y) {
      var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, i = yi * W + xi;
      if (xi < 0 || yi < 0 || xi >= W - 1 || yi >= H - 1) return 0;
      return (lum[i] * (1 - fx) + lum[i + 1] * fx) * (1 - fy) + (lum[i + W] * (1 - fx) + lum[i + W + 1] * fx) * fy;
    }
    var px = R / HALF, GAP = [4.5, 3.2, 2.6].map(function (g) { return Math.max(1.6, g * px); });
    // both ways a curl can go, with the light measured once: on the line minus the darker of its two sides
    function look(o, lv) {
      return [1, -1].map(function (way) {
        var c = curl(o, way, lv), g = GAP[lv]; c.way = way; c.at = c.pts.map(at);
        c.ink = c.at.map(function (p, i) {
          var a = c.at[Math.max(0, i - 1)], b = c.at[Math.min(N, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * g, ny = (b[0] - a[0]) / l * g;
          var v = light(p[0], p[1]); return v - .5 * (Math.min(v, light(p[0] + nx, p[1] + ny)) + Math.min(v, light(p[0] - nx, p[1] - ny)));
        });
        return c;
      });
    }
    // how many known lines lie over every pixel: light under a known line proves nothing about another one
    var known = new Uint8Array(W * H);
    function stamp(c, d) {
      if (!c.px) {
        var r = Math.max(1, Math.round(1.3 * px)), seen = new Set();
        c.at.forEach(function (p, i) {
          var q = c.at[i + 1] || p, n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])));
          for (var k = 0; k < n; k++) {
            var x0 = Math.round(p[0] + (q[0] - p[0]) * k / n), y0 = Math.round(p[1] + (q[1] - p[1]) * k / n);
            for (var y = y0 - r; y <= y0 + r; y++) for (var x = x0 - r; x <= x0 + r; x++) if (x >= 0 && y >= 0 && x < W && y < H) seen.add(y * W + x);
          }
        });
        c.px = Int32Array.from(seen);
      }
      for (var i = 0; i < c.px.length; i++) known[c.px[i]] += d;
    }
    base.forEach(function (l) { stamp({ at: l.map(function (p) { return [cx + p[0] * R - .5, cy + p[1] * R - .5]; }) }, 1); });
    function score(c) {
      var v = [], i, s = 0;
      for (i = 8; i <= N; i++) { var x = Math.round(c.at[i][0]), y = Math.round(c.at[i][1]); if (x >= 0 && y >= 0 && x < W && y < H && !known[y * W + x]) v.push(c.ink[i]); }
      if (v.length < 4) return null; // nothing but other lines here
      v.sort(function (a, b) { return a - b; }); v = v.slice(0, Math.ceil(v.length * .7));
      for (i = 0; i < v.length; i++) s += v[i];
      return s / v.length;
    }
    function choose(two, typical) {
      var a = score(two[0]), b = score(two[1]);
      if (a === null) a = typical / 2; if (b === null) b = typical / 2;
      return { c: a >= b ? two[0] : two[1], d: a - b, top: Math.max(a, b) };
    }
    var bits = [], sure = [], level = ROOTS, from = 0;
    for (var lv = 0; lv < 3; lv++) {
      var pairs = level.map(function (o) { return look(o, lv); }), typical = 60, got = [];
      // go over the level a few times: every pass knows better which lines belong to the neighbours
      for (var pass = 0; pass < 4; pass++) {
        pairs.forEach(function (two, i) {
          if (got[i] && got[i].on) stamp(got[i].c, -1);
          var g = choose(two, typical); g.on = g.top > typical * .45; got[i] = g;
          if (g.on) stamp(g.c, 1);
        });
        var tops = got.map(function (g) { return g.top; }).sort(function (a, b) { return b - a; });
        typical = tops[Math.floor(tops.length * (lv ? .15 : .5))] || 60;
      }
      level = [];
      got.forEach(function (g, i) { bits.push((g.c.way === 1 ? 1 : 0) ^ MASK[from + i]); sure.push(g.on ? Math.abs(g.d) : 999); level = level.concat(g.c.kids); });
      from += got.length;
    }
    var res = Flake.decode(bits.join('')); if (res) return res;
    // one or two doubtful small curls: flip them and let the checksum judge
    var doubt = sure.map(function (_, i) { return i; }).slice(56).filter(function (i) { return sure[i] < 999; }).sort(function (a, b) { return sure[a] - sure[b]; }).slice(0, 8);
    for (var i = 0; i < doubt.length; i++) for (var j = i; j < doubt.length; j++) {
      var f = bits.slice(); f[doubt[i]] ^= 1; if (j !== i) f[doubt[j]] ^= 1;
      if ((res = Flake.decode(f.join('')))) return res;
    }
    return null;
  }

  return { MAX: MAX, HALF: HALF, base: base, cut: cut, read: read };
});
