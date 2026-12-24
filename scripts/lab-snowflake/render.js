// Tuning renders for /lab/snowflake/: grows crystals on the CPU model with fixed (T, S) or a scripted path and
// writes PNG contact sheets, to look at while setting params() in public/lab/snowflake/sim.js.
//   node scripts/lab-snowflake/render.js <out.png> grid             — a T × S grid (env TS, SS: comma lists)
//   node scripts/lab-snowflake/render.js <out.png> strip            — the 9 anchor blends, plate → fern
//   node scripts/lab-snowflake/render.js <out.png> path '<json>'... — one tile per path of [steps, T, S, turb?] segments
//   node scripts/lab-snowflake/render.js <out.png> raw '<json>'...  — raw parameter sets, one tile each
// env: N (lattice, 201), STEPS (4000), PX (tile size, 200)
var fs = require('fs'), zlib = require('zlib');
var F = require('../../public/lab/snowflake/sim.js');

function png(w, h, rgb) {
  var raw = Buffer.alloc((w * 3 + 1) * h);
  for (var y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  function crc(b) { var c, t = [], k, n; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (n = 0; n < b.length; n++) c = t[(c ^ b[n]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function chunk(type, data) { var l = Buffer.alloc(4); l.writeUInt32BE(data.length); var td = Buffer.concat([Buffer.from(type), data]); var c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); }
  var ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// draw the crystal of sim into a tile of size px at (ox, oy) of the sheet
function draw(sim, rgb, W, ox, oy, px) {
  var N = sim.N, m = N >> 1, sc = N / px * 0.92;
  for (var y = 0; y < px; y++) for (var x = 0; x < px; x++) {
    var X = (x - px / 2) * sc, Y = (y - px / 2) * sc;
    var r = Y / 0.8660254, q = X - r / 2;
    var i = Math.round(q) + m, j = Math.round(r) + m, o = ((oy + y) * W + ox + x) * 3;
    var v = [12, 22, 48];
    if (i > 0 && j > 0 && i < N && j < N) {
      var k = j * N + i;
      if (sim.a[k]) { var c = sim.c[k]; var t = Math.max(0, Math.min(1, (c - 0.4) / 1.2)); v = [150 + 100 * t, 190 + 60 * t, 235 + 20 * t]; }
      else if (sim.b[k] > 0) v = [12 + 60 * Math.min(1, sim.b[k]), 22 + 60 * Math.min(1, sim.b[k]), 48 + 80 * Math.min(1, sim.b[k])];
    }
    rgb[o] = v[0]; rgb[o + 1] = v[1]; rgb[o + 2] = v[2];
  }
}

// grow until the crystal nears the edge; a full path keeps going there, but only its melting / drying steps
function grow(pfun, N, maxSteps, seed, full) {
  var sim = new F.Sim(N, seed || 7), cap = N / 2 - 14;
  sim.reset(pfun(0).rho);
  for (var t = 0; t < maxSteps; t++) {
    var p = pfun(t);
    if (sim.radius >= cap) { if (!full) break; if (!p.erode) continue; }
    sim.step(p);
  }
  return sim;
}

var out = process.argv[2], mode = process.argv[3] || 'grid', N = +(process.env.N || 201), STEPS = +(process.env.STEPS || 4000);
var tiles = [], cols = 4;
if (mode === 'grid') {
  var Ts = (process.env.TS || '-2,-6,-12,-15,-19,-25').split(',').map(Number), Ss = (process.env.SS || '0.03,0.08,0.14,0.22').split(',').map(Number);
  Ss.forEach(function (S) { Ts.forEach(function (T) { tiles.push({ label: T + ' ' + S, f: function () { return F.params(T, S, 0); } }); }); });
  cols = Ts.length;
} else if (mode === 'strip') {
  for (var n = 0; n <= 8; n++) (function (br) { tiles.push({ label: 'br ' + br, f: function () { var p = F.anchored(br); p.sigma = 0; p.erode = 0; return p; } }); })(n / 8);
  cols = 9;
} else if (mode === 'path') {
  // each argument: a list of [steps, T, S] segments
  process.argv.slice(4).forEach(function (j) {
    var segs = JSON.parse(j);
    tiles.push({ label: j, f: function (t) { var s = 0; for (var i = 0; i < segs.length; i++) { s += segs[i][0]; if (t < s) return F.params(segs[i][1], segs[i][2], segs[i][3] || 0); } return F.params(segs[segs.length - 1][1], segs[segs.length - 1][2]); }, steps: segs.reduce(function (s, x) { return s + x[0]; }, 0) });
  });
} else if (mode === 'raw') {
  process.argv.slice(4).forEach(function (j) { var p = JSON.parse(j); p = Object.assign({ sigma: 0, erode: 0 }, p); tiles.push({ label: j, f: function () { return p; } }); });
}
if (mode === 'path' || mode === 'raw') cols = Math.min(4, tiles.length);
var px = +(process.env.PX || 200), rows = Math.ceil(tiles.length / cols), W = cols * px, H = rows * px;
var rgb = Buffer.alloc(W * H * 3);
tiles.forEach(function (tl, n) {
  var t0 = Date.now(), sim = grow(tl.f, N, tl.steps || STEPS, 7, !!tl.steps);
  console.log(tl.label, 'steps', sim.t, 'radius', sim.radius, (Date.now() - t0) + 'ms');
  draw(sim, rgb, W, (n % cols) * px, Math.floor(n / cols) * px, px);
});
fs.writeFileSync(out, png(W, H, rgb));
