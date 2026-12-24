// The physics of /lab/snowflake/, shared by the page (window.SNOWFLAKE) and by Node (tests, tuning renders).
//
//  • The crystal grows by the 2D mesoscopic model of Gravner & Griffeath ("Modeling snow crystal growth II",
//    Physica D 2008): a hexagonal lattice where every site holds vapour d, a boundary (quasi-liquid) layer b,
//    crystal mass c and a flag a "attached". One step: diffusion → freezing → attachment → melting → noise.
//    The page runs the same rules in WebGL shaders (gpu.js); the CPU version here is the reference and the
//    fallback when float render targets are missing.
//  • On top of the model: the controls a falling crystal meets, temperature T (°C) and supersaturation over ice S
//    (0.1 = 10 %), are turned into the model's parameters the way the Nakaya diagram says the habit changes:
//    plates near 0 °C, columns and needles around −5, plates and dendrites at −10…−22 with the widest branching
//    near −15, plates and columns again below −22. More vapour means more branching.
//  • Melting and sublimation (not in the original model) eat the crystal from the outside: a site that has lost
//    its mass and is not surrounded detaches.
//  • The atmosphere: a vertical profile from Open-Meteo pressure levels → where a crystal would be born, what it
//    meets on the way down and how the fall ends (snow, rain, evaporated, never born).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SNOWFLAKE = factory();
})(this, function () {
  'use strict';

  // ── hexagonal lattice in axial coordinates: site (i, j) ↔ index j·N + i, six neighbours ──
  var NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];

  // integer hash → [0, 1); the shader has the same one (gpu.js), so a seed gives the same noise on both
  function hash(x, y, s) {
    var h = (Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(s, 0xcb1ab31f)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return h / 4294967296;
  }

  function Sim(N, seed) {
    this.N = N; this.seed = seed >>> 0 || 1; this.t = 0;
    var n = N * N;
    this.a = new Uint8Array(n); this.b = new Float32Array(n); this.c = new Float32Array(n); this.d = new Float32Array(n);
    this.d2 = new Float32Array(n); this.na = new Uint8Array(n); this.att = new Uint8Array(n);
    this.rho = 0; this.radius = 0;
  }
  Sim.prototype.reset = function (rho) {
    var N = this.N, m = N >> 1;
    this.a.fill(0); this.b.fill(0); this.c.fill(0); this.d.fill(rho);
    var k = m * N + m; this.a[k] = 1; this.c[k] = 1; this.d[k] = 0;
    this.rho = rho; this.t = 0; this.radius = 0; this.actR = this.box = null;
  };
  // hex distance of site (i, j) from the centre
  function hexDist(i, j, m) { var q = i - m, r = j - m; return (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2; }

  // one step with parameters p = { rho, beta, alpha, theta, kappa, mu, gamma, sigma, erode }
  Sim.prototype.step = function (p) {
    var N = this.N, m = N >> 1, a = this.a, b = this.b, c = this.c, d = this.d, d2 = this.d2, na = this.na, att = this.att;
    var i, j, k, s, q, x, y, kk, lo = 1, hi = N - 2;
    // only a disc around the crystal can change; beyond it the vapour is the environment (a disc, so that
    // the reservoir is equally far in every direction and does not pull the crystal one way). Everything below
    // works inside the disc's box, which only grows: a site entering it takes the environment's vapour.
    var R = Math.min(m - 2, Math.round(this.radius * 1.6 + 24)), i0 = Math.max(lo, m - 2 * R), i1 = Math.min(hi, m + 2 * R);
    var act = this.act || (this.act = new Uint8Array(N * N));
    if (this.actR !== R) {
      var o0 = this.box ? this.box[0] : i1 + 1, o1 = this.box ? this.box[1] : i0 - 1;
      for (j = i0; j <= i1; j++) for (i = i0; i <= i1; i++) {
        k = j * N + i;
        if ((i < o0 || i > o1 || j < o0 || j > o1) && !a[k]) d[k] = this.rho;
        var X = (i - m) + (j - m) / 2, Y = (j - m) * 0.8660254;
        act[k] = X * X + Y * Y <= R * R ? 1 : 0;
      }
      this.actR = R; this.box = [i0, i1];
    }
    // the far field follows the environment: a change of vapour shifts every free site
    if (p.rho !== this.rho) {
      var dr = p.rho - this.rho;
      for (j = i0; j <= i1; j++) for (i = i0; i <= i1; i++) { k = j * N + i; if (!a[k]) { d[k] += dr; if (d[k] < 0) d[k] = 0; } }
      this.rho = p.rho;
    }
    // count attached neighbours
    for (j = i0; j <= i1; j++) for (i = i0; i <= i1; i++) {
      k = j * N + i; s = 0;
      if (!act[k]) { na[k] = 0; continue; }
      for (q = 0; q < 6; q++) s += a[(j + NB[q][1]) * N + i + NB[q][0]];
      na[k] = s;
    }
    // 1. diffusion: the average over the site and its six neighbours, a crystal neighbour reflects
    for (j = i0; j <= i1; j++) for (i = i0; i <= i1; i++) {
      k = j * N + i;
      if (!act[k]) { d2[k] = d[k]; continue; }
      if (a[k]) { d2[k] = 0; continue; }
      s = d[k];
      for (q = 0; q < 6; q++) { kk = (j + NB[q][1]) * N + i + NB[q][0]; s += a[kk] ? d[k] : d[kk]; }
      d2[k] = s / 7;
    }
    for (j = i0; j <= i1; j++) for (i = i0; i <= i1; i++) { k = j * N + i; d[k] = d2[k]; }
    // 2. freezing on the boundary
    var kap = p.kappa;
    for (j = i0; j <= i1; j++) for (i = i0; i <= i1; i++) {
      k = j * N + i;
      if (a[k] || !na[k]) continue;
      b[k] += (1 - kap) * d[k]; c[k] += kap * d[k]; d[k] = 0;
    }
    // 3. attachment (decided on the frozen state, applied after), melting of the boundary left free, erosion
    for (j = i0; j <= i1; j++) for (i = i0; i <= i1; i++) {
      k = j * N + i; att[k] = 0;
      if (a[k]) {
        // only the exposed sites lose mass, the tips (few neighbours) the fastest
        if (p.erode > 0 && na[k] < 6) {
          c[k] -= p.erode * (6 - na[k]) / 2;
          if (c[k] <= 0.05) att[k] = 2;
        }
        continue;
      }
      var n = na[k];
      if (!n) continue;
      if (n >= 4) att[k] = 1;
      else if (n <= 2) { if (b[k] >= p.beta) att[k] = 1; }
      else {
        if (b[k] >= 1) att[k] = 1;
        else if (b[k] >= p.alpha) {
          s = 0;
          for (q = 0; q < 6; q++) s += d[(j + NB[q][1]) * N + i + NB[q][0]];
          if (s < p.theta) att[k] = 1;
        }
      }
    }
    var rad = this.radius;
    for (j = i0; j <= i1; j++) for (i = i0; i <= i1; i++) {
      k = j * N + i;
      if (att[k] === 1) {
        a[k] = 1; c[k] += b[k]; b[k] = 0;
        x = hexDist(i, j, m); if (x > rad) rad = x;
      } else if (att[k] === 2) {
        a[k] = 0; d[k] += Math.max(c[k], 0) + b[k]; c[k] = 0; b[k] = 0;
      } else if (!a[k] && na[k]) {
        y = p.mu * b[k] + p.gamma * c[k];
        b[k] -= p.mu * b[k]; c[k] -= p.gamma * c[k]; d[k] += y;
      }
    }
    this.radius = rad;
    // 5. noise
    if (p.sigma > 0) {
      var t = this.t, sd = this.seed;
      for (j = i0; j <= i1; j++) for (i = i0; i <= i1; i++) {
        k = j * N + i;
        if (!a[k] && act[k]) d[k] *= hash(i, j, (t * 7919 + sd) | 0) < 0.5 ? 1 - p.sigma : 1 + p.sigma;
      }
    }
    // the rim is the environment
    if (i0 === lo || i1 === hi) {
      for (i = 0; i < N; i++) { d[i] = d[(N - 1) * N + i] = d[i * N] = d[i * N + N - 1] = p.rho; }
    }
    this.t++;
  };
  // the extent of the crystal in sites, and the attached mass
  Sim.prototype.mass = function () { var s = 0, a = this.a; for (var k = 0; k < a.length; k++) s += a[k]; return s; };

  // ── vapour over water and over ice (Murphy & Koop 2005, the usual Magnus fits are close enough), hPa ──
  function eWater(T) { return 6.1094 * Math.exp(17.625 * T / (T + 243.04)); }
  function eIce(T) { return 6.1121 * Math.exp(22.587 * T / (T + 273.86)); }
  // supersaturation over ice of air at water saturation: what a mixed cloud gives a crystal
  function sWater(T) { return T >= 0 ? 0 : eWater(T) / eIce(T) - 1; }
  // supersaturation over ice from a weather model's relative humidity (%). Models report it over water above 0 °C,
  // over ice below −23 °C and a blend in between (the ECMWF convention); the ice share grows as ((0 − T) / 23)².
  function sFromRH(T, rh) {
    if (T >= 0) return rh / 100 - 1;
    var f = Math.min(1, -T / 23); f *= f;
    return rh / 100 * Math.pow(eWater(T) / eIce(T), 1 - f) - 1;
  }

  // ── the Nakaya diagram: habit by temperature and supersaturation ──
  // T in °C (≤ 0), S as a fraction. Returns a key for the interface texts.
  function habit(T, S) {
    if (T > 0) return 'melt';
    if (S <= 0.002) return 'none';
    var hi = S > sWater(T) * 0.9 + 0.02, mid = S > 0.06;
    if (T > -3) return mid ? 'sectored' : 'plate';
    if (T > -5) return hi ? 'needle' : 'column';
    if (T > -10) return hi ? 'hollow' : 'column';
    if (T > -12) return mid ? 'sectored' : 'plate';
    if (T > -18) return S > 0.13 ? (S > 0.2 ? 'fern' : 'dendrite') : S > 0.07 ? 'stellar' : mid ? 'sectored' : 'plate';
    if (T > -22) return mid ? 'sectored' : 'plate';
    return S > 0.12 ? 'mixed' : 'bullet';
  }

  function g(x, m, w) { return Math.exp(-(x - m) * (x - m) / (2 * w * w)); }
  // How fast the crystal widens (the basal plane spreading), 0…1: slow in the column band and in the deep cold.
  function plateRate(T) {
    if (T > 0) return 0;
    return Math.min(1, 0.08 + 0.55 * g(T, -1.5, 1.6) + 1.0 * g(T, -15, 3.2) + 0.4 * g(T, -24, 6) - 0.06 * g(T, -6, 2));
  }
  // How fast it lengthens along its axis, 0…1: the column and needle band, and a little in the deep cold.
  function axisRate(T) {
    if (T > 0) return 0;
    return Math.min(1, 0.04 + 1.0 * g(T, -6, 1.8) + 0.35 * g(T, -26, 5));
  }
  // How easily it branches at a given temperature: the lower the threshold, the sooner plates give way to stars.
  function branchThreshold(T) {
    var x = (T + 15) / 5;
    return 0.035 + 0.11 * Math.min(1, x * x / 3) + (T > -4 ? 0.06 : 0) + (T < -22 ? 0.04 : 0);
  }

  // Anchor parameter sets along "branching" 0…1, from the Gravner–Griffeath gallery and tuned by eye on the renders
  // of scripts/lab-snowflake/render.js: a faceted plate, a stellar plate with ridges, a dendrite, a fern.
  var ANCHORS = [
    [0.00, { rho: 0.40, beta: 2.40, alpha: 0.35, theta: 0.100, kappa: 0.0020, mu: 0.080, gamma: 0.00030 }],
    [0.35, { rho: 0.42, beta: 1.20, alpha: 0.35, theta: 0.112, kappa: 0.0010, mu: 0.140, gamma: 0.00060 }],
    [0.70, { rho: 0.60, beta: 1.60, alpha: 0.40, theta: 0.025, kappa: 0.0025, mu: 0.015, gamma: 0.00050 }],
    [1.00, { rho: 0.65, beta: 1.75, alpha: 0.20, theta: 0.026, kappa: 0.1500, mu: 0.015, gamma: 0.00001 }],
  ];
  function anchored(br) {
    var i = 1;
    while (i < ANCHORS.length - 1 && br > ANCHORS[i][0]) i++;
    var A = ANCHORS[i - 1], B = ANCHORS[i], u = Math.max(0, Math.min(1, (br - A[0]) / (B[0] - A[0]))), p = {};
    // kappa and gamma span orders of magnitude: interpolate their logarithms
    Object.keys(A[1]).forEach(function (k) {
      p[k] = k === 'kappa' || k === 'gamma' ? Math.exp(Math.log(A[1][k]) * (1 - u) + Math.log(B[1][k]) * u) : A[1][k] * (1 - u) + B[1][k] * u;
    });
    return p;
  }
  // branching 0…1 from T and S: how far the vapour is above this temperature's threshold
  function branching(T, S) { return Math.max(0, Math.min(1, (S - branchThreshold(T)) / 0.14)); }

  // Model parameters from T and S (and turbulence 0…1).
  function params(T, S, turb) {
    turb = turb || 0;
    var p;
    if (T > 0 || S < 0) {                // melting or sublimating: nothing grows, the crystal is eaten
      p = { rho: 0.05, beta: 99, alpha: 99, theta: 0, kappa: 0.001, mu: 0.3, gamma: 0.02, sigma: 0 };
      p.erode = T > 0 ? 0.0015 * Math.min(T, 6) + 0.001 : Math.min(0.004, -S * 0.02);
      return p;
    }
    p = anchored(branching(T, S));
    p.sigma = turb * 0.03; p.erode = 0;
    return p;
  }

  // ── atmosphere: Open-Meteo pressure levels → the profile a crystal falls through ──
  var LEVELS = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200];
  function profileQuery(lat, lon, time) {
    var v = [];
    LEVELS.forEach(function (l) { v.push('temperature_' + l + 'hPa', 'relative_humidity_' + l + 'hPa', 'geopotential_height_' + l + 'hPa', 'cloud_cover_' + l + 'hPa'); });
    var q = 'latitude=' + lat.toFixed(3) + '&longitude=' + lon.toFixed(3) + '&hourly=' + v.join(',') +
      '&current=temperature_2m,relative_humidity_2m,surface_pressure,weather_code&timezone=auto&timeformat=unixtime';
    // a shared link names its hour; without one the forecast around now
    if (time) { var d = new Date(time * 1000).toISOString().slice(0, 10); q += '&start_date=' + d + '&end_date=' + d; }
    else q += '&past_hours=1&forecast_hours=25';
    return 'https://api.open-meteo.com/v1/forecast?' + q;
  }
  // The column of air at the hour nearest to `time` (unix s, default now): levels above the ground, bottom up,
  // each { p, z (m above sea), T, cc (cloud %), S (supersaturation over ice) }, plus the ground; pts is the ground
  // and the levels together, the polyline at() interpolates.
  function profile(json, time) {
    if (!json || !json.hourly || !json.hourly.time) throw new Error((json && json.reason) || 'no profile');
    var h = json.hourly, ts = h.time, best = 0;
    var now = time || Date.now() / 1000;
    for (var i = 1; i < ts.length; i++) if (Math.abs(ts[i] - now) < Math.abs(ts[best] - now)) best = i;
    var ground = json.elevation || 0, lv = [];
    LEVELS.forEach(function (l) {
      var z = h['geopotential_height_' + l + 'hPa'][best], T = h['temperature_' + l + 'hPa'][best];
      var rh = h['relative_humidity_' + l + 'hPa'][best], cc = h['cloud_cover_' + l + 'hPa'][best];
      if (z == null || T == null || rh == null || z <= ground + 30) return;
      cc = cc || 0;
      // Inside a mixed cloud below 0 °C the air sits near water saturation (that is what keeps droplets alive), and
      // the crystal falls inside the cloud, however small a share of the model's grid cell the cloud covers. The
      // grid-cell RH is coarse, so from about 15 % cover S is pulled to that line. Colder than about −20 °C clouds
      // glaciate, and below −38 °C droplets cannot exist at all: an ice cloud stays close to ice saturation.
      var S = sFromRH(T, rh);
      var mixed = T >= -20 ? 1 : Math.max(0, (T + 38) / 18), w = Math.min(1, cc / 15) * (0.8 + 0.2 * Math.min(1, cc / 80));
      if (T < 0 && cc > 0) S = Math.max(S, sWater(T) * w * mixed, 0.04 * w);
      lv.push({ p: l, z: z, T: T, cc: cc, S: S });
    });
    lv.sort(function (x, y) { return x.z - y.z; });
    var cur = json.current || {};
    var gT = cur.temperature_2m != null ? cur.temperature_2m : (lv[0] ? lv[0].T : 0);
    var gr = { z: ground, T: gT, S: sFromRH(gT, cur.relative_humidity_2m || 50), cc: 0 };
    return { ground: gr, levels: lv, pts: [gr].concat(lv), time: ts[best], utcOffset: json.utc_offset_seconds || 0 };
  }
  // T, S, cloud at height z (linear between levels; below the lowest level towards the ground values)
  function at(prof, z) {
    var pts = prof.pts;
    if (z <= pts[0].z) return { T: pts[0].T, S: pts[0].S, cc: 0 };
    for (var i = 1; i < pts.length; i++) {
      if (z <= pts[i].z) {
        var u = (z - pts[i - 1].z) / (pts[i].z - pts[i - 1].z), A = pts[i - 1], B = pts[i];
        return { T: A.T + (B.T - A.T) * u, S: A.S + (B.S - A.S) * u, cc: A.cc + (B.cc - A.cc) * u };
      }
    }
    var L = pts[pts.length - 1];
    return { T: L.T, S: L.S, cc: L.cc };
  }
  // Where the crystal is born. The column is scanned every 100 m for cloud that is supersaturated over ice; of
  // its separate layers the one with the most vapour to give (supersaturation × thickness in its part colder than
  // −4 °C, where ice forms) wins, and the crystal starts at the top of that part. A thin cirrus deck loses to the
  // deep cloud that actually snows. { z } or, with no crystal today, { z: null, why: noCloud | warm | dryAir } from
  // the same scan, so the reason always agrees with the decision.
  function birth(prof) {
    var best = null, layer = null, anyCloud = false, anyCold = false;
    if (!prof.levels.length) return { z: null, why: 'noCloud' };
    for (var z = prof.levels[prof.levels.length - 1].z; z > prof.ground.z - 100; z -= 100) {
      var x = z > prof.ground.z ? at(prof, z) : null, cold = x && x.T <= -4 && x.T >= -40;
      if (x && x.cc > 10) { anyCloud = true; if (cold) anyCold = true; }
      if (x && x.cc > 10 && x.S > 0.005) {
        if (!layer) layer = { score: 0, top: null };
        if (cold) { layer.score += x.S * 100; if (layer.top == null && x.S > 0.02) layer.top = z; }
      } else if (layer) {
        if (layer.top != null && (!best || layer.score > best.score)) best = layer;
        layer = null;
      }
    }
    return best ? { z: best.top } : { z: null, why: !anyCloud ? 'noCloud' : !anyCold ? 'warm' : 'dryAir' };
  }

  return {
    Sim: Sim, sWater: sWater, sFromRH: sFromRH,
    habit: habit, branching: branching, anchored: anchored, plateRate: plateRate, axisRate: axisRate, params: params,
    LEVELS: LEVELS, profileQuery: profileQuery, profile: profile, at: at, birth: birth,
  };
});
