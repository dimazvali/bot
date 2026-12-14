'use strict';
// Sign-in (Google, email, Telegram), profile and the bot webhook of home.dimazvali.com.
var express = require('express');
var bodyParser = require('body-parser');
var { OAuth2Client } = require('google-auth-library');
var users = require('../lib/home-users');
var data = require('../lib/home-data');
var bot = require('../lib/home-bot');
var mailer = require('../lib/home-mailer');
var i18n = require('../lib/home-i18n');
var alerts = require('../lib/home-alerts');
var avatars = require('../lib/home-avatars');
var push = require('../lib/home-push');

var router = express.Router();
var ORIGIN = process.env.HOME_BASE_URL || 'https://home.dimazvali.com';
// public/ is served with a one-year immutable cache, so every deploy needs a new ?v=
var ASSET_VER = process.env.APP_VER || Date.now().toString(36);

var ERRORS = {
  expired: 'Ссылка или код устарели. Запросите новые.',
  code: 'Код не подошёл. Проверьте цифры в письме.',
  attempts: 'Слишком много неверных попыток. Запросите новый код.',
  session: 'Откройте ссылку в том браузере, где начали подключать почту, или введите там код.',
  limited: 'Письмо уже отправлено. Проверьте почту и папку «Спам», новое можно запросить чуть позже.',
  invalid: 'Проверьте адрес почты.',
  mail: 'Письмо не отправилось. Попробуйте позже или войдите другим способом.',
  google: 'Google не подтвердил вход. Попробуйте ещё раз.',
  telegram: 'Запрос на вход через Telegram устарел. Начните ещё раз.',
  taken: 'Этот способ входа уже привязан к другому аккаунту с календарями. Войдите в тот аккаунт и отвяжите его там.',
  last: 'Это единственный способ входа. Сначала подключите другой.',
  name: 'Напишите имя.',
  photo: 'Фото не загрузилось. Попробуйте другое.',
};
function errorText(req, res) {
  var key = String(req.query.error || '');
  return Object.prototype.hasOwnProperty.call(ERRORS, key) ? res.locals.tr(ERRORS[key]) : null;
}

router.use(function(req, res, next) {
  res.locals.v = ASSET_VER;
  res.locals.origin = ORIGIN;
  res.locals.pushKey = push.publicKey();
  i18n.use(res, i18n.fromRequest(req));
  // this page in another language; a page shown in answer to a form keeps only its address
  res.locals.langHref = function(lang) {
    var url = new URL(req.originalUrl, ORIGIN);
    url.searchParams.set('lang', lang);
    return url.pathname + url.search;
  };
  next();
});
router.use(require('./home-pwa'));

