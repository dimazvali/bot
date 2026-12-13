'use strict';
// Calendars of home.dimazvali.com: list, creation, invitation, the calendar screen and its JSON API.
// Every API call answers with the fresh state of the calendar, so the page just redraws itself.
var express = require('express');
var users = require('../lib/home-users');
var data = require('../lib/home-data');
var access = require('../lib/home-access');

var router = express.Router();
var ORIGIN = process.env.HOME_BASE_URL || 'https://home.dimazvali.com';

function period(cal) {
  var fmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return fmt.formatRange(new Date(cal.startDate + 'T00:00:00Z'), new Date(cal.endDate + 'T00:00:00Z'));
}

function missing(res) {
  res.status(404).render('home/missing', { title: 'Календарь не найден' });
}

// ---------------- pages ----------------
router.get('/', function(req, res, next) {
  if (res.locals.user) return next();
  // tells the service worker that nobody is signed in here any more, see sw.js
  res.set('X-Home-Guest', '1').render('home/landing', { title: 'Домашние дела на всех' });
}, users.requireUser, async function(req, res, next) {
  try {
    var cals = await data.listForUser(res.locals.user.id);
    res.render('home/index', { title: 'Мои календари', calendars: cals, period: period });
  } catch (e) { next(e); }
});

router.get('/new', users.requireUser, function(req, res) {
  res.render('home/new', { title: 'Новый календарь', values: {}, error: null });
});

router.post('/new', users.requireUser, async function(req, res, next) {
  try {
    var cal = await data.createCalendar(res.locals.user.id, req.body);
    res.redirect('/c/' + cal.id + '#guests');
  } catch (e) {
    if (!e.input) return next(e);
    res.status(400).render('home/new', { title: 'Новый календарь', values: req.body, error: e.message });
  }
});

// Shown before sign-in too: people should see what they are joining.
router.get('/join/:token', async function(req, res, next) {
  try {
    var cal = await data.getByInvite(req.params.token);
    if (!cal) return res.status(404).render('home/missing', { title: 'Приглашение не работает', invite: true });
    var user = res.locals.user;
    if (user && (await access.load(cal.id, user.id))) return res.redirect('/c/' + cal.id);
    var owner = await users.getUserById(cal.ownerId);
    res.render('home/join', { title: cal.name, cal: cal, period: period(cal), ownerName: (owner && owner.name) || '', path: '/join/' + cal.inviteToken });
  } catch (e) { next(e); }
});

router.post('/join/:token', users.requireUser, async function(req, res, next) {
  try {
    var cal = await data.getByInvite(req.params.token);
    if (!cal) return res.status(404).render('home/missing', { title: 'Приглашение не работает', invite: true });
    if (!(await access.load(cal.id, res.locals.user.id))) await data.join(cal.id, res.locals.user.id);
    res.redirect('/c/' + cal.id);
  } catch (e) {
    if (!e.input) return next(e);
    res.status(400).render('home/missing', { title: 'Не получилось присоединиться', message: e.message });
  }
});

async function calendarPage(req, res, next) {
  try {
    var found = await access.load(req.params.id, res.locals.user.id);
    if (!found) return missing(res);
    var state = await buildState(found, res.locals.user);
    res.render('home/calendar', {
      title: found.cal.name, role: found.role, name: found.cal.name, period: period(found.cal),
      // `<` is escaped so that a title cannot close the <script> tag it is embedded in
      stateJson: JSON.stringify(state).replace(/</g, '\\u003c'),
      noChannel: !res.locals.user.email && !(res.locals.user.tgUserId && !res.locals.user.tgBlocked),
    });
  } catch (e) { next(e); }
}
router.get('/c/:id', users.requireUser, calendarPage);
router.get('/c/:id/o/:occ', users.requireUser, calendarPage);

// ---------------- state ----------------
async function buildState(found, user) {
  var cal = found.cal;
  var owner = found.role === 'owner';
  var parts = await Promise.all([data.listMembers(cal.id), data.listTasks(cal.id), data.listOccurrences(cal.id), owner ? user : users.getUserById(cal.ownerId)]);
  var guests = (await Promise.all(parts[0].map(function(m) { return users.getUserById(m.uid); }))).filter(Boolean);
  var state = {
    me: user.id, role: found.role,
    cal: { id: cal.id, name: cal.name, startDate: cal.startDate, endDate: cal.endDate, tz: cal.tz, period: period(cal) },
    owner: { id: cal.ownerId, name: (parts[3] && parts[3].name) || 'Автор календаря' },
    guests: guests.map(function(g) {
      return { id: g.id, name: g.name || 'Без имени', reachable: !!(g.email || (g.tgUserId && !g.tgBlocked)) };
    }),
    tasks: {},
    occs: parts[2].map(function(o) {
      return {
        id: o.id, taskId: o.taskId, title: o.title, note: o.note, date: o.date, time: o.time, dueAt: o.dueAt,
        assigneeId: o.assigneeId, done: o.status === 'done', doneByName: o.doneByName || null, doneAt: o.doneAt || null,
      };
    }),
  };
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
    if (!found) return res.status(404).json({ error: 'Календарь не найден или вас из него удалили.' });
    req.found = found;
    next();
  } catch (e) { next(e); }
});

// action: what lib/home-access.js checks; fn changes the data, then the fresh state is returned
function change(action, fn) {
  return async function(req, res, next) {
    try {
      if (!access.can(req.found.role, action)) return res.status(403).json({ error: 'Это может сделать только автор календаря.' });
      await fn(req, res);
      var found = await access.load(req.params.id, res.locals.user.id);
      res.json(await buildState(found, res.locals.user));
    } catch (e) {
      if (!e.input) return next(e);
      res.status(400).json({ error: e.message });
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
api.post('/o/:occ/delete', change('edit', async function(req) {
  await data.deleteOccurrence(await occurrence(req), req.body.scope === 'following' ? 'following' : 'one');
}));
api.post('/settings', change('edit', async function(req) { await data.updateCalendar(req.found.cal.id, req.body); }));
api.post('/invite', change('edit', async function(req) { await data.rotateInvite(req.found.cal.id); }));
api.post('/guests/:uid/remove', change('edit', async function(req) { await data.removeMember(req.found.cal.id, req.params.uid); }));
api.post('/delete', async function(req, res, next) {
  try {
    if (!access.can(req.found.role, 'edit')) return res.status(403).json({ error: 'Это может сделать только автор календаря.' });
    await data.deleteCalendar(req.found.cal.id);
    res.json({ next: '/' });
  } catch (e) { next(e); }
});

router.use('/api', function(err, req, res, next) { // eslint-disable-line no-unused-vars
  console.error('[home-api]', req.method, req.originalUrl, err);
  res.status(500).json({ error: 'Не получилось сохранить. Попробуйте ещё раз.' });
});

module.exports = router;
