'use strict';
// Accounts of home.dimazvali.com. Google, email and Telegram are equal ways to sign in; the first
// sign-in creates the account, the others can be linked later from the profile.
var crypto = require('crypto');
var base = require('./tbilisi-events-users'); // pure helpers only: normalizeEmail, safeNext, sameOrigin, wantsJson

var _db = null;
function init(db) { _db = db; }

var MIN = 60 * 1000;
var EMAIL_TTL = 15 * MIN;
var TG_TTL = 10 * MIN;
var MAX_ATTEMPTS = 5;
var MAX_PER_HOUR = 5;
var MAX_PER_DAY = 15;
var SESSION_COOKIE = 'homeUser';
var PENDING_COOKIE = 'homeLogin';
var SESSION_MS = 90 * 24 * 60 * MIN;

function users() { return _db.collection('homeUsers'); }
function tokens() { return _db.collection('homeLoginTokens'); }
function withId(doc) { return doc.exists ? Object.assign({ id: doc.id }, doc.data()) : null; }
function random(bytes) { return crypto.randomBytes(bytes).toString('hex'); }
function hash(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function isRequestId(id) { return /^[a-f0-9]{32}$/.test(String(id || '')); }
function isEmail(e) { return /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(e) && e.length <= 200; }
function cleanName(s) { return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60); }

async function findBy(field, value) {
  if (!value) return null;
  var snap = await users().where(field, '==', value).limit(1).get();
  return snap.empty ? null : withId(snap.docs[0]);
}

async function getUserById(id) {
  return id && /^[A-Za-z0-9]+$/.test(id) ? withId(await users().doc(id).get()) : null;
}
function getUserByTg(tgId) { return findBy('tgUserId', String(tgId || '')); }

// ---------------- sign in ----------------
// identity: { kind: 'google', sub, email, name, picture } | { kind: 'email', email }
//         | { kind: 'telegram', id, name, username }. Every one is already verified by the caller.
async function findHolder(identity) {
  if (identity.kind === 'google') return (await findBy('googleId', identity.sub)) || findBy('email', base.normalizeEmail(identity.email));
  if (identity.kind === 'email') return findBy('email', base.normalizeEmail(identity.email));
  return getUserByTg(identity.id);
}

// Fields that attach the identity to `user` (an existing doc, or {} for a new account).
function identityPatch(identity, user) {
  if (identity.kind === 'email') return { email: base.normalizeEmail(identity.email) };
  var patch = { name: user.name || cleanName(identity.name) };
  if (identity.kind === 'google') {
    patch.googleId = identity.sub;
    patch.picture = user.picture || identity.picture || null;
    // an address removed in the profile stays removed on the next Google sign-in
    if (!user.email && user.googleId !== identity.sub) patch.email = base.normalizeEmail(identity.email);
  } else {
    patch.tgUserId = String(identity.id);
    patch.tgUsername = identity.username || null;
    patch.tgBlocked = false;
  }
  return patch;
}

// A new account comes back with isNew: true (not stored).
// Read-then-write like the other account libs here: two truly simultaneous first sign-ins of one
// person could create two accounts.
async function login(identity, now) {
  now = now || Date.now();
  var user = await findHolder(identity);
  if (user) {
    await users().doc(user.id).update(Object.assign(identityPatch(identity, user), { lastLoginAt: now }));
    return getUserById(user.id);
  }
  var ref = await users().add(Object.assign(
    { name: '', picture: null, email: null, googleId: null, tgUserId: null, tgBlocked: false, createdAt: now, lastLoginAt: now },
    identityPatch(identity, {})
  ));
  return Object.assign(await getUserById(ref.id), { isNew: true });
}

// Attaches another way to sign in. One that belongs to somebody else's account moves here only when
// that account is unused (isIdle), otherwise → { ok: false, reason: 'taken' }.
async function link(uid, identity, isIdle) {
  var user = await getUserById(uid);
  if (!user) return { ok: false, reason: 'no_user' };
  var holder = await findHolder(identity);
  if (holder && holder.id !== uid) {
    if (!(await isIdle(holder.id))) return { ok: false, reason: 'taken' };
    await users().doc(holder.id).delete();
    await _db.collection('homeAvatars').doc(holder.id).delete();
  }
  await users().doc(uid).update(identityPatch(identity, user));
  return { ok: true, user: await getUserById(uid) };
}

var METHOD_FIELDS = { google: 'googleId', email: 'email', telegram: 'tgUserId' };
function methods(user) {
  return Object.keys(METHOD_FIELDS).filter(function(k) { return !!user[METHOD_FIELDS[k]]; });
}

