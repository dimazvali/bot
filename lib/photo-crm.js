'use strict';
// Small CRM of restaurants the owner pitches photo shoots to (/admin/crm). Dates are 'YYYY-MM-DD'
// strings in Tbilisi time, so they compare as strings. The score is never stored: it depends on today.
var VENUES = 'photo_crm_venues';
var META = 'photo_crm_meta';
var DAY_MS = 24 * 3600 * 1000;
var FRESH_DAYS = 30; // "opened less than a month ago" and "published a new menu"

var STATUSES = { new: 'новый', contacted: 'написал', negotiating: 'переговоры', client: 'клиент', refused: 'отказ' };
var PHOTO_QUALITY = { '': 'не смотрел', weak: 'слабые', ok: 'нормальные', good: 'хорошие' };
var SOCIAL_ACTIVITY = { '': 'не смотрел', active: 'активно', some: 'изредка', none: 'не ведёт' };

var _db = null;
function init(db) { _db = db; }

function todayStr(ms) {
  return new Date((ms == null ? Date.now() : ms) + 4 * 3600 * 1000).toISOString().slice(0, 10);
}
function addDays(date, n) { return new Date(Date.parse(date) + n * DAY_MS).toISOString().slice(0, 10); }
function isDate(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
}
function isFresh(date, today) { return !!date && date <= today && date > addDays(today, -FRESH_DAYS); }

// → { total, parts: [{ label, points }] }
function score(v, today) {
  today = today || todayStr();
  var parts = [];
  function add(cond, label, points) { if (cond) parts.push({ label: label, points: points }); }
  // a known date wins over the "opening soon" checkbox, which nobody unticks after the opening
  add(v.openingDate ? v.openingDate > today : v.openingSoon, 'готовится к открытию', 40);
  add(isFresh(v.openingDate, today), 'открылся меньше месяца назад', 30);
  add(isFresh(v.newMenuAt, today), 'новое меню', 25);
  add(v.photoQuality === 'weak', 'слабые фотографии', 20);
  add(v.socialActivity === 'active', 'активный Instagram', 15);
  add(v.branches > 1, 'несколько филиалов', 15);
  add(v.hasPhotographer, 'есть свой фотограф', -30);
  return { total: parts.reduce(function(s, p) { return s + p.points; }, 0), parts: parts };
}

function text(v, max) { return String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max || 300); }

