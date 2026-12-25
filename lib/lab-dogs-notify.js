'use strict';
// Telegram alerts for Bark & Order (/lab/dogs/), the same bot and chat as the blackout ones (lib/it-blackout-notify.js):
//   • a mission started: at most once per device and mission per 30 min (restarts come in bursts),
//     at most 30 start alerts an hour overall;
//   • a player left a mark on a board (a scent corner or a tree), with the link to delete it.
// Production host only (dimazvali.com): localhost and previews stay silent.
var tg = require('./photo-404');
var ipInfo = require('./ip-info');

var START_DEDUPE_MS = 30 * 60 * 1000;
var WINDOW_MS = 60 * 60 * 1000;
var MAX_STARTS_PER_WINDOW = 30;
var GAME_URL = 'https://dimazvali.com/lab/dogs/';
var MISSIONS = { sololaki: 'Сололаки', lisi: 'Лиси', rustaveli: 'Руставели' };
// a board id's map letter (cornerId in scripts/lab-dogs/src/rules.ts) → the mission
var BOARD_MAPS = { s: 'sololaki', l: 'lisi', r: 'rustaveli' };

function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function isProduction(req) { return /^(www\.)?dimazvali\.com$/i.test((req && req.hostname) || ''); }
function deviceKind(ua) { return /Mobi|Android|iPhone|iPad/i.test(ua || '') ? '📱 телефон' : '💻 компьютер'; }
function missionUrl(m) { return GAME_URL + (m && m !== 'sololaki' ? '?m=' + m : ''); }

// opts (for tests): send(text), ipLine(ip) → Promise<string>, now() → ms, production(req) → bool
function create(opts) {
  opts = opts || {};
  var send = opts.send || tg.sendTelegram;
  var ipLine = opts.ipLine || ipInfo.htmlLine;
  var now = opts.now || Date.now;
  var production = opts.production || isProduction;
  var seen = new Map(); // device|mission -> last start alert
  var sent = [];        // start alerts in the current window

  function dispatch(head, req) {
    return Promise.resolve(ipLine(ipInfo.fromReq(req))).catch(function () { return ''; })
      .then(function (line) { return send(head + line); })
      .catch(function (e) { console.error('[lab-dogs-notify]', e && e.message); });
  }

  // body: { mission, deviceId, plays (starts on this device, this one included), lang, resumed }; true when an alert goes out
  function start(req, body) {
    if (!production(req)) return false;
    body = body || {};
    var mission = MISSIONS[body.mission] ? body.mission : 'sololaki';
    var t = now();
    var key = (String(body.deviceId || '').slice(0, 64) || ipInfo.fromReq(req)) + '|' + mission;
    var last = seen.get(key);
    if (last !== undefined && t - last < START_DEDUPE_MS) return false;
    sent = sent.filter(function (x) { return t - x < WINDOW_MS; });
    if (sent.length >= MAX_STARTS_PER_WINDOW) return false;
    seen.set(key, t);
    sent.push(t);
    if (seen.size > 2000) seen.forEach(function (v, k) { if (t - v > START_DEDUPE_MS) seen.delete(k); });

    var plays = Number(body.plays);
    var which = body.resumed ? 'продолжение сохранённой игры'
      : plays === 1 ? 'первая игра на этом устройстве'
      : Number.isInteger(plays) && plays > 1 ? 'игра №' + plays + ' на этом устройстве' : 'новая игра';
    var lang = { en: 'EN', ka: 'KA' }[body.lang] || 'RU';
    dispatch('<b>🐾 Bark &amp; Order · ' + MISSIONS[mission] + ': ' + which + '</b>\n'
      + lang + ' · ' + deviceKind(req.headers && req.headers['user-agent']) + '\n'
      + missionUrl(mission), req);
    return true;
  }

  // a mark left on board `corner` (r-x-z, l-x-z, s-x-z); mark: { name, text }
  function mark(req, corner, m) {
    if (!production(req)) return false;
    var mission = BOARD_MAPS[String(corner || '').charAt(0)];
    send('<b>🐾 Bark &amp; Order · ' + (MISSIONS[mission] || '?') + ': новая метка</b>\n'
      + esc(m.name) + ': «' + esc(m.text) + '»\n'
      + 'Доска ' + esc(corner) + ' · ' + missionUrl(mission) + '\n'
      + 'Удалить: https://it.dimazvali.com/admin/dogs')
      .catch(function (e) { console.error('[lab-dogs-notify] mark:', e && e.message); });
    return true;
  }

  return { start: start, mark: mark };
}

module.exports = { create: create, isProduction: isProduction };
