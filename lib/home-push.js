'use strict';
// Web push of home.dimazvali.com. One document per browser (homePush/{hash of its address}): a person
// may have several. The number of them is kept on the account as pushDevices.
var crypto = require('crypto');
var webpush = require('web-push');
var users = require('./home-users');
var i18n = require('./home-i18n');

var MAX_DEVICES = 10;
var TTL = 6 * 60 * 60; // seconds; a phone switched on the next day should not ring about yesterday
// We post to the address the browser gives, so only the push services themselves are allowed.
var SERVICES = /(^|\.)(fcm\.googleapis\.com|google\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

var _db = null;
var _keys = null;
var _send = function(sub, payload, opts) { return webpush.sendNotification(sub, payload, opts); };

// opts: { db, publicKey, privateKey, send? (tests) }
function init(opts) {
  _db = opts.db;
  _keys = opts.publicKey && opts.privateKey ? { subject: 'https://home.dimazvali.com', publicKey: opts.publicKey, privateKey: opts.privateKey } : null;
  if (opts.send) _send = opts.send;
  if (!_keys) console.log('[home-push] HOME_VAPID_PUBLIC and HOME_VAPID_PRIVATE are not set, push is off');
}
function devices() { return _db.collection('homePush'); }
function publicKey() { return _keys ? _keys.publicKey : null; }
function idOf(endpoint) { return crypto.createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 40); }

// What the browser sent → { endpoint, keys } | null
function clean(sub) {
  var url;
  try { url = new URL(sub.endpoint); } catch (e) { return null; }
  if (url.protocol !== 'https:' || url.port || !SERVICES.test(url.hostname) || sub.endpoint.length > 1000) return null;
  var p256dh = sub.keys && sub.keys.p256dh;
  var auth = sub.keys && sub.keys.auth;
  if (typeof p256dh !== 'string' || typeof auth !== 'string') return null;
  if (Buffer.from(p256dh, 'base64url').length !== 65 || Buffer.from(auth, 'base64url').length !== 16) return null;
  return { endpoint: sub.endpoint, keys: { p256dh: p256dh, auth: auth } };
}

async function list(uid) {
  var snap = await devices().where('uid', '==', uid).get();
  return snap.docs.map(function(d) { return Object.assign({ id: d.id }, d.data()); }).sort(function(a, b) { return a.createdAt - b.createdAt; });
}

async function recount(uid) {
  if (await users.getUserById(uid)) await users.setPushDevices(uid, (await list(uid)).length);
}

// → 'new' | 'known' | 'invalid'. A browser belongs to whoever signed in there last.
async function subscribe(uid, input, now) {
  var sub = clean(input || {});
  if (!sub) return 'invalid';
  var ref = devices().doc(idOf(sub.endpoint));
  var old = await ref.get();
  var before = old.exists ? old.data().uid : null;
  await ref.set({ uid: uid, sub: sub, createdAt: before === uid ? old.data().createdAt : now || Date.now() });
  var all = await list(uid);
  for (var d of all.slice(0, Math.max(0, all.length - MAX_DEVICES))) await devices().doc(d.id).delete();
  await recount(uid);
  if (before && before !== uid) await recount(before);
  return before === uid ? 'known' : 'new';
}

async function unsubscribe(uid, endpoint) {
  var ref = devices().doc(idOf(endpoint));
  var doc = await ref.get();
  if (doc.exists && doc.data().uid === uid) await ref.delete();
  await recount(uid);
}

// msg: { lang, title, text, url, occId? } → true when at least one device took it
async function send(user, msg) {
  if (!_keys) return false;
  var all = await list(user.id);
  var tr = i18n.translator(msg.lang);
  var path = new URL(msg.url).pathname;
  var payload = JSON.stringify({
    title: msg.title, body: msg.text, path: path, lang: tr.lang,
    tag: msg.occId || path, // the next reminder of a chore takes the place of the previous one
    occId: msg.occId || null, done: tr('✅ Выполнено'),
  });
  var gone = false;
  var results = await Promise.all(all.map(async function(d) {
    try {
      await _send(d.sub, payload, { vapidDetails: _keys, TTL: TTL, urgency: 'high', timeout: 15000 });
      return true;
    } catch (e) {
      // the browser has taken the permission back or the site was removed from the phone
      if (e.statusCode === 404 || e.statusCode === 410) { gone = true; await devices().doc(d.id).delete(); }
      else console.error('[home-push] send:', e.statusCode || '', e.message);
      return false;
    }
  }));
  if (gone) await recount(user.id);
  return results.some(Boolean);
}

module.exports = { init: init, publicKey: publicKey, subscribe: subscribe, unsubscribe: unsubscribe, send: send };