// Static files fall through to the main app; only pages and the API need a session and headers.
router.use(function(req, res, next) {
  if (/^\/(stylesheets|javascripts|images|fonts)\//.test(req.path)) return next();
  res.set({ 'Cache-Control': 'private, no-cache', 'X-Robots-Tag': 'noindex, nofollow', 'X-Frame-Options': 'DENY' });
  if (req.path === '/tg/hook') return next();
  if (req.method !== 'GET' && req.method !== 'HEAD' && !users.sameOrigin(req)) return res.status(403).json({ error: res.locals.tr('Запрос пришёл с другого сайта.') });
  users.attachUser(req, res, next);
});

// The account remembers its language: reminders are sent when there is no browser to ask. On a first
// visit it is the language of the browser, later only an explicit choice (?lang=) changes it.
router.use(async function(req, res, next) {
  if (/^\/(stylesheets|javascripts|images|fonts)\//.test(req.path)) return next();
  try {
    var chosen = i18n.known(req.query.lang);
    if (chosen) i18n.remember(res, chosen);
    var user = res.locals.user;
    if (user) {
      var lang = chosen || user.lang || res.locals.lang;
      if (lang !== user.lang) await users.setLang(user.id, lang);
      i18n.use(res, lang);
      res.locals.myFace = avatars.view(user);
      avatars.find(user);
    }
    next();
  } catch (e) { next(e); }
});

router.post('/tg/hook', function(req, res) {
  if (!bot.isOn() || req.get('x-telegram-bot-api-secret-token') !== bot.webhookSecret()) return res.sendStatus(403);
  res.sendStatus(200);
  bot.handleUpdate(req.body || {});
});

// ---------------- sign in ----------------
// `link` in a request means "attach to the account I am signed in to" rather than "sign in".
function requestOptions(req, res) {
  var linking = !!(req.body && req.body.link && res.locals.user);
  return {
    purpose: linking ? 'link' : 'login',
    uid: linking ? res.locals.user.id : null,
    next: linking ? '/me' : users.safeNext(req.body && req.body.next),
  };
}

// Finishes both purposes for an identity that has just been verified. → where to go next
async function finish(res, opts, identity) {
  if (opts.purpose === 'link') {
    var r = await users.link(opts.uid, identity, data.isUserIdle);
    if (r.ok) avatars.find(r.user, true);
    return r.ok ? '/me' : '/me?error=' + r.reason;
  }
  var user = await users.login(identity);
  if (user.isNew) alerts.newUser(user, identity.kind);
  users.setSession(res, user);
  return users.safeNext(opts.next);
}

function failurePage(res) { return res.locals.user ? '/me' : '/login'; }

router.get('/login', function(req, res) {
  if (res.locals.user) return res.redirect(users.safeNext(req.query.next));
  res.render('home/login', {
    title: res.locals.tr('Вход — домашние дела'), next: users.safeNext(req.query.next), error: errorText(req, res),
    googleClientId: process.env.GOOGLE_CLIENT_ID || '', telegram: bot.isOn(),
  });
});

var _google = null;
router.post('/auth/google', async function(req, res) {
  var opts = requestOptions(req, res);
  try {
    _google = _google || new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
    var ticket = await _google.verifyIdToken({ idToken: String(req.body.credential || ''), audience: process.env.GOOGLE_CLIENT_ID });
    var p = ticket.getPayload();
    if (!p.email || !p.email_verified) throw new Error('email is not verified');
    res.json({ next: await finish(res, opts, { kind: 'google', sub: p.sub, email: p.email, name: p.name, picture: p.picture }) });
  } catch (e) {
    console.error('[home-account] google:', e.message);
    res.json({ next: failurePage(res) + '?error=google' });
  }
});

router.post('/auth/email', async function(req, res, next) {
  try {
    var opts = requestOptions(req, res);
    var back = failurePage(res) + '?next=' + encodeURIComponent(opts.next) + '&error=';
    var r = await users.issueEmail(req.body.email, opts);
    if (r.invalid) return res.redirect(back + 'invalid');
    // a second click while the first letter is on its way: keep waiting for that one
    if (r.limited) return res.redirect(users.getPending(req) ? '/auth/code?error=limited' : back + 'limited');
    var sent = await mailer.sendLogin(String(req.body.email).trim(), r.code, ORIGIN + '/auth/magic?token=' + r.link, res.locals.lang)
      .catch(function(e) { console.error('[home-account] mail:', e.message); return false; });
    if (!sent) return res.redirect(back + 'mail');
    users.setPending(res, r.id);
    res.redirect('/auth/code');
  } catch (e) { next(e); }
});

router.get('/auth/code', function(req, res) {
  if (!users.getPending(req)) return res.redirect(failurePage(res));
  res.render('home/code', { title: res.locals.tr('Код из письма'), error: errorText(req, res), back: failurePage(res) });
});

async function finishEmail(r, req, res) {
  if (!r.ok) {
    var retry = r.reason === 'code' && users.getPending(req);
    return res.redirect((retry ? '/auth/code' : failurePage(res)) + '?error=' + r.reason);
  }
  users.clearPending(res);
  res.redirect(await finish(res, r, { kind: 'email', email: r.email }));
}

function sessionUid(res) { return res.locals.user ? res.locals.user.id : null; }

router.post('/auth/code', async function(req, res, next) {
  try { await finishEmail(await users.redeemEmailCode(users.getPending(req), req.body.code, sessionUid(res)), req, res); } catch (e) { next(e); }
});

// Mail scanners open links before people do, so the page only shows a button that posts the token.
router.get('/auth/magic', function(req, res) {
  res.render('home/magic', { title: res.locals.tr('Подтвердите вход'), token: String(req.query.token || '').slice(0, 80) });
});

router.post('/auth/magic', async function(req, res, next) {
  try { await finishEmail(await users.redeemEmailLink(req.body.token, sessionUid(res)), req, res); } catch (e) { next(e); }
});

router.post('/auth/telegram', async function(req, res, next) {
  try {
    if (!bot.isOn()) return res.redirect(failurePage(res));
    var r = await users.issueTelegram(Object.assign(requestOptions(req, res), { lang: res.locals.lang }));
    users.setPending(res, r.id);
    res.redirect('/auth/telegram');
  } catch (e) { next(e); }
});

router.get('/auth/telegram', async function(req, res, next) {
  try {
    var id = users.getPending(req);
    var t = await users.peekTelegram(id);
    if (!t) return res.redirect(failurePage(res) + '?error=telegram');
    res.render('home/telegram', { title: res.locals.tr('Вход через Telegram'), checkCode: t.checkCode, link: bot.loginLink(id), back: failurePage(res) });
  } catch (e) { next(e); }
});

router.post('/auth/telegram/check', async function(req, res, next) {
  try {
    var r = await users.claimTelegram(users.getPending(req), sessionUid(res));
    if (r.status === 'pending') return res.json({ pending: true });
    users.clearPending(res);
    if (r.status !== 'ok') return res.json({ next: failurePage(res) + '?error=telegram' });
    res.json({ next: await finish(res, r, r.identity) });
  } catch (e) { next(e); }
});

router.post('/auth/logout', function(req, res) {
  users.clearSession(res);
  res.redirect('/login');
});

// ---------------- profile ----------------
router.get('/welcome', function(req, res) {
  if (!res.locals.user) return res.redirect('/login');
  res.render('home/welcome', { title: res.locals.tr('Как вас зовут?'), next: users.safeNext(req.query.next), error: errorText(req, res) });
});

router.get('/me', users.requireUser, function(req, res) {
  var user = res.locals.user;
  res.render('home/me', {
    title: res.locals.tr('Профиль'), user: user, methods: users.methods(user), error: errorText(req, res),
    googleClientId: process.env.GOOGLE_CLIENT_ID || '', telegram: bot.isOn(), next: '/me',
  });
});

router.post('/me/name', async function(req, res, next) {
  try {
    if (!res.locals.user) return res.redirect('/login');
    var target = users.safeNext(req.body.next, '/me');
    var ok = await users.rename(res.locals.user.id, req.body.name);
    res.redirect(ok ? target : (res.locals.user.name ? '/me?error=name' : '/welcome?error=name&next=' + encodeURIComponent(target)));
  } catch (e) { next(e); }
});

// me.js sends a ready square picture; whatever arrives is decoded and saved anew
router.post('/me/avatar', users.requireUser, bodyParser.raw({ type: 'image/*', limit: '3mb' }), async function(req, res) {
  try {
    await avatars.save(res.locals.user.id, req.body);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: res.locals.tr(ERRORS.photo) }); }
});