async function unlink(uid, kind) {
  var user = await getUserById(uid);
  if (!user || !Object.prototype.hasOwnProperty.call(METHOD_FIELDS, kind)) return { ok: false, reason: 'no_user' };
  var left = methods(user).filter(function(k) { return k !== kind; });
  if (!left.length) return { ok: false, reason: 'last' };
  var patch = {};
  patch[METHOD_FIELDS[kind]] = null;
  await users().doc(uid).update(patch);
  return { ok: true };
}

async function rename(uid, name) {
  var n = cleanName(name);
  if (!n) return false;
  await users().doc(uid).update({ name: n });
  return true;
}

async function setLang(uid, lang) { await users().doc(uid).update({ lang: lang }); }

// see lib/home-avatars.js for the meaning of the value
async function setAvatar(uid, avatar) { await users().doc(uid).update({ avatar: avatar }); }

async function setPushDevices(uid, count) { await users().doc(uid).update({ pushDevices: count }); }

async function setTgBlocked(uid, blocked) { await users().doc(uid).update({ tgBlocked: !!blocked }); }

// ---------------- email: one letter carries a link and a 6-digit code ----------------
// opts: { next, purpose: 'login'|'link', uid }
// → { id, link, code } | { limited: true } | { invalid: true }. Only `id` may reach the browser: the
// link secret and the code prove access to the mailbox, and a signed cookie is readable by its owner.
async function issueEmail(email, opts, now) {
  now = now || Date.now();
  var e = base.normalizeEmail(email);
  if (!isEmail(e)) return { invalid: true };
  var snap = await tokens().where('email', '==', e).get();
  var ages = snap.docs.map(function(d) { return now - d.data().createdAt; });
  function within(ms) { return ages.filter(function(a) { return a < ms; }).length; }
  if (within(MIN) || within(60 * MIN) >= MAX_PER_HOUR || within(24 * 60 * MIN) >= MAX_PER_DAY) return { limited: true };
  var id = random(16);
  var secret = random(16);
  var code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await tokens().doc(id).set({
    kind: 'email', email: e, purpose: opts.purpose || 'login', uid: opts.uid || null, next: base.safeNext(opts.next),
    secretHash: hash(id + secret), codeHash: hash(id + code), attempts: 0, status: 'pending', createdAt: now, expiresAt: now + EMAIL_TTL,
  });
  return { id: id, link: id + '.' + secret, code: code };
}

// Shared by the link and the code. → { ok, email, purpose, uid, next } | { ok: false, reason }
// sessionUid: a linking request can only be finished by the account that started it, otherwise a
// forwarded letter would attach somebody's mailbox to a stranger's account.
function redeemEmail(id, matches, sessionUid, now) {
  now = now || Date.now();
  if (!isRequestId(id)) return Promise.resolve({ ok: false, reason: 'expired' });
  var ref = tokens().doc(id);
  return _db.runTransaction(async function(tx) {
    var t = withId(await tx.get(ref));
    if (!t || t.kind !== 'email' || t.status !== 'pending' || t.expiresAt < now) return { ok: false, reason: 'expired' };
    if (t.attempts >= MAX_ATTEMPTS) return { ok: false, reason: 'attempts' };
    if (!matches(t)) {
      tx.update(ref, { attempts: t.attempts + 1 });
      return { ok: false, reason: t.attempts + 1 >= MAX_ATTEMPTS ? 'attempts' : 'code' };
    }
    if (t.purpose === 'link' && t.uid !== sessionUid) return { ok: false, reason: 'session' };
    tx.update(ref, { status: 'used' });
    return { ok: true, email: t.email, purpose: t.purpose, uid: t.uid, next: t.next };
  });
}

function redeemEmailLink(token, sessionUid, now) {
  var parts = String(token || '').split('.');
  return redeemEmail(parts[0], function(t) { return t.secretHash === hash(parts[0] + parts[1]); }, sessionUid, now);
}

function redeemEmailCode(id, code, sessionUid, now) {
  var digits = String(code || '').replace(/\D/g, '');
  return redeemEmail(id, function(t) { return t.codeHash === hash(id + digits); }, sessionUid, now);
}

// ---------------- Telegram: the bot confirms, the browser that asked collects ----------------
// checkCode is shown on the site and in the bot, so nobody confirms a sign-in they did not start.
async function issueTelegram(opts, now) {
  now = now || Date.now();
  var id = random(16);
  var checkCode = String(crypto.randomInt(10, 100));
  await tokens().doc(id).set({
    kind: 'telegram', purpose: opts.purpose || 'login', uid: opts.uid || null, next: base.safeNext(opts.next),
    lang: opts.lang || null, checkCode: checkCode, status: 'pending', createdAt: now, expiresAt: now + TG_TTL,
  });
  return { id: id, checkCode: checkCode };
}

