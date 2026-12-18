'use strict';
// Telegram bot of home.dimazvali.com: confirms sign-in, delivers reminders, marks chores as done.
// It can live inside another bot (`shared`): that bot keeps its webhook and passes updates here
// through takeShared().
var crypto = require('crypto');
var axios = require('axios');
var users = require('./home-users');
var data = require('./home-data');
var access = require('./home-access');
var schedule = require('./home-schedule');
var i18n = require('./home-i18n');

var ORIGIN = process.env.HOME_BASE_URL || 'https://home.dimazvali.com';
var _token = null;
var _name = null;
var _shared = false;

// Params with Buffers in them (photos) go as a form, the rest as JSON.
var _api = function(method, params) {
  params = params || {};
  var url = 'https://api.telegram.org/bot' + _token + '/' + method;
  if (!Object.keys(params).some(function(k) { return Buffer.isBuffer(params[k]); })) {
    return axios.post(url, params, { timeout: 15000 }).then(function(r) { return r.data.result; });
  }
  var form = new FormData();
  Object.keys(params).forEach(function(k) {
    var v = params[k];
    if (Buffer.isBuffer(v)) form.append(k, new Blob([v], { type: 'image/jpeg' }), k + '.jpg');
    else form.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  });
  return fetch(url, { method: 'POST', body: form, signal: AbortSignal.timeout(30000) }).then(async function(r) {
    var body = await r.json().catch(function() { return {}; });
    if (r.ok && body.ok) return body.result;
    // shaped like an axios error, so that describe() and the 403 check work the same
    var e = new Error('Telegram ' + r.status);
    e.response = { status: r.status, data: body };
    throw e;
  });
};

function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// axios errors carry the request URL and with it the bot token: never log them whole
function describe(e) { return (e.response && e.response.data && e.response.data.description) || e.message; }

// Derived from the bot token, so there is nothing extra to configure.
function webhookSecret() { return crypto.createHmac('sha256', String(_token)).update('home-webhook').digest('hex'); }

// What to send to setWebhook for a bot that may be shared with home. Every setWebhook call replaces the
// whole setting: one without the secret silently breaks sign-in and the "Выполнено" buttons.
function hookFor(url) {
  return _token && _shared ? { url: url, secret_token: webhookSecret() } : { url: url };
}

// opts: { token, shared: boolean, webhook: boolean, name? and api? (tests) }
async function init(opts) {
  _token = opts.token || null;
  _shared = !!opts.shared;
  if (opts.api) _api = opts.api;
  if (!_token) return console.log('[home-bot] HOME_BOT_TOKEN is not set, Telegram is off');
  try {
    _name = opts.name || (await _api('getMe')).username;
    if (opts.webhook && _shared) {
      // Same address, plus the secret: without it anybody could post a made-up "Войти" press to the
      // public address and sign in as another person.
      var hook = await _api('getWebhookInfo');
      if (hook.url) {
        var same = hookFor(hook.url);
        if (hook.allowed_updates) same.allowed_updates = hook.allowed_updates;
        await _api('setWebhook', same);
      } else console.error('[home-bot] the shared bot has no webhook, sign-in by Telegram will not work');
    } else if (opts.webhook) {
      await _api('setWebhook', { url: ORIGIN + '/tg/hook', secret_token: webhookSecret(), allowed_updates: ['message', 'callback_query'] });
    }
  } catch (e) { console.error('[home-bot] init:', describe(e)); }
}

function isOn() { return !!(_token && _name); }
function status() { return { on: isOn(), name: _name, shared: _shared }; }
function loginLink(id) { return 'https://t.me/' + _name + '?start=login_' + id; }

// msg: { lang, title, text, url, occId?, photos? } → 'sent' | 'blocked' | 'failed'
// One photo goes with the text as its caption; several go as an album, the text with the buttons after it.
async function sendReminder(tgId, msg) {
  if (!_token) return 'failed';
  var tr = i18n.translator(msg.lang);
  var buttons = [];
  if (msg.occId) buttons.push({ text: tr('✅ Выполнено'), callback_data: 'done:' + msg.occId });
  buttons.push({ text: tr('Открыть'), url: msg.url });
  var text = '<b>' + esc(msg.title) + '</b>\n' + esc(msg.text);
  // photos go by fetch() and FormData (Node 18+); on an older Node the text still goes
  var pics = typeof fetch === 'function' && typeof FormData === 'function' ? msg.photos || [] : [];
  try {
    if (pics.length === 1 && text.length <= 1024) {
      await _api('sendPhoto', { chat_id: tgId, photo: pics[0], caption: text, parse_mode: 'HTML', reply_markup: { inline_keyboard: [buttons] } });
      return 'sent';
    }
    if (pics.length) {
      var album = { chat_id: tgId, media: pics.map(function(p, i) { return { type: 'photo', media: 'attach://p' + i }; }) };
      pics.forEach(function(p, i) { album['p' + i] = p; });
      await _api(pics.length > 1 ? 'sendMediaGroup' : 'sendPhoto', pics.length > 1 ? album : { chat_id: tgId, photo: pics[0] });
    }
    await _api('sendMessage', { chat_id: tgId, parse_mode: 'HTML', text: text, reply_markup: { inline_keyboard: [buttons] } });
    return 'sent';
  } catch (e) {
    if (e.response && e.response.status === 403) return 'blocked';
    console.error('[home-bot] send:', describe(e));
    return 'failed';
  }
}

