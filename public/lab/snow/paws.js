// /lab/snow/ — the dog style: the greeting is a trail of paw prints on a round patch of snow. No DOM here, like flake.js.
//
// The text becomes bits in flake.js. One print = one bit, and it is in the stride: the paws go left, right, left at an even
// pace, but every print lands a little further along the way (1) or a little short of it (0).
// The trail winds inwards, as a dog circles before it lies down; the dog sleeps in the middle.
// The number of prints is stored nowhere: the reader tries them all and takes the one where prints fall on prints.
// CHANGING layout(), SHIFT, the shape of the print or MIN breaks the pictures people have already sent.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./flake')); else root.Paws = factory(root.Flake);
})(typeof self !== 'undefined' ? self : this, function (Flake) {
  var MIN = 64, MAX = 440, SHIFT = .17, INNER = .25, OUTER = .955;

  /* ---------- one print ----------
     the dog walks up (-y), the whole print with the claws is 1 high. A real one is a narrow oval: the toes are pressed
     together, the outer two stand behind the middle ones, the claws are mere points. Eggs: [x, y, rx, ry, turn] */
  var TOES = [[-.262, -.02, .078, .132, -.2], [-.103, -.215, .08, .142, .03], [.103, -.215, .08, .142, -.03], [.262, -.02, .078, .132, .2]];
  var CLAWS = [[-.302, -.2, .02, .042, -.1], [-.09, -.415, .02, .045, .08], [.09, -.415, .02, .045, -.08], [.302, -.2, .02, .042, .1]];
  function egg(e, n) { // narrower in front
    var c = Math.cos(e[4]), s = Math.sin(e[4]), pts = [];
    for (var i = 0; i < n; i++) { var a = i / n * 2 * Math.PI, y = Math.sin(a) * e[3], x = Math.cos(a) * e[2] * (1 + .2 * Math.sin(a)); pts.push([e[0] + x * c - y * s, e[1] + x * s + y * c]); }
    return pts;
  }
  var PAD = (function () { // the heel: a blunt triangle with three lobes at the back
    var half = [[0, .085, .075, .085, .1, .15, .15, .215], [.15, .215, .2, .27, .262, .33, .225, .4], [.225, .4, .19, .455, .125, .425, .085, .405], [.085, .405, .05, .39, .03, .4, 0, .4]], pts = [];
    half.forEach(function (b) {
      for (var i = 0; i < 6; i++) { var t = i / 6, u = 1 - t; pts.push([0, 1].map(function (k) { return u * u * u * b[k] + 3 * u * u * t * b[2 + k] + 3 * u * t * t * b[4 + k] + t * t * t * b[6 + k]; })); }
    });
    return pts.concat([[0, .4]], pts.slice(1).reverse().map(function (p) { return [-p[0], p[1]]; }));
  })();
  var PRINT = [PAD].concat(TOES.map(function (e) { return egg(e, 14); }), CLAWS.map(function (e) { return egg(e, 7); }));
  var FLOOR = PRINT.slice(0, 5).map(function (o) { // the bottom of every dent, smaller than its rim
    var c = o.reduce(function (a, p) { return [a[0] + p[0] / o.length, a[1] + p[1] / o.length]; }, [0, 0]);
    return o.map(function (p) { return [c[0] + (p[0] - c[0]) * .74, c[1] + (p[1] - c[1]) * .74]; });
  });
  // a dent in the snow, the light comes from the upper left: a lit far edge, the shaded wall, the paler bottom.
  // by: how far the layer is moved, in print sizes
  var LAYERS = [{ of: PRINT, by: [.035, .045], fill: '#ffffff' }, { of: PRINT, by: [0, 0], fill: '#5f7898' }, { of: FLOOR, by: [.016, .022], fill: '#8ea4c0' }];

  /* ---------- the trail ---------- unit coordinates: the patch of snow is a circle of radius 1, y down */
  function area(s) { var o = OUTER - 1.1 * s, i = INNER + 1.1 * s; return Math.PI * (o * o - i * i); }
  var layouts = {};
  function layout(n) { // both places for every one of n prints: [[short, far], …], a place is { x, y, a: turn, s: size }
    if (layouts[n]) return layouts[n];
    var s = .072, out = [];
    while (area(s) < n * 3.3 * 1.75 * s * s) s -= .0002;
    var ro = OUTER - 1.1 * s, ri = INNER + 1.1 * s, step = Math.max(1.75 * s, Math.min(2.1 * s, area(s) / n / (3.3 * s))), pitch = area(s) / n / step;
    function way(u) { // no dog walks along a pair of compasses
      var r = Math.sqrt(ro * ro - u / n * (ro * ro - ri * ri)), th = 2 * Math.PI * (ro - r) / pitch - 2.2;
      r += s * (.3 * Math.sin(3 * th + 1) + .25 * Math.sin(5.3 * th));
      return [Math.cos(th) * r, Math.sin(th) * r];
    }
    function place(i, u) {
      var p = way(u), a = way(u - .3), b = way(u + .3), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); dx /= l; dy /= l;
      var side = i % 2 ? 1 : -1, off = side * (.25 + .05 * Math.sin(i * 2.4)) * s; // left, right, left, almost in one line
      return { x: p[0] - dy * off, y: p[1] + dx * off, a: Math.atan2(dx, -dy) + side * .07 + .06 * Math.sin(i * 1.7), s: s };
    }
    for (var i = 0; i < n; i++) out.push([place(i, i + .5 - SHIFT), place(i, i + .5 + SHIFT)]);
    return (layouts[n] = out);
  }
  function put(p, q) { var c = Math.cos(p.a) * p.s, s = Math.sin(p.a) * p.s; return [p.x + q[0] * c - q[1] * s, p.y + q[0] * s + q[1] * c]; }

  // message → { prints, bits } or null when it needs smaller prints than we can read back
  function cut(msg) {
    var bits = msg.bits, n = Math.max(MIN, bits.length), x = 1, i;
    if (n > MAX) return null;
    for (i = 0; i < bits.length; i++) x = (x * 31 + +bits[i] + 7) >>> 0;
    x = x || 1;
    while (bits.length < n) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; bits += (x >>> 9) & 1; } // steps after the end of the greeting
    return { prints: layout(n).map(function (two, i) { return two[+bits[i]]; }), bits: bits };
  }
  // outlines of print i in one of the LAYERS, the shaded one by default: the heel, the toes, the claws
  function polys(trail, i, layer) {
    var p = trail.prints[i], l = LAYERS[layer === undefined ? 1 : layer];
    return l.of.map(function (o) { return o.map(function (q) { var z = put(p, q); return [z[0] + l.by[0] * p.s, z[1] + l.by[1] * p.s]; }); });
  }

  /* ---------- the sleeping dog ---------- SVG paths in a box from -100 to 100, painted in order.
     Curled up, seen from above, drawn in fur: short hairs that follow the body, darker away from the light. */
  var DOG_SIZE = .0023, DOG = (function () {
    var seed = 11, out = [], COAT = ['#6f4423', '#8d5a30', '#ab7443', '#c48f5b', '#d9ad7c', '#ecd0a8'], CREAM = ['#b99c7c', '#d3bb9c', '#e8d8c0', '#f4eadb', '#fbf5ea', '#fffdf8'];
    function rnd() { seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
    function f(v) { return Math.round(v * 10) / 10; }
    // n hairs; at() gives [x, y, direction, length, tone 0…1] or null
    function fur(n, w, tones, at) {
      var d = tones.map(function () { return ''; });
      for (var i = 0; i < n; i++) {
        var h = at(); if (!h) continue;
        var a = h[2] + (rnd() - .5) * .5, b = a + (rnd() - .5) * .7, l = h[3] * (.7 + .6 * rnd()), t = Math.max(0, Math.min(tones.length - 1, Math.floor((h[4] + (rnd() - .5) * .34) * tones.length)));
        d[t] += 'M' + f(h[0]) + ' ' + f(h[1]) + 'q' + f(Math.cos(a) * l / 2) + ' ' + f(Math.sin(a) * l / 2) + ' ' + f((Math.cos(a) + Math.cos(b)) * l / 2) + ' ' + f((Math.sin(a) + Math.sin(b)) * l / 2);
      }
      d.forEach(function (p, k) { if (p) out.push({ d: p, stroke: tones[k], w: w }); });
    }
    function shape(d, fill) { out.push({ d: d, fill: fill }); }
    function line(d, stroke, w) { out.push({ d: d, stroke: stroke, w: w }); }
    // the back, a ring of fur around the hollow where the head lies
    shape('M-74 -8C-70 -52 -36 -80 6 -78C52 -76 84 -42 82 2C80 48 46 80 2 79C-44 78 -78 40 -74 -8Z', COAT[2]);
    fur(1500, 1.7, COAT, function () {
      var a = rnd() * 2 * Math.PI, r = 79 * Math.sqrt(.06 + .94 * rnd()), x = 4 + Math.cos(a) * r, y = Math.sin(a) * r, k = r / 79;
      return [x, y, a + Math.PI / 2 + .25, 12, .62 - .3 * (Math.cos(a) * .55 + Math.sin(a) * .83) * k - (k < .5 ? .3 * (.5 - k) * 2 : 0) - (k > .88 ? .12 : 0)];
    });
    // the haunch and the tail, which comes round to the nose
    line('M24 34C42 22 58 24 70 38', COAT[0], 2.2);
    fur(520, 1.6, COAT, function () {
      var u = rnd(), a = .1 + u * 2.35, v = rnd() * 2 - 1, wide = 15 * Math.sin(Math.PI * (.16 + .8 * u)) + 2, r = 66 + v * wide;
      return [4 + Math.cos(a) * r, 2 + Math.sin(a) * r, a + Math.PI / 2 + v * .25, 13, .74 - .38 * Math.abs(v + .25) + .22 * u * u - (v < -.8 ? .3 : 0)];
    });
    fur(110, 1.5, CREAM, function () { var u = rnd(), v = rnd() * 2 - 1, a = 2.12 + u * .42, r = 66 + v * 9 * (1 - u * .7); return [4 + Math.cos(a) * r, 2 + Math.sin(a) * r, a + Math.PI / 2, 11, .7 - .3 * Math.abs(v)]; });
    // the head: from the nose at (-52, 46) back to the nape
    shape('M-60 42C-66 26 -66 4 -52 -14C-38 -30 -10 -32 4 -16C18 2 8 24 -10 34C-22 41 -32 54 -46 58C-56 59 -60 52 -60 42Z', COAT[0]);
    shape('M-59 40C-64 25 -64 4 -51 -13C-38 -28 -11 -30 2 -15C15 2 6 22 -12 32C-24 39 -33 52 -46 56C-55 57 -58 50 -59 40Z', COAT[3]);
    fur(620, 1.4, COAT, function () {
      var a = rnd() * 2 * Math.PI, r = Math.sqrt(rnd()), x = -27 + Math.cos(a) * r * 30, y = 2 + Math.sin(a) * r * 27, dx = x + 52, dy = y - 50;
      return [x, y, Math.atan2(dy, dx), 8, .74 - .16 * r * (Math.cos(a) * .5 + Math.sin(a) * .4) - (r > .85 ? .12 : 0)];
    });
    fur(260, 1.3, CREAM, function () { // the muzzle and the blaze
      var u = rnd(), v = rnd() * 2 - 1, wide = 11 - 8.5 * u, x = -51 + 26 * u + v * wide * .87, y = 47 - 46 * u + v * wide * .5;
      return [x, y, -1.06 + v * .5, 6, .86 - .3 * Math.abs(v)];
    });
    shape('M-57 47C-56 42 -47 43 -47 48C-47 53 -52 55 -55 53C-57 51 -58 49 -57 47Z', '#33241f');
    line('M-56 20C-53 24 -48 24 -45 20M-26 31C-22 33 -17 31 -15 27', '#3d2718', 2.2);
    // the ears
    shape('M-52 -12C-66 -16 -76 -4 -76 14C-66 16 -54 6 -49 -5Z', COAT[1]);
    shape('M-6 -23C10 -34 28 -24 32 -6C20 2 6 0 -2 -11Z', COAT[1]);
    fur(110, 1.3, COAT, function () { var u = rnd(), v = rnd() * 2 - 1, w = 8 * Math.sin(Math.PI * (.2 + .7 * u)); return [-52 - 20 * u + v * w * .7, -10 + 19 * u - v * w * .6, 2.35, 7, .26 + .2 * (1 - Math.abs(v))]; });
    fur(130, 1.3, COAT, function () { var u = rnd(), v = rnd() * 2 - 1, w = 9 * Math.sin(Math.PI * (.2 + .7 * u)); return [-2 + 28 * u - v * w * .4, -17 + 9 * u + v * w * .8, .35, 7, .26 + .2 * (1 - Math.abs(v))]; });
    shape('M12 -19L20 -17.5L18.6 -9L10.8 -10.4Z', '#f2c230'); // the clip in the ear
    return out;
  })();

  /* ---------- reading a picture ---------- */
  // spots that are dark when a print is there
  var FEW = [[0, .27]].concat(TOES.map(function (t) { return [t[0], t[1]]; }));
  var MANY = [[0, .16], [0, .3], [-.12, .32], [.12, .32]].concat(TOES.map(function (t) { return [t[0], t[1] - .06]; }), TOES.map(function (t) { return [t[0], t[1] + .06]; }));
  function read(img) {
    var found = null;
    Flake.areas(img, function (box, lum, W, H) {
      var w = box.x1 - box.x0 + 1, h = box.y1 - box.y0 + 1;
      if (h < 240 || Math.abs(w / h - 1) > .015 || box.n < w * h * .35 || box.n > w * h * .8) return false; // a disc with holes in it
      found = readAt(lum, W, H, (box.x0 + box.x1 + 1) / 2, (box.y0 + box.y1 + 1) / 2, (w + h) / 4);
      return !!found;
    });
    return found;
  }
  function readAt(lum, W, H, cx, cy, R) {
    function light(x, y) {
      x -= .5; y -= .5; var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, i = yi * W + xi;
      if (xi < 0 || yi < 0 || xi >= W - 1 || yi >= H - 1) return 0;
      return (lum[i] * (1 - fx) + lum[i + 1] * fx) * (1 - fy) + (lum[i + W] * (1 - fx) + lum[i + W + 1] * fx) * fy;
    }
    var k = 1, ox = 0, oy = 0;
    function see(p, x, y) { var q = put(p, [x, y]); return light(cx + ox + q[0] * R * k, cy + oy + q[1] * R * k); }
    function ink(p, spots) { for (var i = 0, v = 0; i < spots.length; i++) v += see(p, spots[i][0], spots[i][1]); return v / spots.length; }
    // how well n prints match the picture: the light under the better place of every print; the worst quarter counts
    function match(n) {
      var v = layout(n).map(function (two) { return Math.min(ink(two[0], FEW), ink(two[1], FEW)); }).sort(function (a, b) { return b - a; });
      for (var i = 0, s = 0, m = Math.ceil(n / 4); i < m; i++) s += v[i];
      return s / m;
    }
    var best = [], n;
    for (n = MIN; n <= MAX; n++) best.push([match(n), n]);
    var blank = best.reduce(function (a, b) { return Math.max(a, b[0]); }, 0);
    best = best.sort(function (a, b) { return a[0] - b[0]; }).slice(0, 3).filter(function (b) { return b[0] < blank * .92; });
    for (var b = 0; b < best.length; b++) {
      n = best[b][1]; k = 1; ox = oy = 0;
      var res = decode(n); if (res) return res;
      // the edge of the snow is known to a pixel or so: look around
      [1, .995, 1.005, .99, 1.01].some(function (kk) { return [0, -.7, .7].some(function (x) { return [0, -.7, .7].some(function (y) {
        k = kk; ox = x; oy = y; return (res = decode(n));
      }); }); });
      if (res) return res;
      k = 1; ox = oy = 0; res = decode(n, true); if (res) return res;
    }
    return null;

    function decode(n, guess) {
      var lead = layout(n).map(function (two) { return ink(two[0], MANY) - ink(two[1], MANY); }); // > 0: it is darker further along
      var bits = lead.map(function (v) { return v > 0 ? '1' : '0'; }), res = Flake.decode(bits.join('')); if (res || !guess) return res;
      // one or two doubtful prints: flip them and let the checksum judge
      var doubt = lead.map(function (_, i) { return i; }).sort(function (a, b) { return Math.abs(lead[a]) - Math.abs(lead[b]); }).slice(0, 8);
      for (var i = 0; i < doubt.length; i++) for (var j = i; j < doubt.length; j++) {
        var f = bits.slice(); f[doubt[i]] = f[doubt[i]] === '1' ? '0' : '1'; if (j !== i) f[doubt[j]] = f[doubt[j]] === '1' ? '0' : '1';
        if ((res = Flake.decode(f.join('')))) return res;
      }
      return null;
    }
  }

  return { LAYERS: LAYERS, MIN: MIN, MAX: MAX, DOG: DOG, DOG_SIZE: DOG_SIZE, layout: layout, cut: cut, polys: polys, read: read };
});
