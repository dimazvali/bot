'use strict';
var nodemailer = require('nodemailer');
var i18n = require('./home-i18n');

var transporter = null;
var sender = null; // the address letters come from

// A mailbox of the domain itself (HOME_MAIL_USER, HOME_MAIL_PASS; Hostinger unless HOME_MAIL_HOST says
// otherwise), or the Gmail account the other sites here use.
function settings(env) {
  var own = env.HOME_MAIL_USER && env.HOME_MAIL_PASS;
  if (own) return { host: env.HOME_MAIL_HOST || 'smtp.hostinger.com', port: 465, secure: true, auth: { user: env.HOME_MAIL_USER, pass: env.HOME_MAIL_PASS } };
  if (env.GMAIL_USER && env.GMAIL_PASS) return { service: 'gmail', auth: { user: env.GMAIL_USER, pass: env.GMAIL_PASS } };
  return null;
}

function init() {
  var s = settings(process.env);
  if (!s) return;
  sender = s.auth.user;
  transporter = nodemailer.createTransport(Object.assign(s, { connectionTimeout: 15000, greetingTimeout: 15000 }));
}

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// parts: { lang, heading, body, code?, button, url, footer }, all plain text
function layout(parts) {
  return '<!DOCTYPE html><html lang="' + parts.lang + '"><body style="margin:0;background:#e8f0fd;">'
    + '<div style="font-family:Arial,Helvetica,sans-serif;max-width:460px;margin:0 auto;padding:32px 20px;color:#1d2b50;">'
    + '<div style="background:#ffffff;border-radius:14px;padding:26px 24px;">'
    + '<h1 style="font-size:20px;margin:0 0 12px;">' + esc(parts.heading) + '</h1>'
    + '<p style="font-size:15px;line-height:1.5;margin:0 0 20px;white-space:pre-line;">' + esc(parts.body) + '</p>'
    + (parts.code ? '<p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:0 0 20px;">' + esc(parts.code) + '</p>' : '')
    + '<p style="margin:0;"><a href="' + esc(parts.url) + '" style="display:inline-block;background:#2b5fe3;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 20px;border-radius:10px;">' + esc(parts.button) + '</a></p>'
    + '</div><p style="font-size:12px;color:#515e86;margin:16px 4px 0;">' + esc(parts.footer) + '</p></div></body></html>';
}

function plain(parts) {
  return [parts.heading, parts.body, parts.code, parts.button + ': ' + parts.url, parts.footer].filter(Boolean).join('\n\n');
}

function buildLogin(code, url, lang) {
  var tr = i18n.translator(lang);
  var parts = {
    lang: tr.lang,
    heading: tr('Вход в домашние дела'),
    body: tr('Введите код на сайте или нажмите кнопку. Код действует 15 минут.'),
    code: code, button: tr('Войти'), url: url,
    footer: tr('Если вы не запрашивали вход, ничего делать не нужно.'),
  };
  return { from: tr('Домашние дела'), subject: tr('{code} — код для входа', { code: code }), html: layout(parts), text: plain(parts) };
}

// msg.lang: the language msg is already written in
function buildReminder(msg) {
  var tr = i18n.translator(msg.lang);
  var parts = { lang: tr.lang, heading: msg.title, body: msg.text, button: tr('Открыть'), url: msg.url, footer: tr('Чтобы получать напоминания в Telegram, подключите его в профиле.') };
  return { from: tr('Домашние дела'), subject: msg.title.replace(/[\r\n]+/g, ' '), html: layout(parts), text: plain(parts) };
}

// → true when handed over to the mail server
async function send(to, mail) {
  if (!transporter) {
    // locally there is no mailbox: print the letter so that sign-in can be tried out
    if (process.env.develop === 'true') { console.log('[home-mailer] →', to, '\n' + mail.text); return true; }
    console.error('[home-mailer] HOME_MAIL_USER / HOME_MAIL_PASS are not set');
    return false;
  }
  await transporter.sendMail(Object.assign({}, mail, { from: '"' + mail.from + '" <' + sender + '>', to: to }));
  return true;
}

// For the admin panel: is the mailbox reachable and does it accept the password? Sends nothing.
// → { ok: true } | { ok: false, reason }
async function check() {
  if (!transporter) {
    return { ok: false, reason: 'На сервере не заданы HOME_MAIL_USER и HOME_MAIL_PASS.' };
  }
  try { await transporter.verify(); return { ok: true }; } catch (e) {
    if (e.code === 'EAUTH') return { ok: false, reason: 'Почтовый сервер не принял пароль для ' + sender + (/@gmail\.com$/.test(sender) ? ' (нужен пароль приложения, обычный не подходит)' : '') + '. Ответ: ' + e.message };
    if (/^(ETIMEDOUT|ECONNECTION|ESOCKET|EDNS)$/.test(e.code)) return { ok: false, reason: 'Не удаётся соединиться с почтовым сервером, возможно, хостинг закрыл почтовые порты. Ответ: ' + e.message };
    return { ok: false, reason: e.message };
  }
}

module.exports = {
  init: init,
  settings: settings,
  sender: function() { return sender; },
  check: check,
  buildLogin: buildLogin,
  buildReminder: buildReminder,
  sendLogin: function(to, code, url, lang) { return send(to, buildLogin(code, url, lang)); },
  sendReminder: function(to, msg) { return send(to, buildReminder(msg)); },
};
