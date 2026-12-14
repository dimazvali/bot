'use strict';
// Admin panel of home.dimazvali.com: who uses it, which calendars exist, whether mail and Telegram work.
// Read only. One password, HOME_ADMIN_PASS; without it the panel is closed.
var express = require('express');
var crypto = require('crypto');
var users = require('../lib/home-users');
var data = require('../lib/home-data');
var bot = require('../lib/home-bot');
var mailer = require('../lib/home-mailer');
var schedule = require('../lib/home-schedule');
var i18n = require('../lib/home-i18n');
var push = require('../lib/home-push');

var router = express.Router();
var COOKIE = 'homeAdmin';
var SESSION_MS = 30 * 24 * 60 * 60 * 1000;
var MAX_FAILS = 10;
var FAIL_WINDOW = 15 * 60 * 1000;

function digest(pass) { return crypto.createHash('sha256').update('home:' + pass).digest(); }
function matches(pass) {
  var real = process.env.HOME_ADMIN_PASS;
  return !!real && crypto.timingSafeEqual(digest(pass), digest(real));
}
// The cookie is signed and tied to the password: changing the password signs everybody out.
function sessionValue(expires) {
  return expires + '.' + crypto.createHmac('sha256', String(process.env.HOME_ADMIN_PASS)).update('home-admin:' + expires).digest('hex');
}
function signedIn(req) {
  if (!process.env.HOME_ADMIN_PASS) return false;
  var raw = req.signedCookies && req.signedCookies[COOKIE];
  var expires = Number(String(raw || '').split('.')[0]);
  return expires > Date.now() && raw === sessionValue(expires);
}

// Wrong passwords are counted for everybody together: there is one password to guess.
var fails = [];
function locked() {
  fails = fails.filter(function(t) { return t > Date.now() - FAIL_WINDOW; });
  return fails.length >= MAX_FAILS;
}

// for one person who reads Russian: no translation here
router.use(function(req, res, next) { i18n.use(res, 'ru'); next(); });

router.get('/login', function(req, res) {
  if (signedIn(req)) return res.redirect('/admin');
  res.render('home/admin/login', { title: 'Админка', error: process.env.HOME_ADMIN_PASS ? null : 'На сервере не задан HOME_ADMIN_PASS.' });
});

router.post('/login', function(req, res) {
  var error = null;
  if (locked()) error = 'Слишком много попыток. Подождите 15 минут.';
  else if (!matches(String(req.body.pass || ''))) { fails.push(Date.now()); error = 'Пароль не подошёл.'; }
  if (error) return res.status(403).render('home/admin/login', { title: 'Админка', error: error });
  res.cookie(COOKIE, sessionValue(Date.now() + SESSION_MS), {
    signed: true, httpOnly: true, sameSite: 'lax', path: '/admin', maxAge: SESSION_MS, secure: process.env.develop !== 'true',
  });
  res.redirect('/admin');
});

router.use(function(req, res, next) { return signedIn(req) ? next() : res.redirect('/admin/login'); });

router.post('/logout', function(req, res) {
  res.clearCookie(COOKIE, { path: '/admin' });
  res.redirect('/admin/login');
});

// ---------------- view helpers ----------------
function day(date) { return new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z')); }
function moment(ms) { return ms ? new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tbilisi' }).format(new Date(ms)) : ''; }
function label(u) { return u ? u.name || u.email || (u.tgUsername ? '@' + u.tgUsername : 'Без имени') : 'Аккаунт удалён'; }
function phase(cal) {
  var today = schedule.localDate(Date.now(), cal.tz);
  return today < cal.startDate ? 'впереди' : today > cal.endDate ? 'закончился' : 'идёт';
}
router.use(function(req, res, next) {
  Object.assign(res.locals, { day: day, moment: moment, label: label, phase: phase });
  next();
});

function byId(list) { return list.reduce(function(m, x) { m[x.id] = x; return m; }, {}); }
function newest(field) { return function(a, b) { return (b[field] || 0) - (a[field] || 0); }; }

// ---------------- pages ----------------
router.get('/', async function(req, res, next) {
  try {
    var all = await data.listEverything();
    var people = byId(await users.listAll());
    res.render('home/admin/calendars', {
      title: 'Календари', nav: 'calendars',
      rows: all.calendars.sort(newest('createdAt')).map(function(c) {
        return {
          cal: c, owner: people[c.ownerId],
          guests: all.members.filter(function(m) { return m.calendarId === c.id; }).length,
          tasks: all.tasks.filter(function(t) { return t.calendarId === c.id; }).length,
        };
      }),
    });
  } catch (e) { next(e); }
});

router.get('/c/:id', async function(req, res, next) {
  try {
    var cal = await data.getCalendar(req.params.id);
    if (!cal) return res.status(404).render('home/missing', { title: 'Календарь не найден' });
    var parts = await Promise.all([data.listMembers(cal.id), data.listTasks(cal.id), data.listOccurrences(cal.id), users.getUserById(cal.ownerId)]);
    var guests = await Promise.all(parts[0].map(async function(m) { return { user: await users.getUserById(m.uid), uid: m.uid, joinedAt: m.joinedAt }; }));
    var names = guests.reduce(function(m, g) { m[g.uid] = label(g.user); return m; }, {});
    names[cal.ownerId] = label(parts[3]);
    var now = Date.now();
    res.render('home/admin/calendar', {
      title: cal.name, nav: 'calendars', cal: cal, owner: parts[3], guests: guests,
      tasks: parts[1].map(function(t) {
        var occs = parts[2].filter(function(o) { return o.taskId === t.id; });
        return {
          task: t, who: t.assigneeId ? names[t.assigneeId] || 'Бывший участник' : 'Не назначено',
          done: occs.filter(function(o) { return o.status === 'done'; }).length, total: occs.length,
          late: occs.filter(function(o) { return o.status === 'open' && o.dueAt <= now; }).length,
        };
      }),
    });
  } catch (e) { next(e); }
});

router.get('/users', async function(req, res, next) {
  try {
    var all = await data.listEverything();
    var cals = byId(all.calendars);
    res.render('home/admin/users', {
      title: 'Пользователи', nav: 'users',
      rows: (await users.listAll()).sort(newest('lastLoginAt')).map(function(u) {
        return {
          user: u, methods: users.methods(u),
          owns: all.calendars.filter(function(c) { return c.ownerId === u.id; }),
          helps: all.members.filter(function(m) { return m.uid === u.id && cals[m.calendarId]; }).map(function(m) { return cals[m.calendarId]; }),
        };
      }),
    });
  } catch (e) { next(e); }
});

router.get('/channels', async function(req, res, next) {
  try {
    res.render('home/admin/channels', { title: 'Связь', nav: 'channels', mail: await mailer.check(), mailbox: process.env.GMAIL_USER || '', tg: bot.status(), push: !!push.publicKey(), google: !!process.env.GOOGLE_CLIENT_ID });
  } catch (e) { next(e); }
});

module.exports = router;
