// /lab/snow/ — a greeting cut into a paper snowflake. No DOM here: shared by the page and test/lab-snow.test.js.
//
// text → bits: Huffman code (one table per language, the shortest wins), END, CRC-16.
// bits → cuts: the sheet is folded into a 30° wedge; the wedge holds a triangular lattice of cuts,
//   read from the centre outwards: wide cut = 1, narrow slit = 0. Unfolding repeats the wedge 12 times,
//   so a reader of the picture has 12 copies of every bit to vote with.
// The outline (one of SHAPES) comes from a hash of the text, the lattice step from the length. Neither is stored:
//   the reader tries them all and the CRC tells which one is right.
// CHANGING the tables, SHAPES or the lattice breaks links and pictures people have already sent.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.Flake = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var MAX_CHARS = 50, K_MIN = 13, K_MAX = 46;
  var T30 = 1 / Math.sqrt(3), C30 = Math.sqrt(3) / 2;

  /* ---------- text ↔ bits ---------- */
  var COMMON = { ' ': 150, '.': 10, ',': 14, '!': 22, '?': 3, '-': 4, '—': 3, ':': 2, ')': 3, '(': 1, '\'': 2, '"': 1, '«': 1, '»': 1,
    '0': 4, '1': 2, '2': 6, '3': 1, '4': 1, '5': 1, '6': 1, '7': 4, '8': 2, '9': 1, '&': 1, '%': 1, '❤': 1, '️': 1 };
  var RU = 'о109е85а80и74н67т63с55р47л44в45к35м32д30п28у26я20ы19ь17г17з16б16ч14й12х10ж9ш7ю6ц5щ4э3ф3ъ1ё4';
  var EN = 'e127t91a82o75i70n67s63h61r60d43l40c28u28m24w24f22g20y20p19b15v10k8j2x2q1z1';
  var KA = 'ა150ი110ე90ს70რ60ბ50დ48ო47ლ45ნ45მ44ვ40უ38თ35გ30შ20ხ20კ18ტ14ც14ზ12ჩ10ყ10ფ9ქ12წ10ძ7ჯ4ღ6პ6ჭ3ჰ2ჟ1';
  var END = 'END', ESC = 'ESC', CAP = 'CAP';

  function weights(main, extra) {
    var w = {};
    main.replace(/(\D)(\d+)/g, function (_, c, n) { w[c] = +n * 10; });
    Object.keys(COMMON).forEach(function (c) { w[c] = COMMON[c] * 10; });
    if (extra) extra.replace(/(\D)(\d+)/g, function (_, c, n) { if (!w[c]) w[c] = Math.ceil(+n / 10); });
    w[END] = 250; w[CAP] = 350; w[ESC] = 15;
    return w;
  }
  function huffman(w) {
    // ties are broken by creation order, so every browser builds the same tree
    var id = 0, pool = Object.keys(w).sort().map(function (s) { return { s: s, w: w[s], id: id++ }; });
    while (pool.length > 1) {
      pool.sort(function (a, b) { return a.w - b.w || a.id - b.id; });
      var a = pool.shift(), b = pool.shift();
      pool.push({ w: a.w + b.w, id: id++, kids: [a, b] });
    }
    var codes = {};
    (function walk(n, c) { if (n.kids) { walk(n.kids[0], c + '0'); walk(n.kids[1], c + '1'); } else codes[n.s] = c; })(pool[0], '');
    return { tree: pool[0], codes: codes };
  }
  var TABLES = [huffman(weights(RU, EN)), huffman(weights(EN)), huffman(weights(KA, EN))];

  function num(n, len) { var s = n.toString(2); while (s.length < len) s = '0' + s; return s; }
  function crc16(bits) {
    var c = 0xFFFF;
    for (var i = 0; i < bits.length; i++) {
      var top = (c >> 15) & 1; c = (c << 1) & 0xFFFF;
      if (top !== +bits[i]) c ^= 0x1021;
    }
    return c;
  }
  function clean(text) { return String(text).normalize('NFC').replace(/\s+/g, ' ').trim(); }

  function encodeWith(table, t, chars, paper) {
    // CAP: the next letter is a capital; CAP CAP: all of them are, until another CAP
    // papers 0–3 share a byte with the table; 4 and up (4 = the letter ღ, letter.js; 5 = paw prints, paws.js) go after the unused table number 3
    var bits = paper > 3 ? '11' + num(paper - 4, 2) + num(t, 2) : num(t, 2) + num(paper, 2), spans = [], lock = false;
    function isCap(ch) { var low = ch.toLowerCase(); return low !== ch && low.toUpperCase() === ch && !!table.codes[low]; }
    function isSmall(ch) { return ch.toUpperCase() !== ch; }
    chars.forEach(function (ch, i) {
      var from = bits.length, low = ch.toLowerCase();
      if (lock && isSmall(ch)) { bits += table.codes[CAP]; lock = false; }
      if (!lock && isCap(ch)) {
        for (var j = i, run = 0; j < chars.length && !isSmall(chars[j]); j++) if (isCap(chars[j])) run++;
        bits += table.codes[CAP];
        if (run > 2) { bits += table.codes[CAP]; lock = true; }
      }
      if (isCap(ch)) bits += table.codes[low];
      else if (table.codes[ch]) bits += table.codes[ch];
      else bits += table.codes[ESC] + num(ch.codePointAt(0), 21);
      spans.push([from, bits.length]);
    });
    bits += table.codes[END];
    return { bits: bits + num(crc16(bits), 16), spans: spans };
  }
  // → { text, chars, paper, bits: '0101…', spans: [[from, to] of every character] }
  function encode(text, paper) {
    text = clean(text);
    var chars = Array.from(text), best = null;
    TABLES.forEach(function (tb, t) {
      var r = encodeWith(tb, t, chars, paper || 0);
      if (!best || r.bits.length < best.bits.length) best = r;
    });
    return { text: text, chars: chars, paper: paper || 0, bits: best.bits, spans: best.spans };
  }
  // bits may have a tail (padding); null when this is not a greeting
  function decode(bits) {
    var more = bits.slice(0, 2) === '11', i = more ? 6 : 4;
    var table = TABLES[parseInt(more ? bits.slice(4, 6) : bits.slice(0, 2), 2)], paper = parseInt(bits.slice(2, 4), 2) + (more ? 4 : 0);
    if (!table || paper > 5) return null;
    var out = '', cap = false, lock = false, n = 0;
    while (i < bits.length) {
      var node = table.tree;
      while (node.kids) { if (i >= bits.length) return null; node = node.kids[+bits[i++]]; }
      if (node.s === END) {
        if (cap || i + 16 > bits.length || !n) return null;
        return crc16(bits.slice(0, i)) === parseInt(bits.slice(i, i + 16), 2) ? { text: out, paper: paper } : null;
      }
      if (node.s === CAP) { if (lock) lock = false; else if (cap) { lock = true; cap = false; } else cap = true; continue; }
      var ch = node.s, esc = ch === ESC;
      if (esc) {
        var cp = parseInt(bits.slice(i, i + 21), 2); i += 21;
        if (i > bits.length || cp > 0x10FFFF || cp < 32 || (cp >= 0xD800 && cp < 0xE000)) return null;
        ch = String.fromCodePoint(cp);
      }
      out += !esc && (cap || lock) ? ch.toUpperCase() : ch; cap = false;
      if (++n > MAX_CHARS) return null;
    }
    return null;
  }

  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function toCode(msg) {
    return (msg.bits + '00000').slice(0, Math.ceil(msg.bits.length / 6) * 6).replace(/.{6}/g, function (s) { return B64[parseInt(s, 2)]; });
  }
  function fromCode(code) {
    if (!/^[\w-]{4,400}$/.test(code)) return null;
    return decode(Array.from(code).map(function (c) { return num(B64.indexOf(c), 6); }).join(''));
  }

  /* ---------- the wedge ----------
     x runs along a ray of the star, y across it; the wedge is 0 ≤ y ≤ x·tan30. Tip of the ray: (1, 0).
     edge: the outer cut from the ray to the middle line. holes: big cuts; on:'ray' / on:'mid' lie on a fold. */
  function mid(r) { return [r * C30, r / 2]; }
  var SHAPES = [
    { edge: [[1, 0], [.91, .085], [.865, .05], [.80, .05], [.80, .20], [.735, .165], [.70, .06], [.655, .06], [.66, .30], [.60, .265], mid(.60)],
      holes: [{ on: 'mid', pts: [mid(.50), [.37, .115], mid(.27)] }] },
    { edge: [[1, 0], [.93, .05], [.88, .03], [.83, .13], [.76, .10], [.72, .23], [.64, .19], [.60, .31], mid(.64)],
      holes: [{ on: 'ray', pts: [[.70, 0], [.60, .055], [.46, 0]] }, { on: 'mid', pts: [mid(.48), [.345, .14], mid(.30)] }] },
    { edge: [[1, 0], [.90, .12], [.82, .12], [.85, .035], [.75, .035], [.69, .27], [.62, .25], [.62, .13], mid(.46)],
      holes: [{ on: 'ray', pts: [[.62, 0], [.54, .07], [.40, 0]] }] },
    { edge: [[1, 0], [.955, .045], [.86, .045], [.82, .16], [.75, .16], [.75, .055], [.68, .055], [.62, .33], mid(.66)],
      holes: [{ on: 'mid', pts: [mid(.56), [.47, .17], [.36, .155], mid(.33)] }] },
    { edge: [[1, 0], [.88, .10], [.80, .06], [.78, .22], [.70, .22], [.66, .10], [.60, .10], [.56, .28], mid(.56)],
      holes: [{ on: 'ray', pts: [[.80, 0], [.74, .035], [.64, 0]] }, { on: 'mid', pts: [mid(.44), [.31, .11], mid(.22)] }] },
    { edge: [[1, 0], [.94, .07], [.90, .07], [.87, .03], [.81, .03], [.74, .24], [.68, .22], [.685, .12], [.60, .12], [.585, .30], mid(.60)],
      holes: [{ on: 'mid', pts: [mid(.50), [.40, .165], [.30, .10], mid(.24)] }] },
  ];

  function inside(p, poly) {
    var c = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var a = poly[i], b = poly[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function toChain(p, pts) { // distance² to an open polyline
    var best = 9;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], dx = pts[i][0] - a[0], dy = pts[i][1] - a[1];
      var t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy); t = t < 0 ? 0 : t > 1 ? 1 : t;
      var ex = a[0] + t * dx - p[0], ey = a[1] + t * dy - p[1];
      best = Math.min(best, ex * ex + ey * ey);
    }
    return best;
  }
  var cache = {};
  // places for cuts, from the centre outwards: [{ x, y, r }]
  function cells(shape, K) {
    var key = shape + ':' + K;
    if (cache[key]) return cache[key];
    var sh = SHAPES[shape], s = 1 / K, gap = .46 * s, gap2 = gap * gap, out = [];
    var outer = [[0, 0]].concat(sh.edge);
    for (var ring = 1; ring < K; ring++) for (var b = 0; b * 2 <= ring; b++) {
      var a = ring - b, x = s * (a + b / 2), y = s * b * C30;
      var p = [x, y + (b === 0 ? 1e-6 : a === b ? -1e-6 : 0)]; // off the fold line, or "inside" is a coin toss
      if (!inside(p, outer) || toChain([x, y], sh.edge) < gap2) continue;
      if (sh.holes.some(function (h) { return inside(p, h.pts) || toChain([x, y], h.pts) < gap2; })) continue;
      out.push({ x: x, y: y, r: Math.sqrt(x * x + y * y), fold: b === 0 ? 'ray' : a === b ? 'mid' : null });
    }
    return (cache[key] = out);
  }

  // message → the flake: { shape, K, cells, bits } or null when the text needs finer cuts than we can read back
  function cut(msg) {
    var h = crc16(msg.bits.slice(4, -16)), n = /* by the text alone: another paper keeps the shape */ SHAPES.length, i = 0, K, shape;
    while (i < n && cells((h + i) % n, K_MAX).length < msg.bits.length) i++; // a long text skips the shapes with less paper
    if (i === n) return null;
    shape = (h + i) % n;
    for (K = K_MIN; cells(shape, K).length < msg.bits.length; K++);
    var cs = cells(shape, K), bits = msg.bits, x = h || 1;
    while (bits.length < cs.length) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; bits += x & 1; } // the rest: noise, so that the lace is even
    return { shape: shape, K: K, cells: cs, bits: bits };
  }

  // wide and narrow cuts: half-length along the radius, half-width across, in lattice steps
  var CUT = { 1: [.40, .27], 0: [.17, .06] };

  /* ---------- outlines for drawing ----------
     unit coordinates, a ray pointing up, y down (canvas). */
  function place(p, i) { // i-th of the 12 copies: odd ones are mirrored
    var k = (i + 1) >> 1, y = i % 2 ? -p[1] : p[1], a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a);
    var x = p[0] * c - y * s, z = p[0] * s + y * c;
    return [z, -x];
  }
  function diamond(c, bit, s) {
    var ux = c.x / c.r, uy = c.y / c.r, l = CUT[bit][0] * s, w = CUT[bit][1] * s;
    return [[c.x + ux * l, c.y + uy * l], [c.x - uy * w, c.y + ux * w], [c.x - ux * l, c.y - uy * l], [c.x + uy * w, c.y - ux * w]];
  }
  function copies(fold) { return fold === 'ray' ? [0, 2, 4, 6, 8, 10] : fold === 'mid' ? [0, 2, 4, 6, 8, 10] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]; }
  function cutPolys(flake, i) {
    var c = flake.cells[i], d = diamond(c, flake.bits[i], 1 / flake.K);
    return copies(c.fold).map(function (n) { return d.map(function (p) { return place(p, n); }); });
  }
  // the sheet without the letters: first polygon is the outer edge, the others are the big holes
  function sheet(shape) {
    var sh = SHAPES[shape], edge = [], polys = [];
    for (var i = 0; i < 12; i++) { var e = i % 2 ? sh.edge.slice().reverse() : sh.edge; edge = edge.concat(e.map(function (p) { return place(p, i); })); }
    polys.push(edge);
    sh.holes.forEach(function (h) {
      for (var n = 0; n < 12; n += 2) {
        // copy n (even) meets its mirror image n-1 on the ray and n+1 on the middle line
        var other = h.on === 'ray' ? (n + 11) % 12 : n + 1;
        polys.push(h.pts.map(function (p) { return place(p, n); }).concat(h.pts.slice(1, -1).reverse().map(function (p) { return place(p, other); })));
      }
    });
    return polys;
  }

  /* ---------- reading a picture ----------
     img: { width, height, data: RGBA }. Light flake on a darker ground, upright, any size and place.
     Paper: a wide cut is dark. Beams (paper 3): a wide cut is a bright ray, and the light area is the glowing outline. */
  // light areas of a picture at several thresholds, biggest first; stops when use(box, lum, W, H, threshold) returns true
  function areas(img, use) {
    var W = img.width, H = img.height, N = W * H, lum = new Uint8Array(N), hist = new Float64Array(256), i;
    for (i = 0; i < N; i++) { var o = i * 4; lum[i] = (img.data[o] * 54 + img.data[o + 1] * 183 + img.data[o + 2] * 19) >> 8; hist[lum[i]]++; }
    var sum = 0, wB = 0, sB = 0, best = -1, otsu = 128;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB || wB === N) continue; sB += i * hist[i];
      var d = sB / wB - (sum - sB) / (N - wB), v = wB * (N - wB) * d * d;
      if (v > best) { best = v; otsu = i; }
    }
    return [otsu, 150, 180, 120].some(function (th) {
      return boxes(lum, W, H, th).some(function (b) { return use(b, lum, W, H, th); });
    });
  }
  function boxes(lum, W, H, th) { // connected light areas at least 120 px high
    var seen = new Uint8Array(W * H), stack = new Int32Array(W * H), found = [];
    for (var i = 0; i < seen.length; i++) {
      if (seen[i] || lum[i] <= th) continue;
      var top = 0, n = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; stack[top++] = i; seen[i] = 1;
      while (top) {
        var p = stack[--top], x = p % W, y = (p - x) / W; n++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && !seen[p - 1] && lum[p - 1] > th) { seen[p - 1] = 1; stack[top++] = p - 1; }
        if (x < W - 1 && !seen[p + 1] && lum[p + 1] > th) { seen[p + 1] = 1; stack[top++] = p + 1; }
        if (y > 0 && !seen[p - W] && lum[p - W] > th) { seen[p - W] = 1; stack[top++] = p - W; }
        if (y < H - 1 && !seen[p + W] && lum[p + W] > th) { seen[p + W] = 1; stack[top++] = p + W; }
      }
      if (y1 - y0 >= 119) found.push({ n: n, x0: x0, x1: x1, y0: y0, y1: y1 });
    }
    return found.sort(function (a, b) { return b.n - a.n; });
  }
  function read(img) {
    var res = null;
    areas(img, function (b, lum, W, H, th) {
      var w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1;
      if (Math.abs(w / h - C30) >= .03) return false; // the box of a flake has the proportions of a hexagon
      var at = { cx: (b.x0 + b.x1 + 1) / 2, cy: (b.y0 + b.y1 + 1) / 2 }, R = (h / 2 + w / 2 / C30) / 2;
      // paper tips lose a pixel or two to antialiasing, glowing ones gain some: try the radii around
      return [1.004, 1, 1.01, .995, .99, 1.018, .985, .98].some(function (k) { return (res = readFlake(lum, W, H, th, at, R * k)); });
    });
    return res;
  }
  var SAMPLES = [[0, 0], [.2, 0], [-.2, 0], [0, .12], [0, -.12], [.12, .08], [.12, -.08], [-.12, .08], [-.12, -.08]];
  function readFlake(lum, W, H, th, at, R) {
    function light(x, y) { // bilinear
      x -= .5; y -= .5; var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      if (xi < 0 || yi < 0 || xi >= W - 1 || yi >= H - 1) return 0;
      var q = yi * W + xi;
      return (lum[q] * (1 - fx) + lum[q + 1] * fx) * (1 - fy) + (lum[q + W] * (1 - fx) + lum[q + W + 1] * fx) * fy;
    }
    for (var shape = 0; shape < SHAPES.length; shape++) for (var K = K_MIN; K <= K_MAX; K++) {
      var cs = cells(shape, K), s = 1 / K, vals = [];
      for (var i = 0; i < cs.length; i++) {
        var c = cs[i], ux = c.x / c.r, uy = c.y / c.r, sum = 0, cp = copies(c.fold);
        for (var n = 0; n < cp.length; n++) for (var m = 0; m < SAMPLES.length; m++) {
          var l = SAMPLES[m][0] * s, w = SAMPLES[m][1] * s, q = place([c.x + ux * l - uy * w, c.y + uy * l + ux * w], cp[n]);
          sum += light(at.cx + q[0] * R, at.cy + q[1] * R);
        }
        vals.push(sum / cp.length / SAMPLES.length);
      }
      // split the two kinds of cuts halfway between their own averages
      var t = th;
      for (var it = 0; it < 6; it++) {
        var a = 0, an = 0, b = 0, bn = 0;
        vals.forEach(function (v) { if (v < t) { a += v; an++; } else { b += v; bn++; } });
        if (!an || !bn) break; t = (a / an + b / bn) / 2;
      }
      var dark = vals.map(function (v) { return v < t ? '1' : '0'; }).join('');
      var res = decode(dark) || decode(dark.replace(/./g, function (b) { return b === '1' ? '0' : '1'; }));
      if (res) return res;
    }
    return null;
  }

  return { MAX_CHARS: MAX_CHARS, K_MAX: K_MAX, SHAPES: SHAPES, encode: encode, decode: decode, toCode: toCode, fromCode: fromCode, clean: clean,
    cells: cells, cut: cut, cutPolys: cutPolys, sheet: sheet, areas: areas, read: read };
});
