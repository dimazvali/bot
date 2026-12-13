'use strict';
// Which language to speak with whom on home.dimazvali.com. The texts are in the file shared with the browser.
var texts = require('../public/javascripts/home/i18n');

var LANGS = ['ru', 'en'];
var COOKIE = 'homeLang';
var translators = { ru: texts.translator('ru'), en: texts.translator('en') };

function known(lang) { return LANGS.indexOf(lang) !== -1 ? lang : null; }
function translator(lang) { return translators[known(lang) || 'ru']; }

// The choice in the address (?lang=en), the one in the cookie, then the browser. A request that names
// no languages at all (link previews, crawlers) gets Russian.
function fromRequest(req) {
  return known(req.query.lang) || known(req.cookies && req.cookies[COOKIE])
    || (req.get('accept-language') ? req.acceptsLanguages(LANGS) || 'en' : 'ru');
}

// code: language_code of a Telegram user
function fromTelegram(code) { return !code || /^(ru|uk|be|kk)\b/.test(code) ? 'ru' : 'en'; }

function use(res, lang) {
  res.locals.lang = translator(lang).lang;
  res.locals.tr = translator(lang);
}

function remember(res, lang) {
  res.cookie(COOKIE, lang, { httpOnly: true, sameSite: 'lax', secure: process.env.develop !== 'true', maxAge: 365 * 24 * 60 * 60 * 1000 });
}

module.exports = { EN: texts.EN, LANGS: LANGS, known: known, translator: translator, fromRequest: fromRequest, fromTelegram: fromTelegram, use: use, remember: remember };
