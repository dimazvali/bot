// /lab/prospect/ ("Разведка недр"): the rules, shared by the page (window.ProspectRules) and the server
// (require, lib/lab-prospect.js runs the two-player rooms with them).
//
// The ground is a 6×6×6 block: x and y run along the surface, z is the depth (horizon 0 is the top one).
// A cell is one number, i = x + 6y + 36z. A deposit lies along one axis: 0 = x, 1 = y (both horizontal),
// 2 = z (vertical). Each ore has its natural lie: seams of sediment lie flat ('h'), veins and water columns
// go down ('v'), the copper stockwork lies any way ('any'). Deposits never touch, not even by a corner.
// A drill into empty rock still tells whether ore sits in one of the six cells next to it (the "halo").
// Two themes share the rules: the ores of Georgia, and what lies under Tbilisi. A thing under the city may
// also keep to a band of depth (band: [top, bottom] horizons): cables lie shallow, the metro deep.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ProspectRules = api;
})(this, function () {
  var N = 6, CELLS = N * N * N;
  var ORES = {
    mn: { size: 5, lie: 'h' },        // manganese, Chiatura
    cu: { size: 4, lie: 'any' },      // copper, Madneuli
    coal: { size: 3, lie: 'h' },      // coal, Tkibuli
    diatom: { size: 3, lie: 'h' },    // diatomite, Kisatibi
    as: { size: 3, lie: 'v' },        // arsenic (realgar), Lukhumi
    bent: { size: 3, lie: 'h' },      // bentonite, Askana
    au: { size: 2, lie: 'v' },        // gold, Sakdrisi
    borjomi: { size: 2, lie: 'v' },   // mineral water, Borjomi
  };
  // under Tbilisi; horizons are 2, 5, 10, 20, 40, 60 m deep (themes.js), band = the horizons a thing keeps to
  var TBILISI = {
    metro: { size: 5, lie: 'h', band: [3, 5] },     // metro tunnel, 20–60 m
    river: { size: 4, lie: 'h', band: [1, 3] },     // a river in a culvert
    nkvd: { size: 4, lie: 'h', band: [2, 4] },      // the NKVD tunnel of legend
    water: { size: 3, lie: 'h', band: [0, 1] },     // water main
    sewer: { size: 3, lie: 'h', band: [1, 2] },     // sewer
    cable: { size: 3, lie: 'h', band: [0, 1] },     // power or telephone cable
    shelter: { size: 3, lie: 'any', band: [1, 3] }, // Soviet bomb shelter
    dig: { size: 3, lie: 'any', band: [1, 3] },     // a find worth digging up
    press: { size: 2, lie: 'v', band: [0, 3] },     // the well of the Avlabari printing press
    spring: { size: 2, lie: 'v', band: [3, 5] },    // sulphur spring
  };
  Object.keys(TBILISI).forEach(function (k) { ORES[k] = TBILISI[k]; });
  // the Black Sea off Georgia (page /lab/hamsi/); layers 0–10, 10–25, 25–45, 45–70, 70–100, 100–150 m,
  // below that hydrogen sulphide and no life
  var SEA = {
    hamsi: { size: 5, lie: 'any', band: [0, 4] },    // anchovy school; a school may also stack, fish over fish
    stavrida: { size: 4, lie: 'any', band: [2, 5] },   // horse mackerel
    sprat: { size: 3, lie: 'any', band: [2, 5] },    // sprat, rises at night
    whiting: { size: 3, lie: 'any', band: [3, 5] },    // whiting
    bonito: { size: 3, lie: 'any', band: [0, 2] },     // bonito
    bluefish: { size: 3, lie: 'any', band: [0, 2] },   // bluefish
    mnemio: { size: 3, lie: 'v', band: [0, 3] },     // Mnemiopsis comb jelly
    mullet: { size: 2, lie: 'any', band: [4, 5] },     // red mullet
    turbot: { size: 2, lie: 'h', band: [5, 5] },     // turbot, on the bottom
  };
  Object.keys(SEA).forEach(function (k) { ORES[k] = SEA[k]; });
  // one item from each slot per game: sizes 5, 4, 3, 3, 2 — seventeen cells, as in the classic game
  var THEMES = {
    georgia: [['mn'], ['cu'], ['coal', 'diatom'], ['as', 'bent'], ['au', 'borjomi']],
    sea: [['hamsi'], ['stavrida'], ['sprat', 'whiting'], ['bonito', 'bluefish', 'mnemio'], ['mullet', 'turbot']],
    tbilisi: [['metro'], ['river', 'nkvd'], ['water', 'sewer', 'cable'], ['shelter', 'dig'], ['press', 'spring']],
  };
  var SLOTS = THEMES.georgia;

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function pick(arr, rng) { return arr[Math.floor(rng() * arr.length)]; }

  function xyz(i) { return [i % N, Math.floor(i / N) % N, Math.floor(i / (N * N))]; }
  function idx(x, y, z) { return x + N * y + N * N * z; }
  function inside(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < N && y < N && z < N; }
  function axesOf(ore) { var l = ORES[ore].lie; return l === 'h' ? [0, 1] : l === 'v' ? [2] : [0, 1, 2]; }

  function band(ore) { return ORES[ore].band || [0, N - 1]; }

  // the cells of a deposit {ore, x, y, z, axis}, or null when it sticks out of the block or out of its band
  function cellsOf(d) {
    var o = ORES[d.ore]; if (!o) return null;
    var out = [], b = band(d.ore);
    for (var k = 0; k < o.size; k++) {
      var x = d.x + (d.axis === 0 ? k : 0), y = d.y + (d.axis === 1 ? k : 0), z = d.z + (d.axis === 2 ? k : 0);
      if (!inside(x, y, z) || z < b[0] || z > b[1]) return null;
      out.push(idx(x, y, z));
    }
    return out;
  }
  function around(i, faces) {
    var p = xyz(i), out = [];
    for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) for (var dz = -1; dz <= 1; dz++) {
      if (!dx && !dy && !dz) continue;
      if (faces && Math.abs(dx) + Math.abs(dy) + Math.abs(dz) !== 1) continue;
      var x = p[0] + dx, y = p[1] + dy, z = p[2] + dz;
      if (inside(x, y, z)) out.push(idx(x, y, z));
    }
    return out;
  }

  function themeOf(t) { return THEMES[t] ? t : 'georgia'; }
  function pickFleet(rng, theme) { return THEMES[themeOf(theme)].map(function (s) { return pick(s, rng); }); }

  // deps must be the fleet in order, each lying along an axis its ore allows, inside, not touching
  function validLayout(fleet, deps) {
    if (!Array.isArray(deps) || deps.length !== fleet.length) return false;
    var taken = new Int8Array(CELLS).fill(-1);
    for (var k = 0; k < deps.length; k++) {
      var d = deps[k];
      if (!d || d.ore !== fleet[k] || axesOf(d.ore).indexOf(d.axis) < 0) return false;
      if (![d.x, d.y, d.z].every(function (v) { return Number.isInteger(v); })) return false;
      var cs = cellsOf(d); if (!cs) return false;
      for (var c = 0; c < cs.length; c++) {
        if (taken[cs[c]] !== -1) return false;
        var nb = around(cs[c]);
        for (var j = 0; j < nb.length; j++) if (taken[nb[j]] !== -1 && taken[nb[j]] !== k) return false;
      }
      cs.forEach(function (i) { taken[i] = k; });
    }
    return true;
  }

  function randomLayout(fleet, rng) {
    for (var attempt = 0; attempt < 200; attempt++) {
      var deps = [], ok = true;
      for (var k = 0; k < fleet.length && ok; k++) {
        var placed = false;
        for (var t = 0; t < 300 && !placed; t++) {
          var b = band(fleet[k]);
          var d = { ore: fleet[k], axis: pick(axesOf(fleet[k]), rng), x: Math.floor(rng() * N), y: Math.floor(rng() * N), z: b[0] + Math.floor(rng() * (b[1] - b[0] + 1)) };
          if (cellsOf(d) && validLayout(fleet.slice(0, k + 1), deps.concat([d]))) { deps.push(d); placed = true; }
        }
        ok = placed;
      }
      if (ok) return deps;
    }
    throw new Error('no layout');
  }

  // a deposit moved so that it starts at cell i, or pushed back along its axis until it fits
  function moveTo(d, i, axis) {
    var p = xyz(i), size = ORES[d.ore].size;
    var m = { ore: d.ore, axis: axis == null ? d.axis : axis, x: p[0], y: p[1], z: p[2] };
    var key = ['x', 'y', 'z'][m.axis], b = band(d.ore);
    m[key] = Math.min(m[key], N - size);
    m.z = Math.max(b[0], Math.min(m.z, b[1] - (m.axis === 2 ? size - 1 : 0)));
    return m;
  }

  // a hidden field: who owns each cell and what has been drilled
  function makeBoard(deps) {
    var owner = new Int8Array(CELLS).fill(-1);
    deps.forEach(function (d, k) { cellsOf(d).forEach(function (i) { owner[i] = k; }); });
    return { deps: deps, owner: owner, shot: new Uint8Array(CELLS), hits: deps.map(function () { return 0; }), left: deps.length };
  }

  // drill cell i. → { i, res: 'miss'|'hit', halo (on a miss), ore, dep (index), sunk (the deposit, when the
  // last cell of it is found), done (no deposits left) } or null for a cell drilled before / out of range
  function fire(b, i) {
    if (!Number.isInteger(i) || i < 0 || i >= CELLS || b.shot[i]) return null;
    var k = b.owner[i];
    if (k < 0) {
      b.shot[i] = 1;
      return { i: i, res: 'miss', halo: around(i, true).some(function (j) { return b.owner[j] >= 0; }) };
    }
    b.shot[i] = 2;
    var d = b.deps[k], out = { i: i, res: 'hit', ore: d.ore, dep: k };
    if (++b.hits[k] === ORES[d.ore].size) { out.sunk = d; b.left--; }
    out.done = b.left === 0;
    return out;
  }

  // What one player knows of the other's ground, built from the results of fire() in order.
  function makeKnowledge(fleet) {
    return { fleet: fleet, shot: new Uint8Array(CELLS), halo: new Uint8Array(CELLS), ore: {}, hitsOf: {}, sunk: [], shots: [] };
  }
  function learn(kn, r) {
    kn.shots.push(r);
    kn.shot[r.i] = r.res === 'hit' ? 2 : 1;
    if (r.res === 'miss') kn.halo[r.i] = r.halo ? 1 : 2;
    else {
      kn.ore[r.i] = r.ore;
      (kn.hitsOf[r.ore] = kn.hitsOf[r.ore] || []).push(r.i);
      if (r.sunk) kn.sunk.push(r.sunk);
    }
  }

  // The computer's drill. Counts every way each deposit still in the ground could lie, given everything
  // drilled so far, and picks the cell most of them cover. 'easy' drills at random until it strikes ore.
  // Cells that surely hold no ore, from what has been drilled (1 = empty; drilled misses included):
  //  • the six cells next to a miss that showed no halo;
  //  • all 26 cells around a deposit worked out (deposits never touch);
  //  • the 20 edge and corner neighbours of any struck cell: its own deposit runs straight through faces,
  //    and another deposit may not touch it;
  //  • the face neighbours of a struck cell across the deposit's lie, once the lie is known — from two
  //    strikes in a row, or from the ore itself (a vein goes down, so nothing beside it; a seam lies flat,
  //    so nothing above or below it).
  function knownEmpty(kn) {
    var empty = new Uint8Array(CELLS), i;
    for (i = 0; i < CELLS; i++) {
      if (kn.shot[i] === 1) empty[i] = 1;
      if (kn.halo[i] === 2) around(i, true).forEach(function (j) { empty[j] = 1; });
    }
    kn.sunk.forEach(function (d) { var cs = cellsOf(d); cs.forEach(function (c) { around(c).forEach(function (j) { if (cs.indexOf(j) < 0) empty[j] = 1; }); }); });
    Object.keys(kn.hitsOf).forEach(function (ore) {
      var hits = kn.hitsOf[ore], axes = axesOf(ore);
      if (hits.length > 1) {
        var a = xyz(hits[0]), b = xyz(hits[1]);
        axes = [a[0] !== b[0] ? 0 : a[1] !== b[1] ? 1 : 2];
      }
      hits.forEach(function (h) {
        var p = xyz(h);
        around(h).forEach(function (j) {
          var q = xyz(j), d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
          var moved = d.filter(function (v) { return v !== 0; }).length;
          if (moved > 1) empty[j] = 1;                                   // edge or corner
          else if (axes.indexOf(d[0] ? 0 : d[1] ? 1 : 2) < 0) empty[j] = 1;   // across the lie
        });
      });
    });
    return empty;
  }

  function choose(kn, rng, level) {
    var empty = knownEmpty(kn), i;
    var sunkOres = kn.sunk.map(function (d) { return d.ore; });
    var open = kn.fleet.filter(function (o) { return sunkOres.indexOf(o) < 0; });
    var chasing = open.some(function (o) { return kn.hitsOf[o]; });
    var unknown = [];
    for (i = 0; i < CELLS; i++) if (!kn.shot[i] && !empty[i]) unknown.push(i);
    if (!unknown.length) for (i = 0; i < CELLS; i++) if (!kn.shot[i]) unknown.push(i);
    if (level === 'easy' && !chasing) return pick(unknown, rng);

    var score = new Float64Array(CELLS);
    open.forEach(function (ore) {
      var mine = kn.hitsOf[ore] || [];
      if (chasing && !mine.length) return;   // finish a struck deposit first
      var size = ORES[ore].size;
      axesOf(ore).forEach(function (axis) {
        for (var z = 0; z < N; z++) for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
          var cs = cellsOf({ ore: ore, axis: axis, x: x, y: y, z: z });
          if (!cs) continue;
          var bad = false, covered = 0, w = 1;
          for (var c = 0; c < size && !bad; c++) {
            var ci = cs[c];
            if (empty[ci] || (kn.shot[ci] === 2 && kn.ore[ci] !== ore)) bad = true;
            else if (kn.shot[ci] === 2) covered++;
            // no touching another ore already struck
            else around(ci).forEach(function (j) { if (kn.shot[j] === 2 && kn.ore[j] !== ore) bad = true; });
          }
          if (bad || covered < mine.length) continue;
          // a halo next to the lie makes it likelier
          cs.forEach(function (ci) { around(ci, true).forEach(function (j) { if (kn.halo[j] === 1) w *= 1.6; }); });
          cs.forEach(function (ci) { if (!kn.shot[ci]) score[ci] += w; });
        }
      });
    });
    var best = -1, bestCells = [];
    unknown.forEach(function (ci) {
      var s = score[ci] * (0.92 + 0.16 * rng());
      if (s > best + 1e-9) { best = s; bestCells = [ci]; } else if (Math.abs(s - best) <= 1e-9) bestCells.push(ci);
    });
    return best > 0 ? pick(bestCells, rng) : pick(unknown, rng);
  }

  return {
    N: N, CELLS: CELLS, ORES: ORES, SLOTS: SLOTS, THEMES: THEMES, themeOf: themeOf, band: band, mulberry32: mulberry32, xyz: xyz, idx: idx, axesOf: axesOf,
    cellsOf: cellsOf, around: around, pickFleet: pickFleet, validLayout: validLayout, randomLayout: randomLayout,
    moveTo: moveTo, makeBoard: makeBoard, fire: fire, makeKnowledge: makeKnowledge, learn: learn, knownEmpty: knownEmpty, choose: choose,
  };
});
