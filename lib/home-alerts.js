'use strict';
// Tells the person who runs home.dimazvali.com about new accounts and calendars, in Telegram.
// Only in Russian, like the admin panel the messages link to. Never throws and need not be awaited:
// a lost message must not break a sign-in.
var bot = require('./home-bot');

var ORIGIN = process.env.HOME_BASE_URL || 'https://home.dimazvali.com';
var METHODS = { google: 'Google', email: 'почта', telegram: 'Telegram' };
var _on = false;

// opts: { on }. Off until asked: a local copy and the tests must not write to anybody.
function init(opts) { _on = !!opts.on; }

function chatId() { return String(process.env.HOME_ADMIN_CHAT_ID || '144489840'); }

function who(user) {
  return [user.name, user.email, user.tgUsername && '@' + user.tgUsername].filter(Boolean).join(', ') || 'Без имени';
}

function period(cal) {
  return new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .formatRange(new Date(cal.startDate + 'T00:00:00Z'), new Date(cal.endDate + 'T00:00:00Z'));
}

async function send(title, lines, path) {
  if (!_on) return;
  try {
    var r = await bot.sendReminder(chatId(), { lang: 'ru', title: title, text: lines.join('\n'), url: ORIGIN + path });
    if (r !== 'sent') console.error('[home-alerts] not delivered:', r);
  } catch (e) { console.error('[home-alerts]', e.message); }
}

// kind: the way this person signed in, see login() in home-users.js
function newUser(user, kind) {
  return send('Домашние дела: новый пользователь', [who(user), 'Вход: ' + METHODS[kind]], '/admin/users');
}

function newCalendar(cal, owner) {
  return send('Домашние дела: новый календарь', [cal.name, period(cal), 'Владелец: ' + who(owner)], '/admin/c/' + cal.id);
}

module.exports = { init: init, newUser: newUser, newCalendar: newCalendar };
