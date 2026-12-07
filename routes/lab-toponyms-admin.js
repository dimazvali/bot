'use strict';
// dimazvali.com/lab/toponyms/admin/ — "Что в имени": visitors' notes and the admins' corrections
// (translations of place names, false friends taken out of a word). Same admins as /lab/streets/admin/:
// LAB_ADMIN_PASS is the superadmin, extra admins live in Firestore labAdmins (managed on the streets
// admin's "Админы" tab); the cookie carries sha256('lab:' + password), scoped to this admin's path.
// deps: { db, base: pipeline data.json, getEdits() → current edits, refresh() → Promise (reload edits, re-serve) }
var express = require('express');
var auth = require('../lib/lab-streets-admin');
var A = require('../lib/lab-toponyms-admin');

var BASE = '/lab/toponyms/admin';
var COOKIE = 'labAdminToken';
var BRAND = 'Что в имени · админка';

module.exports = function (deps) {
  var router = express.Router();
  var admins = auth.create(deps.db);
  var store = A.create(deps.db);
  var base = deps.base;

  async function requireAuth(req, res, next) {
    var val = req.cookies && req.cookies[COOKIE];
    var api = req.path.indexOf('/api/') === 0;
    var deny = function () { return api ? res.status(401).json({ error: 'auth' }) : res.redirect(BASE + '/login'); };
    if (!val) return deny();
    var envPass = process.env.LAB_ADMIN_PASS;
    if (envPass && val === auth.cookieToken(envPass)) { res.locals.adminName = 'admin'; return next(); }
    try {
      var admin = await admins.getAdminByPasswordHash(val);
      if (admin) { res.locals.adminName = admin.name || 'admin'; return next(); }
    } catch (e) { console.error('[lab-toponyms-admin] auth:', e.message); }
    deny();
  }
  var wordOf = function (ka) { return base.deck.find(function (w) { return w.ka === ka; }); };
  var placeOf = function (ka) { return base.places.some(function (p) { return p[0] === ka; }); };

  router.use(function (req, res, next) { res.set('Cache-Control', 'no-store'); res.set('X-Robots-Tag', 'noindex'); next(); });

  router.get('/login', function (req, res) { res.render('lab/admin/login', { error: null, base: BASE, brand: BRAND }); });
  router.post('/login', express.urlencoded({ extended: false }), async function (req, res) {
    var pass = String(req.body.pass || '').trim();
    var bad = function (msg) { res.status(401).render('lab/admin/login', { error: msg, base: BASE, brand: BRAND }); };
    if (!pass) return bad('Введите пароль');
    var hash = auth.cookieToken(pass);
    var envPass = process.env.LAB_ADMIN_PASS;
    var ok = !!(envPass && pass === envPass);
    if (!ok) ok = !!(await admins.getAdminByPasswordHash(hash).catch(function () { return null; }));
    if (!ok) return bad('Неверный пароль');
    res.cookie(COOKIE, hash, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 30 * 24 * 60 * 60 * 1000, path: BASE });
    res.redirect(BASE + '/');
  });
  router.get('/logout', function (req, res) { res.clearCookie(COOKIE, { path: BASE }); res.redirect(BASE + '/login'); });

  router.get('/', requireAuth, function (req, res) {
    res.render('lab/admin/toponyms', { base: BASE, adminName: res.locals.adminName, brand: BRAND });
  });

  // ── API ──
  // the words (with how many places each has as served) and the notes waiting for review
  router.get('/api/state', requireAuth, async function (req, res, next) {
    try {
      var edits = deps.getEdits();
      var served = A.applyEdits(base, edits);
      var count = {};
      served.deck.forEach(function (w) { count[w.ka] = w.hits.length; });
      res.json({
        words: base.deck.map(function (w) { return { ka: w.ka, ru: w.ru, en: w.en, n: count[w.ka] || 0, total: w.hits.length }; }),
        suggestions: await store.loadSuggestions('new'),
        edited: Object.keys(edits.glosses).length, excluded: Object.keys(edits.excludes).length,
      });
    } catch (e) { next(e); }
  });
  router.get('/api/word', requireAuth, function (req, res) {
    var rows = A.wordPlaces(base, deps.getEdits(), String(req.query.ka || ''));
    if (!rows) return res.status(404).json({ error: 'word' });
    res.json({ word: wordOf(String(req.query.ka)), places: rows });
  });
  router.post('/api/gloss', requireAuth, express.json({ limit: '2kb' }), async function (req, res, next) {
    try {
      var place = String(req.body.place || '');
      if (!placeOf(place)) return res.status(400).json({ error: 'place' });
      if (req.body.reset) await store.resetGloss(place);
      else {
        var g = A.cleanGloss(req.body);
        if (g.error) return res.status(400).json(g);
        await store.saveGloss(place, g.gloss, res.locals.adminName);
      }
      await deps.refresh();
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
  router.post('/api/exclude', requireAuth, express.json({ limit: '1kb' }), async function (req, res, next) {
    try {
      var word = wordOf(String(req.body.word || '')), place = String(req.body.place || '');
      if (!word) return res.status(400).json({ error: 'word' });
      if (!word.hits.some(function (i) { return base.places[i][0] === place; })) return res.status(400).json({ error: 'place' });
      await store.saveExclude(word.ka, place, !!req.body.excluded, res.locals.adminName);
      await deps.refresh();
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
  router.post('/api/suggestions/:id', requireAuth, express.json({ limit: '1kb' }), async function (req, res, next) {
    try {
      var status = req.body.status;
      if (['applied', 'dismissed'].indexOf(status) < 0) return res.status(400).json({ error: 'status' });
      await store.setSuggestionStatus(req.params.id, status, res.locals.adminName);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  return router;
};
