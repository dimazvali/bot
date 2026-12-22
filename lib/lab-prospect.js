// /lab/prospect/ ("Разведка недр"): rooms for two players. Each player's ground is known only here; the
// page gets its own deposits, the results of the drills and, at the end, the other's whole ground.
// Rooms live in memory: a restart ends the games in progress, which is fine for a lab toy.
// The rules are the page's own file, public/lab/prospect/rules.js.
var crypto = require('crypto');
var R = require('../public/lab/prospect/rules.js');

var ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
var MAX_ROOMS = 2000;
var IDLE_MS = 12 * 3600 * 1000;   // a room nobody has looked at for this long is dropped
var HERE_MS = 8000;               // a player who polled within this is "at the table"

// opts: { now() → ms, rng() → [0,1) }
function create(opts) {
  opts = opts || {};
  var now = opts.now || Date.now, rng = opts.rng || Math.random;
  var rooms = new Map();

  function code() {
    for (;;) {
      var c = '';
      for (var k = 0; k < 5; k++) c += ALPHABET[Math.floor(rng() * ALPHABET.length)];
      if (!rooms.has(c)) return c;
    }
  }
  function token() { return crypto.randomBytes(12).toString('hex'); }
  function sweep() {
    var t = now();
    rooms.forEach(function (r, c) { if (t - r.touched > IDLE_MS) rooms.delete(c); });
  }
  function seat() { return { token: token(), deps: null, ready: false, board: null, seen: now(), again: false }; }
  function newRound(r) {
    r.fleet = R.pickFleet(rng, r.theme);
    r.phase = r.seats.length === 2 ? 'place' : 'wait';
    r.shots = [];
    r.winner = null;
    r.seats.forEach(function (s) { s.deps = R.randomLayout(r.fleet, rng); s.ready = false; s.board = null; s.again = false; });
  }
  function find(c, tok) {
    var r = rooms.get(String(c || ''));
    if (!r) return { error: 'room' };
    var s = r.seats.findIndex(function (x) { return x.token === tok; });
    if (s < 0) return { error: 'token' };
    r.touched = r.seats[s].seen = now();
    return { room: r, seat: s };
  }

  function newRoom(theme) {
    sweep();
    if (rooms.size >= MAX_ROOMS) return { error: 'full' };
    var r = { code: code(), v: 1, touched: now(), seats: [seat()], turn: 0, theme: R.themeOf(theme) };
    newRound(r);
    rooms.set(r.code, r);
    return { code: r.code, token: r.seats[0].token, seat: 0, theme: r.theme };
  }

  function join(c) {
    var r = rooms.get(String(c || ''));
    if (!r) return { error: 'room' };
    if (r.seats.length >= 2) return { error: 'taken' };
    r.seats.push(seat());
    r.seats[1].deps = R.randomLayout(r.fleet, rng);
    r.phase = 'place';
    r.touched = now(); r.v++;
    return { code: r.code, token: r.seats[1].token, seat: 1, theme: r.theme };
  }

  function place(c, tok, deps, ready) {
    var f = find(c, tok); if (f.error) return f;
    var r = f.room, s = r.seats[f.seat];
    if (r.phase !== 'place' && r.phase !== 'wait') return { error: 'phase' };
    if (deps != null) {
      deps = Array.isArray(deps) ? deps.map(function (d) { return d && { ore: d.ore, axis: d.axis, x: d.x, y: d.y, z: d.z }; }) : null;
      if (!R.validLayout(r.fleet, deps)) return { error: 'layout' };
      s.deps = deps;
    }
    s.ready = !!ready;
    if (r.seats.length === 2 && r.seats.every(function (x) { return x.ready; })) {
      r.seats.forEach(function (x) { x.board = R.makeBoard(x.deps); });
      r.phase = 'play';
      r.turn = rng() < 0.5 ? 0 : 1;
    }
    r.v++;
    return { ok: true };
  }

  function fire(c, tok, i) {
    var f = find(c, tok); if (f.error) return f;
    var r = f.room;
    if (r.phase !== 'play') return { error: 'phase' };
    if (r.turn !== f.seat) return { error: 'turn' };
    var res = R.fire(r.seats[1 - f.seat].board, Number(i));
    if (!res) return { error: 'cell' };
    res.by = f.seat;
    r.shots.push(res);
    if (res.done) { r.phase = 'over'; r.winner = f.seat; }
    else if (res.res === 'miss') r.turn = 1 - f.seat;   // a strike earns another drill
    r.v++;
    return { ok: true, shot: view(res) };
  }

  function again(c, tok) {
    var f = find(c, tok); if (f.error) return f;
    var r = f.room;
    if (r.phase !== 'over') return { error: 'phase' };
    r.seats[f.seat].again = true;
    if (r.seats.every(function (x) { return x.again; })) newRound(r);
    r.v++;
    return { ok: true };
  }

  function view(s) {
    var o = { i: s.i, res: s.res };
    if (s.res === 'miss') o.halo = s.halo; else { o.ore = s.ore; if (s.sunk) o.sunk = s.sunk; if (s.done) o.done = true; }
    return o;
  }

  // what seat s sees; since = the version it already has (then only { v } when nothing changed)
  function state(c, tok, since) {
    var f = find(c, tok); if (f.error) return f;
    var r = f.room, me = f.seat, s = r.seats[me], other = r.seats[1 - me];
    var t = now();
    var out = {
      v: r.v, seat: me, code: r.code, phase: r.phase, fleet: r.fleet, theme: r.theme,
      oppHere: !!other && t - other.seen < HERE_MS,
    };
    if (Number(since) === r.v) { out.same = true; return out; }
    out.deps = s.deps;
    out.ready = s.ready;
    out.oppJoined = !!other;
    out.oppReady = !!other && other.ready;
    out.turn = r.phase === 'play' ? r.turn === me : null;
    out.mine = r.shots.filter(function (x) { return x.by !== me; }).map(view);     // drilled into my ground
    out.theirs = r.shots.filter(function (x) { return x.by === me; }).map(view);   // my drills into theirs
    if (r.phase === 'over') {
      out.winner = r.winner === me ? 'me' : 'them';
      out.oppDeps = other.deps;
      out.again = s.again; out.oppAgain = other.again;
    }
    return out;
  }

  return { newRoom: newRoom, join: join, place: place, fire: fire, again: again, state: state, _rooms: rooms };
}

module.exports = { create: create };