function parseWebsite(v) {
  v = text(v, 500);
  if (!v) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = 'https://' + v;
  var u;
  try { u = new URL(v); } catch (e) { throw new Error('Сайт не похож на адрес: ' + v); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Сайт должен начинаться с http:// или https://');
  return u.href;
}

// '@name', 'name' or a profile link → 'name'
function parseInstagram(v) {
  v = text(v, 500);
  if (!v) return '';
  var m = /^(?:(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/|@)?([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i.exec(v);
  if (!m) throw new Error('Instagram: нужен ник или ссылка на профиль');
  return m[1];
}

function pick(dict, v, fallback) { return Object.prototype.hasOwnProperty.call(dict, v) ? v : fallback; }

// Form / importer input → stored fields. Throws a message for the admin on bad input.
function clean(input) {
  function date(k, label) {
    var v = text(input[k]);
    if (v && !isDate(v)) throw new Error(label + ': нужна дата ГГГГ-ММ-ДД');
    return v;
  }
  var out = {
    name: text(input.name, 200),
    city: text(input.city, 60),
    district: text(input.district, 100),
    website: parseWebsite(input.website),
    instagram: parseInstagram(input.instagram),
    openingDate: date('openingDate', 'Дата открытия'),
    openingSoon: !!input.openingSoon,
    newMenuAt: date('newMenuAt', 'Новое меню'),
    cuisine: text(input.cuisine, 200),
    photoQuality: pick(PHOTO_QUALITY, input.photoQuality, ''),
    socialActivity: pick(SOCIAL_ACTIVITY, input.socialActivity, ''),
    branches: Math.min(999, Math.max(1, parseInt(input.branches, 10) || 1)),
    hasPhotographer: !!input.hasPhotographer,
    contact: text(input.contact, 500),
    lastContact: date('lastContact', 'Последний контакт'),
    nextContact: date('nextContact', 'Следующий контакт'),
    status: pick(STATUSES, input.status, 'new'),
    notes: text(input.notes, 10000),
  };
  if (!out.name) throw new Error('Нужно название');
  return out;
}

async function listVenues() {
  return (await _db.collection(VENUES).get()).docs.map(function(d) { return Object.assign({}, d.data(), { id: d.id }); });
}

async function getVenue(id) {
  var doc = await _db.collection(VENUES).doc(id).get();
  return doc.exists ? Object.assign({}, doc.data(), { id: doc.id }) : null;
}

async function createVenue(input) {
  var v = Object.assign(clean(input), { osmIds: input.osmIds || [], createdAt: Date.now(), updatedAt: Date.now() });
  return (await _db.collection(VENUES).add(v)).id;
}

async function updateVenue(id, input) {
  await _db.collection(VENUES).doc(id).update(Object.assign(clean(input), { updatedAt: Date.now() }));
}

async function deleteVenue(id) { await _db.collection(VENUES).doc(id).delete(); }

// "Связался": contact dates move, the note goes on top of the notes, a new venue becomes contacted.
// nextDays: 0 — no reminder.
async function logContact(id, opts) {
  var ref = _db.collection(VENUES).doc(id);
  var today = opts.today || todayStr();
  var note = text(opts.note, 2000);
  var nextDays = Math.min(365, Math.max(0, parseInt(opts.nextDays, 10) || 0));
  await _db.runTransaction(async function(tx) {
    var doc = await tx.get(ref);
    if (!doc.exists) throw new Error('Заведение не найдено');
    var v = doc.data();
    var patch = { lastContact: today, nextContact: nextDays ? addDays(today, nextDays) : '', updatedAt: Date.now() };
    if (v.status === 'new') patch.status = 'contacted';
    if (note) patch.notes = today + ': ' + note + (v.notes ? '\n' + v.notes : '');
    tx.update(ref, patch);
  });
}

function isDue(v, today) { return !!v.nextContact && v.nextContact <= today && v.status !== 'refused'; }

// Adds .score and .due, best first. filter: { status, q, due }; refused ones only when asked for.
function rank(venues, filter, today) {
  filter = filter || {};
  today = today || todayStr();
  var q = text(filter.q).toLowerCase();
  return venues
    .map(function(v) { return Object.assign({}, v, { score: score(v, today), due: isDue(v, today) }); })
    .filter(function(v) { return filter.status ? (filter.status === 'all' || v.status === filter.status) : v.status !== 'refused'; })
    .filter(function(v) { return !filter.due || v.due; })
    .filter(function(v) {
      return !q || [v.name, v.city, v.district, v.cuisine, v.instagram, v.contact, v.notes].join(' ').toLowerCase().indexOf(q) !== -1;
    })
    .sort(function(a, b) { return b.score.total - a.score.total || a.name.localeCompare(b.name, 'ru'); });
}

// true for the first caller of the day: a dev server runs the same cron against the same database.
async function claimReminder(today) {
  var ref = _db.collection(META).doc('reminders');
  return _db.runTransaction(async function(tx) {
    var doc = await tx.get(ref);
    if (doc.exists && doc.data().lastDate === today) return false;
    tx.set(ref, { lastDate: today });
    return true;
  });
}

module.exports = {
  init: init, STATUSES: STATUSES, PHOTO_QUALITY: PHOTO_QUALITY, SOCIAL_ACTIVITY: SOCIAL_ACTIVITY,
  todayStr: todayStr, addDays: addDays, isDate: isDate, score: score, clean: clean,
  parseWebsite: parseWebsite, parseInstagram: parseInstagram,
  listVenues: listVenues, getVenue: getVenue, createVenue: createVenue, updateVenue: updateVenue,
  deleteVenue: deleteVenue, logContact: logContact, rank: rank, claimReminder: claimReminder,
};
