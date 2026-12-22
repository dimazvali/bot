// /lab/ssimulator/ — «Ссимулятор»: a very drunk man, a urinal, and the phone's tilt to aim with.
// Pixel art from a tiny software rasteriser: the scene is drawn into a W×H buffer (H = 216) and the
// canvas is stretched with image-rendering: pixelated. Room and urinal are a fixed camera's view, so
// they are baked once (bg); stains and puddles are painted into a copy of it (bgD) and stay there.
// World: metres, y up, z towards the wall; the man's feet stand around the origin, the wall is at z = WALL_Z.
// Works only where DeviceOrientationEvent fires (phones, tablets). ?demo plays without sensors (an
// autopilot aims) and ?demo&clean hides the interface: both are for screenshots, not linked anywhere.
(function () {
  'use strict';
  var I18N = window.SSIM_I18N;
  var $ = function (s) { return document.querySelector(s); };
  var Q = new URLSearchParams(location.search);
  var DEMO = Q.has('demo'), CLEAN = Q.has('clean');

  // ---------- language ----------
  var lang = (function () {
    var q = Q.get('lang');
    if (I18N[q]) { try { localStorage.setItem('lab-lang', q); } catch (e) {} return q; }
    try { var s = localStorage.getItem('lab-lang'); if (I18N[s]) return s; } catch (e) {}
    return I18N[document.documentElement.lang] ? document.documentElement.lang : 'ru';
  })();
  function t(k) { return I18N[lang][k]; }
  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach(function (el) { var v = t(el.dataset.t); if (typeof v === 'string') el.textContent = v; });
    document.querySelectorAll('[data-ta]').forEach(function (el) { el.setAttribute('aria-label', t(el.dataset.ta)); });
    document.querySelectorAll('#langs button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.l === lang)); });
    document.querySelectorAll('#levels button').forEach(function (b) { b.textContent = t('levels')[+b.dataset.lv]; });
    document.title = t('title');
    showBest();
    if (G.state === 'result') fillResult();
  }
  $('#langs').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    lang = b.dataset.l;
    try { localStorage.setItem('lab-lang', lang); } catch (e2) {}
    var u = new URL(location.href); u.searchParams.set('lang', lang); history.replaceState(null, '', u);
    applyLang();
  });

  // ---------- colours and the pixel buffer ----------
  function C(h) { var n = parseInt(h.slice(1), 16); return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0; }
  function ramp(a) { return a.map(C); }
  function mix(c1, c2, a) {
    var r = (c1 & 255) + ((c2 & 255) - (c1 & 255)) * a, g = ((c1 >> 8) & 255) + (((c2 >> 8) & 255) - ((c1 >> 8) & 255)) * a,
      b = ((c1 >> 16) & 255) + (((c2 >> 16) & 255) - ((c1 >> 16) & 255)) * a;
    return ((255 << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
  }
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(function (v) { return (v + 0.5) / 16; });
  function bay(x, y) { return BAYER[((y & 3) << 2) | (x & 3)]; }
  // light 0..1 → a ramp entry, dithered between neighbours
  function lit(r, I, x, y) { var i = Math.floor(I * (r.length - 1) + bay(x, y)); return r[i < 0 ? 0 : i >= r.length ? r.length - 1 : i]; }

  var PAL = {
    tile: ramp(['#2b423c', '#43625a', '#5f8679', '#83aa9b', '#a8c8ba']),
    grout: ramp(['#1c2926', '#283a35', '#374e48', '#48645c', '#5a786f']),
    plaster: ramp(['#24291f', '#353b2f', '#474e40', '#5b6352', '#707864']),
    floorA: ramp(['#1b1a18', '#282623', '#363330', '#46423d', '#57524b']),
    floorB: ramp(['#261b18', '#372823', '#49342d', '#5b4239', '#6d5146']),
    part: ramp(['#261212', '#391b1a', '#512624', '#6a322f', '#82403b']),
    ceil: ramp(['#0f1211', '#161a19', '#1e2322', '#272d2b', '#303735']),
    uri: ramp(['#7b8684', '#a1aba9', '#c3cbc9', '#dee4e1', '#f4f7f4']),
    cav: ramp(['#2b3838', '#3f504f', '#566a68', '#6f8482', '#8aa09d']),
    chrome: ramp(['#4b5354', '#7b8587', '#a8b2b4', '#d3dbdc', '#ffffff']),
    plasterUnder: ramp(['#3a3a30', '#545447', '#6f6f5f', '#8b8a77', '#a8a690']),
    accent: ramp(['#122b28', '#1b3f3a', '#265750', '#357168', '#4a8e83']),
    pipe: ramp(['#1e2321', '#2f3632', '#434c46', '#5b665f', '#7a867e']),
    jacket: ramp(['#1a120e', '#291c16', '#3a2820', '#54392b', '#77543f']),
    denim: ramp(['#152238', '#1f3352', '#2c4770', '#3e5f94', '#587fb8']),
    skin: ramp(['#7d4f36', '#a8714f', '#cf966f', '#e8b590']),
    hair: ramp(['#150e0a', '#241812', '#36251b', '#4c3628']),
    bottle: ramp(['#0c1f12', '#143421', '#1f4d31', '#2f6b45', '#8fc7a0']),
  };
  var COL = {
    out: C('#0b0f0e'), pee: C('#f3d34a'), peeL: C('#fff6a8'), peeD: C('#c9ab2a'), puddle: C('#b9a23b'), stain: C('#c7b24c'),
    water: C('#86aeab'), cake: C('#3d8de0'), cakeL: C('#86c6ff'), red: C('#c8372a'), white: C('#ecefe9'), ink: C('#1a1f1e'),
    sticker: C('#d76b9a'), stickerD: C('#8f3c63'), shadow: C('#000000'),
    jk: C('#3b2a22'), jkD: C('#291c17'), jkH: C('#634936'), jn: C('#2f4a73'), jnD: C('#213553'), jnH: C('#4a6b9e'),
    sk: C('#d49a74'), skD: C('#a5704d'), hr: C('#2a1c15'), hrH: C('#4b3428'), sh: C('#161616'), shH: C('#444444'),
  };

  var cv = $('#screen'), ctx = cv.getContext('2d');
  var H = 270, W = 125, F = 270;
  var img, px, bg, bgD, uMask, man, target;

  function pset(x, y, c) { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return; target[y * W + x] = c; }
  function pmix(x, y, c, a) { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return; var i = y * W + x; target[i] = mix(target[i], c, a); }
  function hspan(y, x0, x1, c) {
    if (y < 0 || y >= H) return;
    if (x0 < 0) x0 = 0; if (x1 > W - 1) x1 = W - 1; if (x1 < x0) return;
    var o = y * W;
    if (typeof c === 'number') target.fill(c, o + x0, o + x1 + 1);
    else for (var x = x0; x <= x1; x++) target[o + x] = c(x, y, target[o + x]);
  }
  var XS = [];
  function poly(p, c) {
    var n = p.length >> 1, y0 = Infinity, y1 = -Infinity, i;
    for (i = 0; i < n; i++) { if (p[2 * i + 1] < y0) y0 = p[2 * i + 1]; if (p[2 * i + 1] > y1) y1 = p[2 * i + 1]; }
    var ys = Math.max(0, Math.ceil(y0 - 0.5)), ye = Math.min(H - 1, Math.floor(y1 - 0.5));
    for (var y = ys; y <= ye; y++) {
      var sy = y + 0.5; XS.length = 0;
      for (i = 0; i < n; i++) {
        var j = (i + 1) % n, ay = p[2 * i + 1], by = p[2 * j + 1];
        if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) XS.push(p[2 * i] + (sy - ay) / (by - ay) * (p[2 * j] - p[2 * i]));
      }
      XS.sort(function (a, b) { return a - b; });
      for (var k = 0; k + 1 < XS.length; k += 2) hspan(y, Math.ceil(XS[k] - 0.5), Math.floor(XS[k + 1] - 0.5), c);
    }
  }
  function ellipse(cx, cy, rx, ry, c) {
    if (rx < 0.5) rx = 0.5; if (ry < 0.5) ry = 0.5;
    for (var y = Math.ceil(cy - ry - 0.5); y <= Math.floor(cy + ry - 0.5); y++) {
      var dy = (y + 0.5 - cy) / ry, w = rx * Math.sqrt(Math.max(0, 1 - dy * dy));
      hspan(y, Math.ceil(cx - w - 0.5), Math.floor(cx + w - 0.5), c);
    }
  }
  function line(x0, y0, x1, y1, c) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy, n = 0;
    while (n++ < 400) {
      pset(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function hull(pts) { // pts: [[x,y],...] → flat polygon of the convex hull
    pts = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    function cr(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
    var lo = [], up = [], i;
    for (i = 0; i < pts.length; i++) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop(); lo.push(pts[i]); }
    for (i = pts.length - 1; i >= 0; i--) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop(); up.push(pts[i]); }
    var h = lo.slice(0, -1).concat(up.slice(0, -1)), out = [];
    h.forEach(function (p) { out.push(p[0], p[1]); });
    return out;
  }
  function inPoly(x, y, p) { // p: [[x,y],...]
    var ins = false;
    for (var i = 0, j = p.length - 1; i < p.length; j = i++) {
      if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) ins = !ins;
    }
    return ins;
  }

  // ---------- camera: low, behind the man and a little to his right, looking up at the urinal ----------
  var CAM = [0.2, 0.06, -2.1], LOOK = [0.0, 0.95, 0.6];
  var cf, crt, cup;
  function norm(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function setupCam() {
    cf = norm([LOOK[0] - CAM[0], LOOK[1] - CAM[1], LOOK[2] - CAM[2]]);
    crt = norm(cross([0, 1, 0], cf));
    cup = cross(cf, crt);
  }
  function proj(x, y, z) {
    var dx = x - CAM[0], dy = y - CAM[1], dz = z - CAM[2];
    var zc = dx * cf[0] + dy * cf[1] + dz * cf[2];
    if (zc < 0.05) return null;
    return [W / 2 + F * (dx * crt[0] + dy * crt[1] + dz * crt[2]) / zc, H / 2 - F * (dx * cup[0] + dy * cup[1] + dz * cup[2]) / zc, zc];
  }

  // ---------- the room ----------
  var WALL_Z = 0.7, CEIL = 2.6, TILE_TOP = 1.56, LAMP = [0.0, 2.2, 0.45];
  // urinal: outer and opening contours in x–y; the front lip leans out more at the bottom
  var URI_OUT = [[-0.17, 1.08], [0.17, 1.08], [0.195, 1.0], [0.195, 0.72], [0.165, 0.53], [0.1, 0.44], [0, 0.415], [-0.1, 0.44], [-0.165, 0.53], [-0.195, 0.72], [-0.195, 1.0]];
  var URI_IN = [[-0.125, 0.985], [0.125, 0.985], [0.15, 0.9], [0.15, 0.69], [0.122, 0.565], [0.07, 0.505], [0, 0.49], [-0.07, 0.505], [-0.122, 0.565], [-0.15, 0.69], [-0.15, 0.9]];
  function zf(y) { var k = (1.08 - y) / 0.665; k = k < 0 ? 0 : k > 1 ? 1 : k; return 0.56 - k * 0.11; } // 0.56 at the top, 0.45 at the bottom lip

  var GLOW = [0.0, 2.36, 0.66]; // a fluorescent tube on the wall above the urinal
  function light(px_, py, pz, nx, ny, nz) {
    var lx = LAMP[0] - px_, ly = LAMP[1] - py, lz = LAMP[2] - pz, d2 = lx * lx + ly * ly + lz * lz, d = Math.sqrt(d2);
    var dot = (lx * nx + ly * ny + lz * nz) / d;
    return Math.min(1, 0.16 + 1.25 * Math.max(0, dot) / (1 + 0.32 * d2));
  }
  function hash(a, b) { var h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); }
  function vnoise(x, y) {
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  var NEIGH = [-0.8, 0.8]; // the urinals either side of ours

  function wallColor(hx, hy, hz, sx, sy) {
    var I = light(hx, hy, hz, 0, 0, -1), c;
    var gd = Math.hypot((hx - GLOW[0]) / 0.75, (hy - GLOW[1]) / 0.32);
    I += 0.55 * Math.exp(-gd * gd); // the tube's halo
    if (I > 1) I = 1;
    if (hy > TILE_TOP + 0.03) { // painted plaster, peeling
      var n = vnoise(hx * 11 + 30, hy * 11) * 0.7 + vnoise(hx * 31, hy * 31) * 0.3, n2 = vnoise(hx * 23, hy * 23 + 9);
      if (n > 0.74) c = lit(PAL.plasterUnder, I * (0.85 + 0.15 * n2), sx, sy);
      else if (n > 0.715) c = lit(PAL.plaster, I * 0.6, sx, sy);
      else c = lit(PAL.plaster, I * (0.86 + 0.14 * n2) - (hy > 2.4 ? 0.12 : 0), sx, sy);
      return c;
    }
    if (hy > TILE_TOP) return lit(PAL.tile, Math.min(1, I + 0.2), sx, sy); // the cap row
    var u = hx / 0.15 + 50, v = hy / 0.15, iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
    I *= 1 - 0.4 * Math.max(0, 0.3 - hy) / 0.3; // darker at the floor
    var grime = Math.max(0, 0.5 - hy) * 0.8;
    if (fu < 0.07 || fv < 0.07) return lit(PAL.grout, I * (1 - grime), sx, sy);
    var hsh = hash(iu, iv), r = PAL.tile;
    if (iv === 8) r = PAL.accent; // a border row
    if (iv === 0) r = PAL.accent;
    var Ik = I * (0.9 + 0.18 * hsh) - grime * 0.25 * vnoise(hx * 30, hy * 30);
    if (fv > 0.86) Ik += 0.12; // each tile catches the light on its upper edge
    if (hsh > 0.9 && Math.abs(fu - fv * 0.8 - 0.1) < 0.035) return lit(PAL.grout, I * 0.8, sx, sy); // a crack
    if (hsh < 0.06 && fu > 0.7 && fv < 0.3) return lit(PAL.grout, I * 0.6, sx, sy); // a chipped corner
    return lit(r, Ik, sx, sy);
  }


  // ---------- hand-drawn art (art/, see scripts/lab-ssimulator/ART_BRIEF.md) over the same geometry ----------
  // room.png and urinals.png are 532×270 plates whose column 266 is the camera axis. The man comes in parts:
  // each is put with its pivot on a joint and turned by how much its bone has turned from the neutral pose.
  // Until the files load (or with ?procedural) the scene is drawn from primitives, as before.
  var ART = null, PLATE_W = 532;
  var JOINTS = { feet: [0, 0, 0], ankleL: [-0.23, 0.1, 0], ankleR: [0.23, 0.1, 0], kneeL: [-0.18, 0.47, 0.05], kneeR: [0.18, 0.47, 0.05], hipL: [-0.1, 0.86, 0], hipR: [0.1, 0.86, 0],
    groin: [0, 0.87, 0.19], waist: [0, 0.9, -0.08], shoulderL: [-0.215, 1.42, -0.01], shoulderR: [0.225, 1.41, -0.01], elbowL: [-0.28, 1.12, 0], elbowR: [0.3, 1.07, 0.02], handL: [-0.3, 0.9, 0.02],
    neck: [0, 1.45, 0], head: [0, 1.635, 0.06] };
  var ART_NAMES = ['room', 'urinals', 'man-bottle', 'man-armL', 'man-legL', 'man-legR', 'man-shoeL', 'man-shoeR', 'man-shoeL-wet', 'man-shoeR-wet', 'man-seat', 'man-torso', 'man-armR', 'man-head'];
  function loadArt() {
    if (Q.has('procedural') || !window.fetch) return;
    fetch('art/parts.json').then(function (r) { return r.json(); }).then(function (parts) {
      return Promise.all(ART_NAMES.map(function (n) {
        return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res([n, im]); }; im.onerror = rej; im.src = 'art/' + n + '.png?v=1'; });
      })).then(function (list) {
        var a = { parts: parts, img: {} };
        list.forEach(function (it) {
          var c = document.createElement('canvas'); c.width = it[1].width; c.height = it[1].height;
          var x = c.getContext('2d'); x.drawImage(it[1], 0, 0);
          a.img[it[0]] = { w: c.width, h: c.height, px: new Uint32Array(x.getImageData(0, 0, c.width, c.height).data.buffer) };
        });
        ART = a; neutral = null; rebake();
      });
    }).catch(function () {});
  }
  function bakePlates() {
    var room = ART.img.room, uri = ART.img.urinals, off = PLATE_W / 2 - W / 2, i = 0;
    var L = new Uint32Array(W * H);
    uMask = new Uint8Array(W * H);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++, i++) {
      var X = x + off, Xc = X < 0 ? 0 : X >= room.w ? room.w - 1 : X; // wider than the plate: repeat its edge
      bg[i] = room.px[y * room.w + Xc];
      if (X >= 0 && X < uri.w) { var v = uri.px[y * uri.w + X]; if (v >>> 24) L[i] = v; }
    }
    bgRoom = bg.slice();
    for (i = 0; i < W * H; i++) if (L[i]) { bg[i] = L[i]; uMask[i] = 1; }
    uriLayer = L;
  }
  // a sprite onto the man layer, pivot on (dx, dy), turned by ang (radians, screen space), nearest neighbour
  function blitRot(sp, pv, dx, dy, ang) {
    var tx = Math.round(dx - pv[0]), ty = Math.round(dy - pv[1]), ox = tx + pv[0], oy = ty + pv[1], x, y, v;
    if (Math.abs(ang) < 0.015) {
      for (y = 0; y < sp.h; y++) for (x = 0; x < sp.w; x++) {
        v = sp.px[y * sp.w + x]; if (!(v >>> 24)) continue;
        var X = tx + x, Y = ty + y; if (X >= 0 && Y >= 0 && X < W && Y < H) man[Y * W + X] = v;
      }
      return;
    }
    var c = Math.cos(ang), s = Math.sin(ang), r = Math.ceil(Math.hypot(Math.max(pv[0], sp.w - pv[0]), Math.max(pv[1], sp.h - pv[1]))) + 1;
    for (y = -r; y <= r; y++) for (x = -r; x <= r; x++) {
      var DX = ox + x, DY = oy + y; if (DX < 0 || DY < 0 || DX >= W || DY >= H) continue;
      var fx = x + 0.5, fy = y + 0.5, sx = Math.floor(c * fx + s * fy + pv[0]), sy = Math.floor(-s * fx + c * fy + pv[1]);
      if (sx < 0 || sy < 0 || sx >= sp.w || sy >= sp.h) continue;
      v = sp.px[sy * sp.w + sx]; if (v >>> 24) man[DY * W + DX] = v;
    }
  }
  // each part: [file, joint point, far end of its bone] in body coordinates; the bone's turn turns the sprite
  function artBones(sw, shk) {
    var J = JOINTS, hand = [J.handL[0] + sw, J.handL[1], J.handL[2]];
    return [
      ['man-bottle', hand, [-0.31 + sw * 1.6, 0.52, 0.03]],
      ['man-armL', J.shoulderL, hand],
      ['man-legL', J.hipL, J.ankleL],
      ['man-legR', J.hipR, J.ankleR],
      ['man-shoeL', J.ankleL, null],
      ['man-shoeR', J.ankleR, null],
      ['man-seat', J.waist, [0, 0.75, -0.05]],
      ['man-torso', J.waist, J.neck],
      ['man-armR', J.shoulderR, [J.elbowR[0], J.elbowR[1] + shk, J.elbowR[2]]],
      ['man-head', J.neck, J.head],
    ];
  }
  function boneAngle(a, b) {
    var p = P(a[0], a[1], a[2]); if (!p) return null; p = p.slice();
    if (!b) return [p[0], p[1], 0];
    var q = P(b[0], b[1], b[2]); if (!q) return null;
    return [p[0], p[1], Math.atan2(q[1] - p[1], q[0] - p[0])];
  }
  var neutral = null;
  function neutralAngles() { // the pose the parts were drawn in: no sway, the slight forward lean
    var keep = {}; for (var k in S) keep[k] = S[k];
    S.roll = 0; S.pitch = 0.07; S.yaw = 0; S.sx = 0;
    neutral = artBones(0, 0).map(function (b) { var r = boneAngle(b[1], b[2]); return r ? r[2] : 0; });
    for (k in keep) S[k] = keep[k];
  }
  function drawManArt() {
    if (!neutral) neutralAngles();
    var sw = Math.sin(G.t * 1.7) * 0.03 + S.roll * 0.4, shk = S.shake * Math.sin(G.t * 40) * 0.03, wet = G.wet > 0;
    artBones(sw, shk).forEach(function (b, i) {
      var r = boneAngle(b[1], b[2]); if (!r) return;
      var name = b[0], img = ART.img[wet && /shoe/.test(name) ? name + '-wet' : name], part = ART.parts[name + '.png'];
      if (img && part) blitRot(img, part.pivot, r[0], r[1], b[2] ? r[2] - neutral[i] : 0);
    });
  }

  function bakeRoom() {
    if (ART) { bakePlates(); makeVignette(); target = px; return; }
    target = bg;
    for (var sy = 0; sy < H; sy++) {
      for (var sx = 0; sx < W; sx++) {
        var a = (sx + 0.5 - W / 2) / F, b = -(sy + 0.5 - H / 2) / F;
        var dx = cf[0] + crt[0] * a + cup[0] * b, dy = cf[1] + crt[1] * a + cup[1] * b, dz = cf[2] + crt[2] * a + cup[2] * b;
        var best = Infinity, kind = 0, tt, hx, hy, hz;
        if (dz > 0) { tt = (WALL_Z - CAM[2]) / dz; if (tt < best) { best = tt; kind = 1; } }
        if (dy < 0) { tt = -CAM[1] / dy; if (tt < best) { best = tt; kind = 2; } }
        if (dy > 0) { tt = (CEIL - CAM[1]) / dy; if (tt < best) { best = tt; kind = 3; } }
        hx = CAM[0] + dx * best; hy = CAM[1] + dy * best; hz = CAM[2] + dz * best;
        var c, I;
        if (kind === 1) c = wallColor(hx, hy, hz, sx, sy);
        else if (kind === 2) { // floor: worn two-tone tiles, grimier by the wall
          I = light(hx, hy, hz, 0, 1, 0) * (1 - 0.45 * Math.max(0, hz - 0.45) / 0.25);
          var cu = Math.floor(hx / 0.3 + 50), cw = Math.floor(hz / 0.3 + 50), gu = hx / 0.3 + 50 - cu, gw = hz / 0.3 + 50 - cw;
          if (gu < 0.04 || gw < 0.04) c = lit(PAL.grout, I * 0.5, sx, sy);
          else c = lit((cu + cw) & 1 ? PAL.floorA : PAL.floorB, I * (0.85 + 0.25 * vnoise(hx * 9, hz * 9)), sx, sy);
          var dd = Math.hypot(hx, hz - 0.5);
          if (dd < 0.055) c = dd > 0.045 ? lit(PAL.chrome, I * 0.9, sx, sy) : ((sx + sy) & 1) ? COL.ink : lit(PAL.chrome, I * 0.5, sx, sy); // drain
        } else if (kind === 3) c = lit(PAL.ceil, 0.35, sx, sy);
        else c = COL.ink;
        bg[sy * W + sx] = c;
      }
    }
    decorate();
    lamp();
    bgRoom = bg.slice();
    var L = new Uint32Array(W * H);
    NEIGH.forEach(function (dx) { bakeUrinal(L, dx); });
    bakeUrinal(L, 0);
    uMask = new Uint8Array(W * H);
    for (var i = 0; i < W * H; i++) {
      if (L[i]) { bg[i] = L[i]; uMask[i] = 1; }
      else if (nb(L, i)) bg[i] = COL.out;
    }
    uriLayer = L;
    target = px;
    makeVignette();
  }
  function makeVignette() { // how much each pixel darkens, dithered into two steps
    vig = new Float32Array(W * H);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var vx = (x - W / 2) / (W / 2), vy = (y - H * 0.45) / (H / 2), v = vx * vx * 0.7 + vy * vy * 0.55;
      var k = v - 0.35;
      vig[y * W + x] = k <= 0 ? 0 : (bay(x, y) < k * 2.5 ? (k > 0.35 ? 0.34 : 0.2) : 0);
    }
  }
  var vig = null, bgRoom = null, uriLayer = null;

  function W3(x, y, z) { return proj(x, y, z); }
  function decorate() {
    target = bg;
    // a painted water pipe along the wall, on brackets
    var p0 = W3(-2, 2.02, WALL_Z - 0.04), p1 = W3(2, 2.02, WALL_Z - 0.04);
    if (p0 && p1) {
      limb2(p0, p1, 0.06, 0.06, PAL.pipe[2]);
      var q0 = W3(-2, 2.035, WALL_Z - 0.07), q1 = W3(2, 2.035, WALL_Z - 0.07); line(q0[0], q0[1], q1[0], q1[1], PAL.pipe[4]);
      var r0 = W3(-2, 1.995, WALL_Z - 0.04), r1 = W3(2, 1.995, WALL_Z - 0.04); line(r0[0], r0[1] + 1, r1[0], r1[1] + 1, PAL.pipe[0]);
      for (var bx = -1.2; bx <= 1.2; bx += 0.6) { var b0 = W3(bx, 1.98, WALL_Z), b1 = W3(bx, 2.06, WALL_Z); if (b0 && b1) { line(b0[0], b0[1], b1[0], b1[1], PAL.pipe[0]); line(b0[0] + 1, b0[1], b1[0] + 1, b1[1], PAL.pipe[1]); } }
      // a rust streak down from a joint
      var j = W3(0.45, 1.98, WALL_Z); if (j) for (var k2 = 0; k2 < 12; k2++) pmix(j[0], j[1] + k2, C('#6b4a2a'), 0.5 - k2 * 0.035);
    }
    // "no smoking" above the urinal
    var p = W3(0, 1.82, WALL_Z - 0.001); if (p) {
      var r = 0.065 * F / p[2];
      ellipse(p[0], p[1], r, r, COL.red); ellipse(p[0], p[1], r * 0.74, r * 0.74, COL.white);
      var a = W3(-0.035, 1.815, WALL_Z), b = W3(0.03, 1.815, WALL_Z);
      line(a[0], a[1], b[0], b[1], COL.ink); line(a[0], a[1] + 1, b[0], b[1] + 1, COL.ink);
      line(b[0] - 1, b[1] - 1, b[0] - 1, b[1] - 3, C('#9aa3a0'));
      line(p[0] - r * 0.55, p[1] - r * 0.55, p[0] + r * 0.55, p[1] + r * 0.55, COL.red);
      line(p[0] - r * 0.55 + 1, p[1] - r * 0.55, p[0] + r * 0.55 + 1, p[1] + r * 0.55, COL.red);
    }
    // a sticker, a heart, a tally and a Georgian scrawl
    var s0 = W3(0.4, 1.47, WALL_Z), s1 = W3(0.5, 1.37, WALL_Z);
    if (s0 && s1) {
      poly([s0[0], s0[1], s1[0], s0[1], s1[0], s1[1], s0[0], s1[1]], COL.sticker);
      line(s0[0] + 1, s0[1] + 2, s1[0] - 1, s0[1] + 2, COL.stickerD); line(s0[0] + 1, s0[1] + 4, s1[0] - 2, s0[1] + 4, COL.stickerD);
      line(s1[0] - 1, s0[1], s1[0] - 1, s0[1] + 1, C('#f3a9c7'));
    }
    stroke([[0.33, 1.2], [0.3, 1.24], [0.31, 1.27], [0.33, 1.25], [0.35, 1.27], [0.36, 1.24], [0.33, 1.2]], COL.ink);
    for (var k = 0; k < 4; k++) stroke([[0.27 + k * 0.022, 1.06], [0.27 + k * 0.022, 1.13]], COL.ink);
    stroke([[0.26, 1.1], [0.36, 1.08]], COL.ink);
    // "ა" and "ბ"-ish loops in marker
    stroke([[-0.38, 1.12], [-0.4, 1.09], [-0.38, 1.06], [-0.36, 1.09], [-0.36, 1.05], [-0.33, 1.07], [-0.31, 1.04]], C('#2b4f8c'));
    stroke([[-0.29, 1.1], [-0.27, 1.06], [-0.25, 1.09], [-0.27, 1.11], [-0.24, 1.12]], C('#2b4f8c'));
  }
  function stroke(pts, c) { for (var i = 0; i + 1 < pts.length; i++) { var a = W3(pts[i][0], pts[i][1], WALL_Z), b = W3(pts[i + 1][0], pts[i + 1][1], WALL_Z); if (a && b) line(a[0], a[1], b[0], b[1], c); } }
  function lamp() { // the fixture, drawn over the baked wall with its own outline
    target = bg;
    var a = W3(-0.36, 2.41, WALL_Z - 0.07), b = W3(0.36, 2.41, WALL_Z - 0.07), c = W3(0.36, 2.31, WALL_Z - 0.07), d = W3(-0.36, 2.31, WALL_Z - 0.07);
    if (!a || !b || !c || !d) return;
    var e = W3(-0.36, 2.31, WALL_Z), f = W3(0.36, 2.31, WALL_Z);
    poly([d[0], d[1], c[0], c[1], f[0], f[1], e[0], e[1]], PAL.chrome[1]);
    poly([a[0], a[1] - 1, b[0], b[1] - 1, c[0], c[1] + 1, d[0], d[1] + 1], COL.out);
    poly([a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]], PAL.chrome[2]);
    var t0 = W3(-0.32, 2.36, WALL_Z - 0.08), t1 = W3(0.32, 2.36, WALL_Z - 0.08);
    limb2(t0, t1, 0.035, 0.035, C('#f6fff9'));
    line(t0[0], t0[1] + 1, t1[0], t1[1] + 1, C('#c9f0e4'));
    // a dead fly or two inside the diffuser
    pset(t0[0] + (t1[0] - t0[0]) * 0.3, t0[1], COL.ink); pset(t0[0] + (t1[0] - t0[0]) * 0.71, t0[1] + 1, COL.ink);
  }

  function bakeUrinal(L, ox) {
    target = L;
    var old = ox !== 0;
    // flush pipe
    tube(ox, 1.08, 0.6, ox, 1.52, 0.6, 0.035);
    tube(ox, 1.52, 0.6, ox, 1.58, WALL_Z, 0.035);
    var vb = W3(ox, 1.45, 0.6); if (vb) { var r = 0.035 * F / vb[2]; poly([vb[0] - r, vb[1] - r * 1.4, vb[0] + r, vb[1] - r * 1.4, vb[0] + r, vb[1] + r * 1.4, vb[0] - r, vb[1] + r * 1.4], PAL.chrome[2]); line(vb[0] - r + 1, vb[1] - r * 1.4, vb[0] - r + 1, vb[1] + r * 1.4, PAL.chrome[4]); pset(vb[0] + r - 1, vb[1], PAL.chrome[0]); }
    var n = URI_OUT.length, i, a, b, c, d;
    for (i = 0; i < n; i++) {
      var p = URI_OUT[i], q = URI_OUT[(i + 1) % n];
      a = W3(ox + p[0], p[1], zf(p[1])); b = W3(ox + q[0], q[1], zf(q[1])); c = W3(ox + q[0], q[1], WALL_Z); d = W3(ox + p[0], p[1], WALL_Z);
      if (a && b && c && d) poly([a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]], (p[0] + q[0] > 0) ? PAL.uri[2] : PAL.uri[1]);
    }
    var fp = [], top = Infinity, bot = -Infinity;
    URI_OUT.forEach(function (p) { var s = W3(ox + p[0], p[1], zf(p[1])); fp.push(s[0], s[1]); top = Math.min(top, s[1]); bot = Math.max(bot, s[1]); });
    poly(fp, function (x, y) { return lit(PAL.uri, (old ? 0.9 : 1) - 0.45 * (y - top) / (bot - top), x, y); });
    var ip = [], it = Infinity, ib = -Infinity, il = Infinity, ir = -Infinity;
    URI_IN.forEach(function (p) { var s = W3(ox + p[0], p[1], zf(p[1]) + 0.004); ip.push(s[0], s[1]); it = Math.min(it, s[1]); ib = Math.max(ib, s[1]); il = Math.min(il, s[0]); ir = Math.max(ir, s[0]); });
    poly(ip, function (x, y) { // the cavity: shadowed under the rim, a soft sheen down the middle
      var ty = (y - it) / (ib - it), tx = Math.abs((x - (il + ir) / 2) / ((ir - il) / 2 || 1));
      return lit(PAL.cav, 0.15 + 0.65 * ty + 0.2 * (1 - tx * tx), x, y);
    });
    // limescale streaks in the old ones, a drip line in ours
    for (var s = -1; s <= 1; s++) {
      var t0 = W3(ox + s * 0.05, 0.93, 0.62), t1 = W3(ox + s * 0.045, 0.6, 0.6);
      if (t0 && t1) line(t0[0], t0[1], t1[0], t1[1], old ? C('#9b8f5a') : PAL.cav[3]);
    }
    var w = W3(ox, 0.52, 0.6); if (w) { var wr = 0.09 * F / w[2]; ellipse(w[0], w[1], wr, wr * 0.35, old ? C('#9e9c6a') : COL.water); pset(w[0] - wr * 0.4, w[1], C('#c9e6e3')); }
    var k = W3(ox + 0.015, 0.525, 0.61); if (k) { var kr = 0.035 * F / k[2]; ellipse(k[0], k[1], kr, kr * 0.45, COL.cake); ellipse(k[0] - kr * 0.3, k[1] - 0.5, kr * 0.4, kr * 0.2, COL.cakeL); }
    a = W3(ox + URI_IN[0][0], URI_IN[0][1] + 0.012, zf(1.0)); b = W3(ox + URI_IN[1][0], URI_IN[1][1] + 0.012, zf(1.0)); line(a[0], a[1], b[0], b[1], PAL.uri[4]);
    // a bright glint on the left of the bowl
    var g0 = W3(ox - 0.17, 0.95, zf(0.95)), g1 = W3(ox - 0.17, 0.75, zf(0.75)); if (g0 && g1) line(g0[0] + 1, g0[1], g1[0] + 1, g1[1], C('#ffffff'));
  }
  function nb(L, i) { var x = i % W; return (x > 0 && L[i - 1]) || (x < W - 1 && L[i + 1]) || (i >= W && L[i - W]) || (i < W * (H - 1) && L[i + W]); }
  function tube(x0, y0, z0, x1, y1, z1, wdt) {
    var a = W3(x0, y0, z0), b = W3(x1, y1, z1); if (!a || !b) return;
    limb2(a, b, wdt, wdt, PAL.chrome[2]);
    var r = wdt * F / a[2] / 2;
    line(a[0] - r * 0.4, a[1], b[0] - r * 0.4, b[1], PAL.chrome[4]);
    line(a[0] + r * 0.6, a[1], b[0] + r * 0.6, b[1], PAL.chrome[1]);
  }

  // ---------- the man ----------
  var MAN_Z = -0.3;
  var S = {}; // sway state
  function resetSway() {
    S.roll = 0; S.pitch = 0; S.yaw = 0; S.sx = 0; S.sxT = 0;
    S.hr = 0; S.hrv = 0; S.hp = 0; S.hpv = 0; S.ph = [];
    for (var i = 0; i < 10; i++) S.ph.push(Math.random() * 6.28);
    S.split = 0; S.shake = 0;
  }
  // a point given in the man's own frame (feet at the origin), bent by the sway: the higher, the more
  var BP = [0, 0, 0];
  function bodyPt(x, y, z) {
    var w = y / 0.95; w = w > 1 ? 1 : w < 0 ? 0 : w;
    var th = S.roll * w, ph = S.pitch * w, ps = S.yaw * w, c = Math.cos(th), s = Math.sin(th);
    var X = x * c + y * s, Y = -x * s + y * c, Z = z;
    c = Math.cos(ph); s = Math.sin(ph);
    var Y2 = Y * c - Z * s, Z2 = Z * c + Y * s;
    c = Math.cos(ps); s = Math.sin(ps);
    BP[0] = X * c + Z2 * s + S.sx; BP[1] = Y2; BP[2] = -X * s + Z2 * c + MAN_Z;
    return BP;
  }
  function P(x, y, z) { var b = bodyPt(x, y, z); return proj(b[0], b[1], b[2]); }
  function limb2(a, b, wa, wb, c) {
    var ra = wa * F / a[2] / 2, rb = wb * F / b[2] / 2, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    poly([a[0] + nx * ra, a[1] + ny * ra, b[0] + nx * rb, b[1] + ny * rb, b[0] - nx * rb, b[1] - ny * rb, a[0] - nx * ra, a[1] - ny * ra], c);
    ellipse(a[0], a[1], ra, ra, c); ellipse(b[0], b[1], rb, rb, c);
  }
  function limb(p0, p1, wa, wb, c) { var a = P(p0[0], p0[1], p0[2]), b; a = a && a.slice(); b = P(p1[0], p1[1], p1[2]); if (a && b) limb2(a, b, wa, wb, c); }
  function quad(pts, c) { var out = []; for (var i = 0; i < pts.length; i++) { var p = P(pts[i][0], pts[i][1], pts[i][2]); if (!p) return; out.push(p[0], p[1]); } poly(out, c); }
  function box(x0, x1, y0, y1, z0, z1, c, ctop) {
    var pts = [];
    [x0, x1].forEach(function (x) { [y0, y1].forEach(function (y) { [z0, z1].forEach(function (z) { var p = P(x, y, z); if (p) pts.push([p[0], p[1]]); }); }); });
    if (pts.length === 8) poly(hull(pts), c);
    if (ctop) quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], ctop);
  }
    // fill a polygon given in body coordinates, shaded top-to-bottom along a ramp (light from the tube above)
  function shape(pts, r, i0, i1) {
    var out = [], top = Infinity, bot = -Infinity;
    for (var i = 0; i < pts.length; i++) { var p = P(pts[i][0], pts[i][1], pts[i][2]); if (!p) return; out.push(p[0], p[1]); top = Math.min(top, p[1]); bot = Math.max(bot, p[1]); }
    poly(out, typeof r !== 'object' ? r : function (x, y) { return lit(r, i0 + (i1 - i0) * (y - top) / ((bot - top) || 1), x, y); });
  }
  function seg(p0, p1, c) { var a = P(p0[0], p0[1], p0[2]); if (!a) return; a = a.slice(); var b = P(p1[0], p1[1], p1[2]); if (b) line(a[0], a[1], b[0], b[1], c); }
  // a limb shaded across its width: dark on the inner side, lit on the outer
  function limbS(p0, p1, wa, wb, r, I, side) {
    var a = P(p0[0], p0[1], p0[2]); if (!a) return; a = a.slice(); var b = P(p1[0], p1[1], p1[2]); if (!b) return; b = b.slice();
    var ra = wa * F / a[2] / 2, rb = wb * F / b[2] / 2, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    var fn = function (x, y) {
      var t = ((x - a[0]) * dx + (y - a[1]) * dy) / (l * l); t = t < 0 ? 0 : t > 1 ? 1 : t;
      var cx = a[0] + dx * t, cy = a[1] + dy * t, rr = ra + (rb - ra) * t, s = ((x - cx) * nx + (y - cy) * ny) / (rr || 1);
      return lit(r, I + 0.28 * s * side, x, y);
    };
    poly([a[0] + nx * ra, a[1] + ny * ra, b[0] + nx * rb, b[1] + ny * rb, b[0] - nx * rb, b[1] - ny * rb, a[0] - nx * ra, a[1] - ny * ra], fn);
    ellipse(a[0], a[1], ra, ra, fn); ellipse(b[0], b[1], rb, rb, fn);
  }
  function drawMan() {
    man.fill(0); target = man;
    if (ART) { drawManArt(); outlineMan(); return; }
    var wet = G.wet > 0, J = PAL.jacket, D = PAL.denim;
    // left arm hangs down with a bottle of wine, swinging a little
    var sw = Math.sin(G.t * 1.7) * 0.03 + S.roll * 0.4;
    var bot = [[-0.3 + sw, 0.85, 0.02], [-0.31 + sw * 1.6, 0.52, 0.03]];
    limb([-0.3 + sw, 0.9, 0.02], [-0.305 + sw * 1.3, 0.73, 0.025], 0.035, 0.035, PAL.bottle[1]); // neck
    limbS([-0.305 + sw * 1.3, 0.74, 0.025], bot[1], 0.08, 0.08, PAL.bottle, 0.45, -1);
    seg([-0.29 + sw * 1.3, 0.72, -0.015], [-0.29 + sw * 1.6, 0.55, -0.01], PAL.bottle[4]); // glint
    shape([[-0.335 + sw * 1.4, 0.68, -0.016], [-0.27 + sw * 1.4, 0.68, -0.016], [-0.27 + sw * 1.5, 0.6, -0.016], [-0.335 + sw * 1.5, 0.6, -0.016]], C('#d9c9a3')); // label
    seg([-0.325 + sw * 1.45, 0.645, -0.018], [-0.28 + sw * 1.45, 0.645, -0.018], C('#8a2b2b'));
    limbS([-0.215, 1.42, -0.01], [-0.28, 1.12, 0.0], 0.11, 0.095, PAL.jacket, 0.38, -1);
    limbS([-0.28, 1.12, 0.0], [-0.3 + sw, 0.93, 0.02], 0.095, 0.08, PAL.jacket, 0.3, -1);
    var hd = P(-0.3 + sw, 0.9, 0.0); if (hd) { var hr0 = 0.045 * F / hd[2]; ellipse(hd[0], hd[1], hr0, hr0 * 1.1, PAL.skin[1]); pset(hd[0] - 1, hd[1] - 1, PAL.skin[2]); }
    // legs, the far one first: shaded across, creased at the back of the knee, bunched at the ankle
    limbS([-0.1, 0.86, 0], [-0.18, 0.47, 0.05], 0.17, 0.135, D, 0.42, -1);
    limbS([-0.18, 0.47, 0.05], [-0.23, 0.1, 0], 0.135, 0.12, D, 0.38, -1);
    limbS([0.1, 0.86, 0], [0.18, 0.47, 0.05], 0.17, 0.135, D, 0.55, 1);
    limbS([0.18, 0.47, 0.05], [0.23, 0.1, 0], 0.135, 0.12, D, 0.5, 1);
    [-1, 1].forEach(function (sd) {
      seg([sd * 0.13, 0.5, -0.03], [sd * 0.2, 0.49, -0.02], D[0]); seg([sd * 0.14, 0.45, -0.025], [sd * 0.2, 0.455, -0.02], D[1]);
      seg([sd * 0.19, 0.17, -0.06], [sd * 0.26, 0.16, -0.05], D[1]); seg([sd * 0.18, 0.21, -0.06], [sd * 0.25, 0.2, -0.05], D[1]);
    });
    // shoes: heel counter, a pale sole
    [-1, 1].forEach(function (sd) {
      var x0 = sd < 0 ? -0.295 : 0.175, x1 = x0 + 0.12;
      box(x0, x1, 0, 0.1, -0.08, 0.2, COL.sh, wet ? function (x, y) { return bay(x, y) < 0.35 ? COL.peeD : COL.shH; } : COL.shH);
      shape([[x0, 0.025, -0.081], [x1, 0.025, -0.081], [x1, 0, -0.081], [x0, 0, -0.081]], C('#6d6a63'));
      seg([x0 + 0.02, 0.085, -0.082], [x1 - 0.02, 0.085, -0.082], C('#5a5a5a'));
    });
    // seat of the jeans: pockets with orange stitching, a centre seam
    shape([[-0.17, 0.95, -0.065], [0.17, 0.95, -0.065], [0.155, 0.77, -0.05], [0, 0.75, -0.05], [-0.155, 0.77, -0.05]], D, 0.55, 0.3);
    [-1, 1].forEach(function (sd) {
      var a = 0.035 * sd, b = 0.14 * sd;
      shape([[a, 0.87, -0.07], [b, 0.87, -0.07], [b * 0.93, 0.78, -0.065], [(a + b) / 2, 0.765, -0.065], [a * 1.1, 0.78, -0.065]], D[1]);
      seg([a + 0.01 * sd, 0.86, -0.072], [b - 0.01 * sd, 0.86, -0.072], C('#b88a43'));
    });
    seg([0, 0.9, -0.075], [0, 0.755, -0.055], D[0]);
    // right forearm, in front of him and mostly hidden
    limb([0.27, 1.06, 0.02], [0.08, 0.9, 0.17], 0.08, 0.07, J[1]);
    // the jacket: a hunched back with sloping shoulders, a ribbed hem
    shape([[0.19, 0.84, -0.07], [0.19, 0.84, 0.13], [0.23, 1.42, 0.11], [0.24, 1.42, -0.02]], J, 0.32, 0.12);
    var back = [[-0.2, 0.835, -0.08], [-0.195, 1.0, -0.085], [-0.22, 1.22, -0.1], [-0.245, 1.36, -0.08], [-0.235, 1.43, -0.05], [-0.15, 1.485, -0.05], [-0.07, 1.5, -0.05],
      [0.07, 1.5, -0.05], [0.15, 1.485, -0.05], [0.235, 1.43, -0.05], [0.245, 1.36, -0.08], [0.22, 1.22, -0.1], [0.195, 1.0, -0.085], [0.2, 0.835, -0.08]];
    shape(back, J, 0.62, 0.2);
    shape([[-0.2, 0.89, -0.086], [0.2, 0.89, -0.086], [0.2, 0.835, -0.082], [-0.2, 0.835, -0.082]], function (x, y) { return (x & 1) ? J[0] : J[1]; });
    seg([-0.2, 1.34, -0.1], [0, 1.31, -0.105], J[0]); seg([0, 1.31, -0.105], [0.2, 1.34, -0.1], J[0]); // yoke
    seg([0, 1.31, -0.105], [0, 0.9, -0.088], J[0]); // centre seam
    seg([-0.15, 1.27, -0.105], [-0.12, 1.1, -0.1], J[3]); seg([0.13, 1.26, -0.105], [0.1, 1.12, -0.1], J[3]); // leather sheen on the shoulder blades
    seg([-0.22, 1.43, -0.055], [-0.07, 1.495, -0.055], J[4]); seg([0.07, 1.495, -0.055], [0.22, 1.43, -0.055], J[4]); // lit shoulders
    // right shoulder and arm, elbow out to the side, a crease at the elbow
    var shk = S.shake * Math.sin(G.t * 40) * 0.03;
    limbS([0.225, 1.41, -0.01], [0.3, 1.07 + shk, 0.02], 0.11, 0.09, J, 0.4, 1);
    seg([0.27, 1.11 + shk, 0.0], [0.33, 1.1 + shk, 0.0], J[0]);
    // collar, neck, head bowed to look down
    limb([0, 1.45, 0.0], [0, 1.56, 0.03], 0.075, 0.07, PAL.skin[1]);
    shape([[-0.115, 1.445, -0.055], [0.115, 1.445, -0.055], [0.09, 1.565, -0.025], [-0.09, 1.565, -0.025]], J, 0.75, 0.45);
    seg([-0.09, 1.56, -0.03], [0.09, 1.56, -0.03], J[4]);
    var h = P(0, 1.635, 0.06);
    if (h) {
      var hr = 0.105 * F / h[2]; h = h.slice();
      var eL = P(-0.108, 1.62, 0.06), eR = P(0.108, 1.62, 0.06);
      if (eL) { eL = eL.slice(); ellipse(eL[0], eL[1], hr * 0.22, hr * 0.34, PAL.skin[1]); pset(eL[0], eL[1], PAL.skin[0]); }
      if (eR) { eR = eR.slice(); ellipse(eR[0], eR[1], hr * 0.22, hr * 0.34, PAL.skin[2]); pset(eR[0], eR[1], PAL.skin[1]); }
      ellipse(h[0], h[1], hr * 0.95, hr * 1.08, function (x, y) { // hair: lit on top, faded into the nape below
        var ty = (y - (h[1] - hr)) / (2 * hr);
        if (ty > 0.82) return bay(x, y) < (ty - 0.82) * 4 ? PAL.skin[1] : PAL.hair[1];
        return lit(PAL.hair, 0.75 - ty * 0.7 + 0.15 * Math.sin(x * 2.1 + y), x, y);
      });
    }
    outlineMan();
  }
  function outlineMan() { // onto the frame, with a 1px outline
    for (var i = 0; i < W * H; i++) {
      if (man[i]) px[i] = man[i];
      else if (nb(man, i)) px[i] = COL.out;
    }
    target = px;
  }
  function drawShadow() {
    target = px;
    var cx = S.sx + S.roll * 0.3, cz = MAN_Z + 0.06, pts = [];
    for (var a = 0; a < 6.28; a += 0.5) { var p = proj(cx + Math.cos(a) * 0.34, 0.001, cz + Math.sin(a) * 0.2); if (p) pts.push(p[0], p[1]); }
    poly(pts, function (x, y, old) { return mix(old, COL.shadow, 0.35); });
  }

  // ---------- levels and the drunk ----------
  var LV = [
    { amp: 0.05, hic: 0.035, step: 0.0, split: 0.02, ghost: 0, tremor: 0.008, cam: 0.25 },
    { amp: 0.1, hic: 0.07, step: 0.05, split: 0.045, ghost: 1, tremor: 0.014, cam: 0.7 },
    { amp: 0.165, hic: 0.11, step: 0.1, split: 0.07, ghost: 2, tremor: 0.022, cam: 1.4 },
  ];
  var level = (function () { try { var v = +localStorage.getItem('ssim-level'); return v >= 0 && v <= 2 ? v : 1; } catch (e) { return 1; } })();

  function swayUpdate(dt) {
    var L = LV[G.state === 'play' || G.state === 'shake' ? level : Math.min(level, 1)], A = L.amp, T = G.t, ph = S.ph;
    // hiccups and stumbles: damped springs kicked at random
    S.hrv += (-38 * S.hr - 7 * S.hrv) * dt; S.hr += S.hrv * dt;
    S.hpv += (-42 * S.hp - 7 * S.hpv) * dt; S.hp += S.hpv * dt;
    if (G.state === 'play' && Math.random() < L.hic * dt) { S.hpv += 2.4 * A * 6; S.hrv += (Math.random() - 0.5) * A * 10; toast(t('hiccup')); hicSound(); buzz(30); }
    if (G.state === 'play' && Math.random() < L.step * dt) { S.sxT = Math.max(-0.12, Math.min(0.12, S.sx + (Math.random() - 0.5) * 0.24)); S.hrv += (S.sxT - S.sx) * 8; toast(t('step')); }
    S.sx += (S.sxT - S.sx) * Math.min(1, dt * 3);
    S.roll = A * (0.55 * Math.sin(0.83 * T + ph[0]) + 0.3 * Math.sin(1.9 * T + ph[1]) + 0.22 * Math.sin(0.31 * T + ph[2])) + S.hr;
    S.pitch = 0.07 + A * 0.6 * (0.5 * Math.sin(0.61 * T + ph[3]) + 0.4 * Math.sin(1.37 * T + ph[4])) + S.hp;
    S.yaw = A * 0.7 * (0.6 * Math.sin(0.47 * T + ph[5]) + 0.35 * Math.sin(1.73 * T + ph[6]));
    S.tremY = L.tremor * (Math.sin(13 * T + ph[7]) + 0.6 * Math.sin(21.7 * T));
    S.tremP = L.tremor * (Math.sin(11.3 * T + ph[8]) + 0.6 * Math.sin(17.9 * T + ph[9]));
    if (S.split > 0) S.split -= dt;
    else if (G.state === 'play' && G.B > 0.1 && Math.random() < L.split * dt) { S.split = 1.6; toast(t('split')); }
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 2);
  }

  // ---------- the stream ----------
  var parts = [], drops = [], drips = [], nextId = 0;
  var aim = { yaw: 0, pitch: 0 };
  var G = { state: 'menu', t: 0, B: 1, inV: 0, missV: 0, floorV: 0, wet: 0, shakes: 0, emitAcc: 0, lastWetBuzz: 0, hitIn: 0, hitFloor: 0, hitWall: 0 };
  var BLADDER_ML = 450;

  function speed(P0) { return 1.1 + 1.35 * P0; }
  function groin() { var b = bodyPt(0.0, 0.87, 0.19); return [b[0], b[1], b[2]]; }
  function emit(dt) {
    var P0 = 0.25 + 0.75 * Math.sqrt(G.B), flow = 0.4 + 0.6 * P0;
    var dB = 0.052 * flow * dt;
    if (G.B < 0.07 && Math.random() < 0.55) { G.B = Math.max(0, G.B - dB * 0.5); return; } // sputtering at the end
    G.B = Math.max(0, G.B - dB);
    var rate = 170 * flow, n;
    G.emitAcc += rate * dt; n = Math.floor(G.emitAcc); G.emitAcc -= n;
    if (!n) return;
    var o = groin(), v = speed(P0), vol = dB / n;
    for (var i = 0; i < n; i++) {
      var yaw = aim.yaw + S.yaw * 1.2 + S.roll * 0.9 + S.tremY + (Math.random() - 0.5) * 0.025;
      var pit = aim.pitch + S.pitch * 1.3 + S.tremP + (Math.random() - 0.5) * 0.025;
      if (S.split > 0) yaw += (nextId & 1 ? 0.13 : -0.11) * Math.min(1, S.split);
      var vv = v * (1 + (Math.random() - 0.5) * 0.04), cp = Math.cos(pit);
      parts.push({ id: nextId++, x: o[0], y: o[1], z: o[2], vx: vv * Math.sin(yaw) * cp, vy: vv * Math.sin(pit), vz: vv * Math.cos(yaw) * cp, vol: vol, sx: 0, sy: 0, on: false });
    }
  }
  function splash(x, y, z, n, back) {
    for (var i = 0; i < n; i++) drops.push({ x: x, y: y, z: z, vx: (Math.random() - 0.5) * 0.8, vy: Math.random() * 0.9, vz: back ? -Math.random() * 0.9 : (Math.random() - 0.5) * 0.5, life: 0.5 });
  }
  var paints = []; // every stain, in world terms, to put back after the room is baked again (resize)
  function paint(x, y, z, r, c, a, onUri, replay) {
    if (!replay && paints.length < 30000) paints.push([x, y, z, r, c, a, onUri]);
    var p = proj(x, y, z); if (!p) return;
    target = bgD;
    var rr = Math.max(0.6, r * F / p[2]), ry = y < 0.01 ? rr * 0.42 : rr;
    for (var yy = Math.ceil(p[1] - ry - 0.5); yy <= Math.floor(p[1] + ry - 0.5); yy++) {
      var dy = (yy + 0.5 - p[1]) / ry, w = rr * Math.sqrt(Math.max(0, 1 - dy * dy));
      for (var xx = Math.ceil(p[0] - w - 0.5); xx <= Math.floor(p[0] + w - 0.5); xx++) {
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        var i = yy * W + xx;
        if (!onUri && uMask[i]) continue;
        if (bay(xx, yy) < a * 3.5) bgD[i] = mix(bgD[i], c, Math.min(1, a * 1.6));
      }
    }
    target = px;
  }
  function stepParts(dt) {
    var g = 9.81;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var oy = p.y, oz = p.z, ox = p.x;
      p.vy -= g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      var zfo = zf(oy), zfn = zf(p.y);
      if (oz < zfo && p.z >= zfn) { // crossed the urinal's front
        var k = (zfo - oz) / ((p.z - oz) - (zfn - zfo) || 1e-6); k = k < 0 ? 0 : k > 1 ? 1 : k;
        var hx = ox + (p.x - ox) * k, hy = oy + (p.y - oy) * k;
        if (inPoly(hx, hy, URI_IN)) { p.dead = 1; G.inV += p.vol; G.hitIn++; if (Math.random() < 0.1) drops.push({ x: hx, y: hy, z: zf(hy) + 0.06, vx: (Math.random() - 0.5) * 0.2, vy: Math.random() * 0.4, vz: 0, life: 0.25 }); continue; }
        if (inPoly(hx, hy, URI_OUT)) { p.dead = 1; G.missV += p.vol; G.hitWall++; paint(hx, hy, zf(hy), 0.012, COL.stain, 0.12, true); if (Math.random() < 0.5) splash(hx, hy, zf(hy) - 0.01, 2, true); continue; }
      }
      if (p.z >= WALL_Z) {
        p.dead = 1; G.missV += p.vol; G.hitWall++;
        paint(p.x, p.y, WALL_Z, 0.013, COL.stain, 0.14);
        if (Math.random() < 0.08) drips.push({ x: p.x, y: p.y, v: 0.04 + Math.random() * 0.04 });
        if (Math.random() < 0.3) splash(p.x, p.y, WALL_Z - 0.01, 1, true);
        continue;
      }
      if (p.y <= 0) {
        p.dead = 1; G.missV += p.vol; G.floorV += p.vol; G.hitFloor++;
        paint(p.x, 0, p.z, 0.025 + Math.random() * 0.03, COL.puddle, 0.16);
        if (Math.random() < 0.35) splash(p.x, 0.01, p.z, 1, false);
        var lf = S.sx - 0.235, rf = S.sx + 0.225;
        if ((Math.abs(p.x - lf) < 0.09 || Math.abs(p.x - rf) < 0.09) && p.z > MAN_Z - 0.09 && p.z < MAN_Z + 0.24) {
          G.wet++;
          if (G.t - G.lastWetBuzz > 0.35) { G.lastWetBuzz = G.t; buzz(25); }
        }
      }
    }
    if (parts.length && (parts.length > 900 || parts.some(function (p) { return p.dead; }))) parts = parts.filter(function (p) { return !p.dead && p.z > -2 && p.y > -1; });
    for (i = drops.length - 1; i >= 0; i--) {
      var d = drops[i]; d.vy -= g * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.life -= dt;
      if (d.y < 0 || d.life < 0 || d.z > WALL_Z) drops.splice(i, 1);
    }
    for (i = drips.length - 1; i >= 0; i--) {
      var r = drips[i], ny = r.y - r.v * dt;
      if (Math.floor(ny / 0.012) !== Math.floor(r.y / 0.012)) paint(r.x, ny, WALL_Z, 0.006, COL.stain, 0.1);
      r.y = ny;
      if (r.y <= 0.01) { paint(r.x, 0, WALL_Z - 0.03, 0.03, COL.puddle, 0.12); drips.splice(i, 1); }
    }
  }
  function drawParts() {
    target = px;
    var prev = null;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], s = proj(p.x, p.y, p.z);
      if (!s) { prev = null; continue; }
      if (prev && prev.id === p.id - 1 && Math.abs(prev.sx - s[0]) + Math.abs(prev.sy - s[1]) < 9) { line(prev.sx, prev.sy, s[0], s[1], COL.pee); line(prev.sx + 1, prev.sy, s[0] + 1, s[1], COL.peeD); }
      else pset(s[0], s[1], COL.peeL);
      p.sx = s[0]; p.sy = s[1]; prev = p;
    }
    for (i = 0; i < drops.length; i++) { var d = drops[i], q = proj(d.x, d.y, d.z); if (q) pset(q[0], q[1], COL.peeL); }
  }

  // ---------- sound ----------
  var AC = null, aGain, aFilt, muted = (function () { try { return localStorage.getItem('ssim-mute') === '1'; } catch (e) { return false; } })();
  function audioInit() {
    if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
    var Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
    try {
      AC = new Ctx();
      var len = AC.sampleRate * 2, buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      var src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
      aFilt = AC.createBiquadFilter(); aFilt.type = 'bandpass'; aFilt.frequency.value = 1500; aFilt.Q.value = 0.9;
      aGain = AC.createGain(); aGain.gain.value = 0;
      src.connect(aFilt); aFilt.connect(aGain); aGain.connect(AC.destination); src.start();
    } catch (e) { AC = null; }
  }
  var lastHits = { i: 0, f: 0, w: 0 };
  function soundUpdate(dt) {
    if (!AC || !aGain) return;
    var di = G.hitIn - lastHits.i, df = G.hitFloor - lastHits.f, dw = G.hitWall - lastHits.w;
    lastHits = { i: G.hitIn, f: G.hitFloor, w: G.hitWall };
    var n = di + df + dw, vol = muted ? 0 : Math.min(1, n / (170 * dt * 0.8)) * 0.22;
    var f = n ? (di * 2600 + df * 650 + dw * 1300) / n : 1500;
    aGain.gain.setTargetAtTime(vol, AC.currentTime, 0.04);
    aFilt.frequency.setTargetAtTime(f, AC.currentTime, 0.06);
  }
  function hicSound() {
    if (!AC || muted) return;
    var o = AC.createOscillator(), g = AC.createGain(), now = AC.currentTime;
    o.type = 'square'; o.frequency.setValueAtTime(420, now); o.frequency.exponentialRampToValueAtTime(180, now + 0.12);
    g.gain.setValueAtTime(0.08, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    o.connect(g); g.connect(AC.destination); o.start(now); o.stop(now + 0.15);
  }
  function buzz(ms) { if (navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} }
  $('#mute').setAttribute('aria-pressed', String(!muted));
  $('#mute').addEventListener('click', function () {
    muted = !muted; this.setAttribute('aria-pressed', String(!muted));
    try { localStorage.setItem('ssim-mute', muted ? '1' : '0'); } catch (e) {}
  });

  // ---------- sensors ----------
  var sens = { has: false, g: 0, b: 45, sg: 0, sb: 45, g0: 0, b0: 45, lastA: 0, lastShake: 0 };
  function onOri(e) {
    if (e.gamma == null || e.beta == null) return;
    sens.has = true; sens.g = e.gamma; sens.b = e.beta;
  }
  function onMot(e) {
    var a = e.accelerationIncludingGravity || e.acceleration; if (!a || a.x == null) return;
    var m = Math.hypot(a.x, a.y, a.z || 0), d = Math.abs(m - sens.lastA); sens.lastA = m;
    if (G.state === 'shake' && d > 9 && G.t - sens.lastShake > 0.22) { sens.lastShake = G.t; shakeOnce(); }
  }
  var listening = false;
  function askSensors() {
    var asks = [];
    try {
      if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') asks.push(DeviceOrientationEvent.requestPermission());
      if (window.DeviceMotionEvent && typeof DeviceMotionEvent.requestPermission === 'function') asks.push(DeviceMotionEvent.requestPermission().catch(function () { return 'denied'; }));
    } catch (e) { return Promise.resolve(false); }
    return Promise.all(asks).then(function (r) {
      if (r.length && r[0] !== 'granted') return false;
      if (!listening) { listening = true; addEventListener('deviceorientation', onOri); addEventListener('devicemotion', onMot); }
      return true;
    }, function () { return false; });
  }
  function waitSensor(ms) {
    return new Promise(function (res) {
      var t0 = performance.now();
      (function chk() { if (sens.has) res(true); else if (performance.now() - t0 > ms) res(false); else setTimeout(chk, 50); })();
    });
  }
  function aimUpdate(dt) {
    if (DEMO) return demoAim(dt);
    var k = Math.min(1, dt * 14);
    sens.sg += (sens.g - sens.sg) * k; sens.sb += (sens.b - sens.sb) * k;
    var dg = sens.sg - sens.g0, db = sens.sb - sens.b0;
    if (dg > 90) dg -= 180; if (dg < -90) dg += 180;
    aim.yaw = Math.max(-1, Math.min(1, dg / 32)) * 0.55;
    aim.pitch = 0.12 + Math.max(-1, Math.min(1, db / 32)) * 0.6;
  }
  // the autopilot for ?demo: aims at the middle of the bowl, a bit late and a bit wrong
  var demoErr = 0;
  function demoAim(dt) {
    var o = groin(), d = Math.max(0.1, 0.5 - o[2]);
    var P0 = 0.25 + 0.75 * Math.sqrt(G.B), v = speed(P0), tt = d / v;
    demoErr += (Math.random() - 0.5) * dt * 0.6; demoErr *= 0.98;
    var wantY = Math.atan2(-o[0], d) - (S.yaw * 1.2 + S.roll * 0.9) + demoErr;
    var wantP = Math.atan2(0.66 - o[1] + 4.9 * tt * tt, d) - S.pitch * 1.3;
    var k = Math.min(1, dt * 2.5);
    aim.yaw += (wantY - aim.yaw) * k; aim.pitch += (wantP - aim.pitch) * k;
  }

  // ---------- interface ----------
  function show(id) {
    ['intro', 'gate', 'nosensor', 'calib', 'shake', 'result'].forEach(function (s) { $('#' + s).hidden = s !== id; });
    $('#hud').hidden = !(id === 'hud');
    document.body.classList.toggle('playing', id === 'hud' || id === 'calib' || id === 'shake');
  }
  var toastT = 0;
  function toast(s) { var el = $('#toast'); el.textContent = s; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { el.classList.remove('on'); }, 900); }
  function bestOf(lv) { try { var v = localStorage.getItem('ssim-best-' + lv); return v == null ? null : +v; } catch (e) { return null; } }
  function showBest() { var b = bestOf(level); $('#best').textContent = b == null ? '' : t('best')(b); }
  function setLevel(lv) {
    level = lv; try { localStorage.setItem('ssim-level', String(lv)); } catch (e) {}
    document.querySelectorAll('#levels button').forEach(function (b) { b.setAttribute('aria-pressed', String(+b.dataset.lv === lv)); });
    showBest();
  }
  $('#levels').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) setLevel(+b.dataset.lv); });

  function resetRound() {
    G.B = 1; G.inV = 0; G.missV = 0; G.floorV = 0; G.wet = 0; G.shakes = 0; G.emitAcc = 0; G.hitIn = G.hitFloor = G.hitWall = 0;
    lastHits = { i: 0, f: 0, w: 0 };
    parts = []; drops = []; drips = []; paints = [];
    bgD.set(bg); resetSway();
  }
  var wakeLock = null;
  function start() {
    audioInit();
    try { if (navigator.wakeLock && !wakeLock) navigator.wakeLock.request('screen').then(function (w) { wakeLock = w; w.addEventListener('release', function () { wakeLock = null; }); }, function () {}); } catch (e) {}
    if (DEMO) return calibrate();
    askSensors().then(function (ok) {
      if (!ok) { show('nosensor'); return; }
      waitSensor(1600).then(function (got) { if (got) calibrate(); else show('nosensor'); });
    });
  }
  $('#go').addEventListener('click', start);
  $('#retry').addEventListener('click', start);
  $('#again').addEventListener('click', start);
  $('#menu').addEventListener('click', function () { G.state = 'menu'; resetRound(); show('intro'); });

  function calibrate() {
    resetRound();
    G.state = 'calib'; show('calib');
    var n = DEMO ? 1 : 3; $('#count').textContent = n;
    var iv = setInterval(function () {
      n--;
      if (n > 0) { $('#count').textContent = n; return; }
      clearInterval(iv);
      sens.g0 = sens.sg = sens.g; sens.b0 = sens.sb = sens.b;
      aim.yaw = 0; aim.pitch = 0.12;
      G.state = 'play'; show('hud');
    }, DEMO ? 300 : 800);
  }
  var shakeT0 = 0;
  function toShake() {
    G.state = 'shake'; show('shake'); shakeT0 = G.t; $('#shakes').textContent = '0';
    if (AC && aGain) aGain.gain.setTargetAtTime(0, AC.currentTime, 0.05);
  }
  function shakeOnce() {
    G.shakes++; $('#shakes').textContent = G.shakes; S.shake = 1; buzz(15);
    var o = groin(); parts.push({ id: nextId++, x: o[0], y: o[1], z: o[2], vx: (Math.random() - 0.5) * 0.4, vy: -0.2, vz: 0.6, vol: 0, sx: 0, sy: 0 });
  }
  function shakeUpdate() {
    var since = G.t - shakeT0, idle = G.t - Math.max(shakeT0, sens.lastShake);
    if (DEMO && since > 0.6 && G.shakes < 2 && since > 0.6 + G.shakes * 0.4) { sens.lastShake = G.t; shakeOnce(); }
    if (since > 6 || (G.shakes > 0 && idle > 1.6) || (since > 3.5 && !G.shakes)) finish();
  }
  function accPct() { var tot = G.inV + G.missV; return tot > 0 ? Math.round(100 * G.inV / tot) : 0; }
  function finish() {
    G.state = 'result';
    var p = accPct(), b = bestOf(level);
    if (!DEMO && (b == null || p > b)) try { localStorage.setItem('ssim-best-' + level, String(p)); } catch (e) {}
    fillResult(); show('result');
  }
  function fillResult() {
    var p = accPct(), v = t('verdicts').find(function (r) { return p >= r[0]; });
    $('#verdict').textContent = v[1];
    $('#resAcc').textContent = p + '%';
    $('#resPuddle').textContent = Math.round(G.floorV * BLADDER_ML) + (lang === 'en' ? ' ml' : lang === 'ka' ? ' მლ' : ' мл');
    $('#resShoes').textContent = G.wet > 0 ? t('shoesWet') : t('shoesDry');
    $('#resShakes').textContent = t('shakes')(G.shakes);
  }
  $('#share').addEventListener('click', function () {
    var url = 'https://dimazvali.com/lab/ssimulator/' + (lang === 'ru' ? '' : '?lang=' + lang);
    var text = t('shareText')(accPct(), t('levels')[level]);
    if (navigator.share) navigator.share({ title: t('title'), text: text, url: url }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(text + ' ' + url).then(function () { toast(t('copied')); });
  });

  // ---------- frame ----------
  var off = document.createElement('canvas'), octx = off.getContext('2d');
  function resize() {
    var w = innerWidth || 400, h = innerHeight || 800;
    W = Math.max(60, 2 * Math.round(H * w / h / 2)); // even, so the plates' axis falls between two columns
    F = H;
    cv.width = off.width = W; cv.height = off.height = H;
    img = octx.createImageData(W, H);
    px = new Uint32Array(img.data.buffer);
    bg = new Uint32Array(W * H); bgD = new Uint32Array(W * H); man = new Uint32Array(W * H);
    rebake();
    ctx.imageSmoothingEnabled = false;
  }
  function rebake() {
    setupCam(); bakeRoom(); bgD.set(bg);
    paints.forEach(function (q) { paint(q[0], q[1], q[2], q[3], q[4], q[5], q[6], true); });
  }
  var last = 0;
  function tick(dt) {
    G.t += dt;
    swayUpdate(dt);
    if (G.state === 'play') {
      aimUpdate(dt); emit(dt);
      if (G.B <= 0) toShake();
    } else if (G.state === 'shake') shakeUpdate();
    stepParts(dt / 2); stepParts(dt / 2);
  }
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    tick(dt);
    soundUpdate(dt);
    px.set(bgD);
    drawShadow();
    drawParts();
    drawMan();
    // the lamp flickers now and then
    var dim = !CLEAN && Math.random() < 0.012 ? 0.6 : 1;
    if (vig) for (var vi = 0; vi < W * H; vi++) if (vig[vi]) px[vi] = mix(px[vi], 0xff000000, vig[vi]);
    octx.putImageData(img, 0, 0);
    ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H); ctx.drawImage(off, 0, 0);
    var L = LV[G.state === 'play' || G.state === 'shake' ? level : 0];
    if (L.ghost) { // double vision
      ctx.globalAlpha = 0.16 * L.ghost;
      ctx.drawImage(off, Math.round(Math.sin(G.t * 0.7) * 2.5 * L.ghost), Math.round(Math.sin(G.t * 0.43) * L.ghost));
    }
    if (dim < 1) { ctx.globalAlpha = 0.4; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); }
    ctx.globalAlpha = 1;
    var rot = Math.sin(G.t * 0.5) * L.cam + Math.sin(G.t * 1.3) * L.cam * 0.3;
    cv.style.transform = 'rotate(' + rot.toFixed(2) + 'deg) scale(' + (1 + L.cam * 0.03).toFixed(3) + ')';
    if (G.state === 'play') {
      $('#bladder').style.width = (G.B * 100).toFixed(1) + '%';
      var tot = G.inV + G.missV; $('#accv').textContent = tot > 0 ? accPct() + '%' : '–';
    }
  }

  // ---------- start ----------
  var resizeT = 0, lastSize = '';
  addEventListener('resize', function () {
    clearTimeout(resizeT);
    resizeT = setTimeout(function () { var k = Math.max(60, 2 * Math.round(H * innerWidth / innerHeight / 2)) + ''; if (k !== lastSize) { lastSize = k; resize(); } }, 150);
  });
  resetSway(); resize(); lastSize = W + ''; setLevel(level); applyLang();
  var phoneish = (navigator.maxTouchPoints > 0 || 'ontouchstart' in window) && 'DeviceOrientationEvent' in window;
  if (CLEAN) { // a still for screenshots: ?demo&clean&sim=<seconds of play to run before the first frame>
    document.querySelector('.top').hidden = true; document.documentElement.classList.add('clean');
    resetRound(); G.state = 'play'; show('hud'); aim.pitch = 0.12;
    for (var k = 0, n = (+Q.get('sim') || 0) * 60; k < n && G.state === 'play'; k++) tick(1 / 60);
  }
  else if (DEMO || phoneish) show('intro');
  else show('gate');
  if (Q.get('layer')) exportLayer(Q.get('layer'));
  else { requestAnimationFrame(frame); loadArt(); }

  // ?clean&layer=room|urinals|man: one layer at the buffer's own size, with transparency, as a data URL in
  // <body data-png>, plus the man's joints in <body data-joints>. References for whoever redraws the art.
  function exportLayer(which) {
    document.documentElement.classList.add('clean'); show('none');
    var out = new Uint32Array(W * H), i;
    if (which === 'room') out.set(bgRoom);
    else if (which === 'urinals') { for (i = 0; i < W * H; i++) out[i] = uriLayer[i] || (nb(uriLayer, i) ? COL.out : 0); }
    else if (which === 'man') {
      resetSway(); S.pitch = 0.07; G.t = 0; drawMan();
      for (i = 0; i < W * H; i++) out[i] = man[i] || (nb(man, i) ? COL.out : 0);
      var J = JOINTS, jo = {};
      Object.keys(J).forEach(function (k) { var q = P(J[k][0], J[k][1], J[k][2]); jo[k] = [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]; });
      document.body.dataset.joints = JSON.stringify(jo);
    }
    var im = octx.createImageData(W, H); new Uint32Array(im.data.buffer).set(out);
    octx.putImageData(im, 0, 0);
    document.body.dataset.png = off.toDataURL('image/png');
    document.body.dataset.size = W + 'x' + H;
  }
})();