// The current profile picture → Buffer | null. Its address contains the bot token and must not leave the server.
async function profilePhoto(tgId) {
  if (!_token) return null;
  try {
    var found = await _api('getUserProfilePhotos', { user_id: Number(tgId), limit: 1 });
    var sizes = found && found.photos && found.photos[0];
    if (!sizes) return null;
    var size = sizes.find(function(s) { return s.width >= 256; }) || sizes[sizes.length - 1];
    var file = await _api('getFile', { file_id: size.file_id });
    var r = await axios.get('https://api.telegram.org/file/bot' + _token + '/' + file.file_path, { responseType: 'arraybuffer', timeout: 15000, maxContentLength: 5e6 });
    return Buffer.from(r.data);
  } catch (e) {
    console.error('[home-bot] photo:', describe(e));
    return null;
  }
}

// lang: the one chosen on the site if we know it, otherwise the one of the Telegram app
function speak(lang, from) { return i18n.translator(lang || i18n.fromTelegram(from && from.language_code)); }

async function onStart(msg, user) {
  var m = /^\/start(?:@\S+)?\s+login_([a-f0-9]{32})\s*$/.exec(msg.text);
  var t = m && await users.peekTelegram(m[1]);
  var tr = speak((t && t.lang) || (user && user.lang), msg.from);
  if (!m) return _api('sendMessage', { chat_id: msg.chat.id, text: tr('Здесь будут напоминания о домашних делах. Войти и посмотреть дела: {url}', { url: ORIGIN }) });
  if (!t) return _api('sendMessage', { chat_id: msg.chat.id, text: tr('Ссылка устарела. Вернитесь на сайт и начните ещё раз.') });
  var link = t.purpose === 'link';
  return _api('sendMessage', {
    chat_id: msg.chat.id, parse_mode: 'HTML',
    text: (link ? tr('Подключить этот Telegram к вашему аккаунту?') : tr('Войти в домашние дела?'))
      + '\n\n' + tr('Код на сайте должен быть {code}. Если код другой или вы ничего не открывали, не нажимайте кнопку.', { code: '<b>' + t.checkCode + '</b>' }),
    reply_markup: { inline_keyboard: [[{ text: link ? tr('Подключить') : tr('Войти'), callback_data: 'login:' + m[1] }]] },
  });
}

function edit(q, text) {
  if (!q.message) return null;
  return _api('editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id, parse_mode: 'HTML', text: text });
}

async function onLogin(q, id) {
  var t = await users.peekTelegram(id);
  var tr = speak(t && t.lang, q.from);
  var ok = await users.confirmTelegram(id, q.from);
  await _api('answerCallbackQuery', { callback_query_id: q.id });
  await edit(q, ok ? tr('Готово. Вернитесь на сайт, он откроется сам.') : tr('Ссылка устарела. Вернитесь на сайт и начните ещё раз.'));
}

async function onDone(q, occId) {
  function answer(text, alert) { return _api('answerCallbackQuery', { callback_query_id: q.id, text: text, show_alert: !!alert }); }
  var user = await users.getUserByTg(q.from.id);
  var tr = speak(user && user.lang, q.from);
  var occ = user && await data.getOccurrence(occId);
  var found = occ && await access.load(occ.calendarId, user.id);
  if (!found || !access.can(found.role, 'complete')) return answer(tr('Это дело вам больше недоступно.'), true);
  var after;
  try { after = await data.setDone(occId, true, user, found.cal.tz); } catch (e) {
    if (!e.input) throw e;
    return answer(tr(e.message), true);
  }
  if (!after) return answer(tr('Это дело уже удалили.'), true);
  await answer(tr('Отмечено'));
  await edit(q, '✅ <b>' + esc(after.title) + '</b>\n' + tr('Выполнено: {name}, {time}', { name: esc(after.doneByName), time: schedule.localTime(after.doneAt, found.cal.tz) }));
}

// For the webhook of the bot this one shares a token with. header: x-telegram-bot-api-secret-token.
// → true when the update was meant for home and must not be handled any further
function takeShared(update, header) {
  if (!_token || !_shared || !update) return false;
  var trusted = header === webhookSecret();
  var msg = update.message;
  var mine = (update.callback_query && /^(login|done):/.test(update.callback_query.data || ''))
    || (msg && /^\/start(?:@\S+)?\s+login_/.test(msg.text || ''));
  if (!trusted) {
    if (mine) console.error('[home-bot] an update without the webhook secret was dropped');
    return !!mine;
  }
  // any private message shows that the person has unblocked the bot
  if (mine || (msg && msg.chat && msg.chat.type === 'private')) handleUpdate(mine ? update : { message: Object.assign({}, msg, { text: '' }) });
  return !!mine;
}

async function handleUpdate(update) {
  try {
    var msg = update.message;
    if (msg && msg.chat && msg.chat.type === 'private' && msg.from) {
      var user = await users.getUserByTg(msg.from.id);
      if (user && user.tgBlocked) await users.setTgBlocked(user.id, false);
      if (/^\/start/.test(msg.text || '')) await onStart(msg, user);
      return;
    }
    var q = update.callback_query;
    var m = q && /^(login|done):([A-Za-z0-9_-]+)$/.exec(q.data || '');
    if (m && m[1] === 'login') await onLogin(q, m[2]);
    if (m && m[1] === 'done') await onDone(q, m[2]);
  } catch (e) { console.error('[home-bot] update:', describe(e)); }
}

module.exports = { init: init, isOn: isOn, status: status, takeShared: takeShared, loginLink: loginLink, webhookSecret: webhookSecret, hookFor: hookFor, sendReminder: sendReminder, profilePhoto: profilePhoto, handleUpdate: handleUpdate };
