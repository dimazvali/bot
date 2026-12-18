'use strict';
// Calendars of home.dimazvali.com: list, creation, invitation, the calendar screen and its JSON API.
// Every API call answers with the fresh state of the calendar, so the page just redraws itself.
var express = require('express');
var users = require('../lib/home-users');
var data = require('../lib/home-data');
var access = require('../lib/home-access');
var i18n = require('../lib/home-i18n');
var alerts = require('../lib/home-alerts');
var avatars = require('../lib/home-avatars');
var og = require('../lib/home-og');
var notify = require('../lib/home-notify');
var photos = require('../lib/home-photos');
var bodyParser = require('body-parser');

var router = express.Router();
var ORIGIN = process.env.HOME_BASE_URL || 'https://home.dimazvali.com';

function period(cal, tr) {
  var fmt = new Intl.DateTimeFormat(tr.locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return fmt.formatRange(new Date(cal.startDate + 'T00:00:00Z'), new Date(cal.endDate + 'T00:00:00Z'));
}

function missing(res) {
  res.status(404).render('home/missing', { title: res.locals.tr('Календарь не найден') });
}

// ---------------- pages ----------------
router.get('/', function(req, res, next) {
  if (res.locals.user) return next();
  var tr = res.locals.tr;
  // The only page for search engines. "/" speaks the visitor's language, and Russian to a crawler that
  // names none; English has an address of its own.
  var urls = { ru: ORIGIN + '/', en: ORIGIN + '/?lang=en' };
  res.removeHeader('X-Robots-Tag');
  res.vary('Accept-Language');
  // X-Home-Guest tells the service worker that nobody is signed in here any more, see sw.js
  res.set('X-Home-Guest', '1').render('home/landing', {
    title: tr('Домашние дела на всех'),
    page: {
      index: true, url: urls[tr.lang], title: tr('Уезжаете из дома или собираете коммуну?'),
      alternates: [{ lang: 'ru', url: urls.ru }, { lang: 'en', url: urls.en }, { lang: 'x-default', url: urls.ru }],
    },
  });
}, users.requireUser, async function(req, res, next) {
  try {
    var cals = await data.listForUser(res.locals.user.id);
    res.render('home/index', { title: res.locals.tr('Мои календари'), calendars: cals, period: function(c) { return period(c, res.locals.tr); } });
  } catch (e) { next(e); }
});

// The same description for those who are signed in: for them "/" is the list of calendars.
router.get('/about', function(req, res) {
  if (!res.locals.user) return res.redirect(i18n.known(req.query.lang) ? '/?lang=' + req.query.lang : '/');
  res.render('home/landing', { title: res.locals.tr('О сервисе') });
});

router.get('/new', users.requireUser, function(req, res) {
  res.render('home/new', { title: res.locals.tr('Новый календарь'), values: {}, error: null });
});

router.post('/new', users.requireUser, async function(req, res, next) {
  try {
    var cal = await data.createCalendar(res.locals.user.id, req.body);
    alerts.newCalendar(cal, res.locals.user);
    res.redirect('/c/' + cal.id + '#guests');
  } catch (e) {
    if (!e.input) return next(e);
    res.status(400).render('home/new', { title: res.locals.tr('Новый календарь'), values: req.body, error: res.locals.tr(e.message) });
  }
});

// Shown before sign-in too: people should see what they are joining.
router.get('/join/:token', async function(req, res, next) {
  try {
    var cal = await data.getByInvite(req.params.token);
    if (!cal) return res.status(404).render('home/missing', { title: res.locals.tr('Приглашение не работает'), invite: true });
    var user = res.locals.user;
    if (user && (await access.load(cal.id, user.id))) return res.redirect('/c/' + cal.id);
    var owner = await users.getUserById(cal.ownerId);
    // a messenger drawing the preview of the link names no language: use the one of the inviter
    if (!user && !req.query.lang && !req.get('accept-language')) i18n.use(res, owner && owner.lang);
    var tr = res.locals.tr;
    var ownerName = (owner && owner.name) || '';
    var about = { name: cal.name, period: period(cal, tr) };
    res.render('home/join', {
      title: cal.name, cal: cal, period: period(cal, tr), ownerName: ownerName, path: '/join/' + cal.inviteToken,
      page: {
        url: ORIGIN + '/join/' + cal.inviteToken, title: cal.name,
        image: ORIGIN + '/join/' + cal.inviteToken + '/' + tr.lang + '-' + og.version(about, tr.lang) + '.jpg', imageAlt: cal.name + ', ' + about.period,
        text: (ownerName ? tr('{name} приглашает вас помочь с домашними делами.', { name: ownerName }) : tr('Вас приглашают помочь с домашними делами.')) + ' ' + tr('Вы увидите список и получите напоминания.'),
      },
    });
  } catch (e) { next(e); }
});

// The secret of the link opens its picture too, and a replaced link closes it. The version is only there
// to make messengers ask again: the answer is always the current name.
router.get('/join/:token/:lang(ru|en)-:version.jpg', async function(req, res, next) {
  try {
    var cal = await data.getByInvite(req.params.token);
    if (!cal) return res.sendStatus(404);
    var image = await og.image({ name: cal.name, period: period(cal, i18n.translator(req.params.lang)) }, req.params.lang);
    res.set('Cache-Control', 'public, max-age=86400').type('image/jpeg').send(image);
  } catch (e) { next(e); }
});

router.post('/join/:token', users.requireUser, async function(req, res, next) {
  try {
    var cal = await data.getByInvite(req.params.token);
    if (!cal) return res.status(404).render('home/missing', { title: res.locals.tr('Приглашение не работает'), invite: true });
    if (!(await access.load(cal.id, res.locals.user.id))) await data.join(cal.id, res.locals.user.id);
    res.redirect('/c/' + cal.id);
  } catch (e) {
    if (!e.input) return next(e);
    res.status(400).render('home/missing', { title: res.locals.tr('Не получилось присоединиться'), message: res.locals.tr(e.message) });
  }
});

async function calendarPage(req, res, next) {
  try {
    var found = await access.load(req.params.id, res.locals.user.id);
    if (!found) return missing(res);
    var state = await buildState(found, res.locals.user, res.locals.tr);
    res.render('home/calendar', {
      title: found.cal.name, role: found.role, name: found.cal.name, period: period(found.cal, res.locals.tr),
      // `<` is escaped so that a title cannot close the <script> tag it is embedded in
      stateJson: JSON.stringify(state).replace(/</g, '\\u003c'),
      noChannel: !notify.reachable(res.locals.user),
    });
  } catch (e) { next(e); }
}
router.get('/c/:id', users.requireUser, calendarPage);
router.get('/c/:id/o/:occ', users.requireUser, calendarPage);

// ---------------- state ----------------
async function buildState(found, user, tr) {
  var cal = found.cal;
  var owner = found.role === 'owner';
  var parts = await Promise.all([data.listMembers(cal.id), data.listTasks(cal.id), data.listOccurrences(cal.id), owner ? user : users.getUserById(cal.ownerId)]);
  var guests = (await Promise.all(parts[0].map(function(m) { return users.getUserById(m.uid); }))).filter(Boolean);
  var state = {
    me: user.id, role: found.role,
    cal: { id: cal.id, name: cal.name, startDate: cal.startDate, endDate: cal.endDate, tz: cal.tz, period: period(cal, tr) },
    owner: { id: cal.ownerId, name: (parts[3] && parts[3].name) || tr('Автор календаря'), face: parts[3] ? avatars.view(parts[3]) : null },
    guests: guests.map(function(g) {
      return { id: g.id, name: g.name || tr('Без имени'), face: avatars.view(g), reachable: notify.reachable(g) };
    }),
    tasks: {},
    occs: parts[2].map(function(o) {
      return {
        id: o.id, taskId: o.taskId, title: o.title, note: o.note, date: o.date, time: o.time, dueAt: o.dueAt,
        assigneeId: o.assigneeId, done: o.status === 'done', doneByName: o.doneByName || null, doneAt: o.doneAt || null,
        photos: (o.photos || []).map(function(p) { return { id: p.id, uid: p.uid }; }),
      };
    }),
  };
  if (owner) state.cal.notifyDone = cal.notifyDone !== false;
  parts[1].forEach(function(t) {
    state.tasks[t.id] = { title: t.title, note: t.note, startDate: t.startDate, time: t.time, repeat: t.repeat };
  });
  if (owner) state.inviteUrl = ORIGIN + '/join/' + cal.inviteToken;
  return state;
}

// ---------------- API ----------------
var api = express.Router({ mergeParams: true });
router.use('/api/c/:id', users.requireUser, api);

api.use(async function(req, res, next) {
  try {
    var found = await access.load(req.params.id, res.locals.user.id);
    if (!found) return res.status(404).json({ error: res.locals.tr('Календарь не найден или вас из него удалили.') });
    req.found = found;
    next();
  } catch (e) { next(e); }
});

// action: what lib/home-access.js checks; fn changes the data, then the fresh state is returned
function change(action, fn) {
  return async function(req, res, next) {
    try {
      if (!access.can(req.found.role, action)) return res.status(403).json({ error: res.locals.tr('Это может сделать только автор календаря.') });
      await fn(req, res);
      var found = await access.load(req.params.id, res.locals.user.id);
      res.json(await buildState(found, res.locals.user, res.locals.tr));
    } catch (e) {
      if (!e.input) return next(e);
      res.status(400).json({ error: res.locals.tr(e.message) });
    }
  };
}

function gone() {
  var e = new Error('Этого дела больше нет, обновите страницу.');
  e.input = true;
  return e;
}

// an occurrence id from the URL is only good inside the calendar from the same URL
async function occurrence(req) {
  var occ = await data.getOccurrence(req.params.occ);
  if (!occ || occ.calendarId !== req.found.cal.id) throw gone();
  return occ;
}

api.get('/', change('view', async function() {}));
api.post('/tasks', change('edit', async function(req) { await data.createTask(req.found.cal, req.body); }));
api.post('/tasks/:task', change('edit', async function(req) {
  if (!(await data.updateTask(req.found.cal, req.params.task, req.body))) throw gone();
}));
api.post('/o/:occ/done', change('complete', async function(req, res) {
  var occ = await occurrence(req);
  await data.setDone(occ.id, req.body.done === true, res.locals.user, req.found.cal.tz);
}));
api.post('/o/:occ/assign', change('edit', async function(req) {
  await data.assign(await occurrence(req), req.body.uid, req.body.all === true);
}));
api.post('/o/:occ/take', change('take', async function(req, res) {
  await data.take(await occurrence(req), res.locals.user.id, req.body.all === true);
}));
// calendar.js sends a JPEG already shrunk to 1600 pixels; the limit is for browsers that could not shrink it
api.post('/o/:occ/photos', bodyParser.raw({ type: 'image/*', limit: '12mb' }), change('complete', async function(req, res) {
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw Object.assign(new Error('Фото не загрузилось. Попробуйте другое.'), { input: true });
  await photos.add(await occurrence(req), res.locals.user.id, req.body, req.found.cal.tz);
}));
api.post('/o/:occ/photos/:photo/delete', change('complete', async function(req, res) {
  await photos.remove(await occurrence(req), req.params.photo, res.locals.user.id, req.found.role);
}));
api.post('/o/:occ/delete', change('edit', async function(req) {
  await data.deleteOccurrence(await occurrence(req), req.body.scope === 'following' ? 'following' : 'one');
}));
api.post('/settings', change('edit', async function(req) { await data.updateCalendar(req.found.cal.id, req.body); }));
api.post('/invite', change('edit', async function(req) { await data.rotateInvite(req.found.cal.id); }));
api.post('/guests/:uid/remove', change('edit', async function(req) { await data.removeMember(req.found.cal.id, req.params.uid); }));
api.post('/delete', async function(req, res, next) {
  try {
    if (!access.can(req.found.role, 'edit')) return res.status(403).json({ error: res.locals.tr('Это может сделать только автор календаря.') });
    await data.deleteCalendar(req.found.cal.id);
    res.json({ next: '/' });
  } catch (e) { next(e); }
});

// The address is random and the picture under it never changes; only people of the calendar see it.
router.get('/photo/:id/:size(full|thumb)', async function(req, res, next) {
  try {
    var file = res.locals.user && await photos.read(req.params.id);
    if (!file || !(await access.load(file.calendarId, res.locals.user.id))) return res.sendStatus(404);
    res.set('Cache-Control', 'private, max-age=31536000, immutable').type('image/webp').send(req.params.size === 'thumb' ? file.thumb : file.image);
  } catch (e) { next(e); }
});

router.use('/api', function(err, req, res, next) { // eslint-disable-line no-unused-vars
  console.error('[home-api]', req.method, req.originalUrl, err);
  res.status(500).json({ error: res.locals.tr('Не получилось сохранить. Попробуйте ещё раз.') });
});

module.exports = router;