router.post('/me/avatar/remove', users.requireUser, async function(req, res, next) {
  try {
    await avatars.remove(res.locals.user.id);
    res.redirect('/me');
  } catch (e) { next(e); }
});

// The first message comes at once: the person sees that it works and what it will look like.
router.post('/me/push', users.requireUser, express.json(), async function(req, res, next) {
  try {
    var user = res.locals.user;
    var tr = res.locals.tr;
    var r = push.publicKey() ? await push.subscribe(user.id, req.body) : 'invalid';
    if (r === 'invalid') return res.status(400).json({ error: tr('Не получилось. Попробуйте ещё раз.') });
    res.json({ ok: true });
    if (r === 'new') push.send(user, { lang: tr.lang, title: tr('Уведомления включены'), text: tr('Сюда будут приходить напоминания о делах.'), url: ORIGIN + '/' }).catch(function(e) { console.error('[home-account] push:', e.message); });
  } catch (e) { next(e); }
});

router.post('/me/push/remove', users.requireUser, express.json(), async function(req, res, next) {
  try {
    await push.unsubscribe(res.locals.user.id, req.body.endpoint);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// The address changes with the picture, so it can be kept for good.
router.get('/avatar/:uid/:version', async function(req, res, next) {
  try {
    var image = res.locals.user && await avatars.read(req.params.uid, req.params.version);
    if (!image) return res.sendStatus(404);
    res.set('Cache-Control', 'private, max-age=31536000, immutable').type('image/webp').send(image);
  } catch (e) { next(e); }
});

router.post('/me/unlink/:kind', users.requireUser, async function(req, res, next) {
  try {
    var r = await users.unlink(res.locals.user.id, req.params.kind);
    res.redirect(r.ok ? '/me' : '/me?error=' + r.reason);
  } catch (e) { next(e); }
});

module.exports = router;