async function peekTelegram(id, now) {
  if (!isRequestId(id)) return null;
  var t = withId(await tokens().doc(id).get());
  if (!t || t.kind !== 'telegram' || t.status === 'used' || t.expiresAt < (now || Date.now())) return null;
  return t;
}

// from: the Telegram user who pressed the button in the bot
async function confirmTelegram(id, from, now) {
  var t = await peekTelegram(id, now);
  if (!t || t.status !== 'pending' || !from || !from.id) return false;
  var name = [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || '';
  await tokens().doc(id).update({ status: 'ok', tg: { id: String(from.id), name: name, username: from.username || null } });
  return true;
}

// → { status: 'pending'|'expired' } | { status: 'ok', identity, purpose, uid, next }, the last one once
function claimTelegram(id, sessionUid, now) {
  now = now || Date.now();
  if (!isRequestId(id)) return Promise.resolve({ status: 'expired' });
  var ref = tokens().doc(id);
  return _db.runTransaction(async function(tx) {
    var t = withId(await tx.get(ref));
    if (!t || t.kind !== 'telegram' || t.status === 'used' || t.expiresAt < now) return { status: 'expired' };
    if (t.status !== 'ok') return { status: 'pending' };
    if (t.purpose === 'link' && t.uid !== sessionUid) return { status: 'expired' };
    tx.update(ref, { status: 'used' });
    return { status: 'ok', identity: Object.assign({ kind: 'telegram' }, t.tg), purpose: t.purpose, uid: t.uid, next: t.next };
  });
}

// Old requests are kept for two days because the hourly and daily limits count them.
async function cleanupTokens(now) {
  var snap = await tokens().where('createdAt', '<=', (now || Date.now()) - 2 * 24 * 60 * MIN).get();
  await Promise.all(snap.docs.map(function(d) { return tokens().doc(d.id).delete(); }));
}

// ---------------- session ----------------
function cookieOptions(maxAge) {
  return { signed: true, httpOnly: true, sameSite: 'lax', secure: process.env.develop !== 'true', maxAge: maxAge };
}
function setSession(res, user) { res.cookie(SESSION_COOKIE, JSON.stringify({ home: user.id }), cookieOptions(SESSION_MS)); }
function clearSession(res) { res.clearCookie(SESSION_COOKIE); }
function setPending(res, id) { res.cookie(PENDING_COOKIE, id, cookieOptions(EMAIL_TTL)); }
function getPending(req) { return (req.signedCookies && req.signedCookies[PENDING_COOKIE]) || null; }
function clearPending(res) { res.clearCookie(PENDING_COOKIE); }

// The account is read on every request, so a rename or a merged account shows up at once.
async function attachUser(req, res, next) {
  res.locals.user = null;
  var raw = req.signedCookies && req.signedCookies[SESSION_COOKIE];
  if (!raw) return next();
  var uid = null;
  try { uid = JSON.parse(raw).home; } catch (e) { /* malformed cookie: signed out */ }
  try { res.locals.user = typeof uid === 'string' ? await getUserById(uid) : null; } catch (e) { return next(e); }
  next();
}

function requireUser(req, res, next) {
  var user = res.locals.user;
  var json = base.wantsJson(req);
  if (!user) {
    if (json) return res.status(401).json({ error: res.locals.tr('Войдите, чтобы продолжить.') });
    return res.redirect('/login?next=' + encodeURIComponent(base.safeNext(req.originalUrl)));
  }
  // people who came by email have no name yet, and the others need to see who did the chore
  if (!user.name && !json) return res.redirect('/welcome?next=' + encodeURIComponent(base.safeNext(req.originalUrl)));
  next();
}

async function listAll() { return (await users().get()).docs.map(withId); }

module.exports = {
  init: init,
  listAll: listAll,
  getUserById: getUserById,
  getUserByTg: getUserByTg,
  login: login,
  link: link,
  unlink: unlink,
  methods: methods,
  rename: rename,
  setLang: setLang,
  setTgBlocked: setTgBlocked,
  setAvatar: setAvatar,
  setPushDevices: setPushDevices,
  issueEmail: issueEmail,
  redeemEmailLink: redeemEmailLink,
  redeemEmailCode: redeemEmailCode,
  issueTelegram: issueTelegram,
  peekTelegram: peekTelegram,
  confirmTelegram: confirmTelegram,
  claimTelegram: claimTelegram,
  cleanupTokens: cleanupTokens,
  setSession: setSession,
  clearSession: clearSession,
  setPending: setPending,
  getPending: getPending,
  clearPending: clearPending,
  attachUser: attachUser,
  requireUser: requireUser,
  safeNext: base.safeNext,
  sameOrigin: base.sameOrigin,
};
