'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('fs');
var path = require('path');
var express = require('express');
var i18n = require('../lib/home-i18n');
var users = require('../lib/home-users');
var data = require('../lib/home-data');
var mailer = require('../lib/home-mailer');
var makeFakeDb = require('./helpers/fake-firestore');

var ROOT = path.join(__dirname, '..');
function files(dir, re) { return fs.readdirSync(path.join(ROOT, dir)).filter(function(f) { return re.test(f); }).map(function(f) { return path.join(ROOT, dir, f); }); }
var VIEWS = files('views/home', /\.pug$/);
var CODE = files('public/javascripts/home', /^(?!i18n)\w+\.js$/).concat(files('lib', /^home-(?!i18n|mailer|alerts)\w+\.js$/), files('routes', /^home(-(?!admin)\w+)?\.js$/));

// home-alerts.js and home-admin.js are read by one person, in Russian.
// Everything Russian in quotes is a key of the dictionary, whether translated on the spot or later
test('every Russian text of the site has an English translation', function() {
  var missing = [];
  function check(file, text) {
    if (/[а-яё]/i.test(text) && text !== 'Русский' && !(text in i18n.EN)) missing.push(path.basename(file) + ': ' + text);
  }
  VIEWS.concat(CODE, path.join(ROOT, 'lib/home-mailer.js')).forEach(function(file) {
    var mail = /home-mailer/.test(file); // its other texts are for the admin panel
    fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach(function(line) {
      if (/^\s*\/\//.test(line)) return;
      (line.match(mail ? /tr\('[^']*'/g : /'[^']*'/g) || []).forEach(function(q) { check(file, q.slice(q.indexOf("'") + 1, -1)); });
      if (/\.pug$/.test(file)) check(file, line.replace(/'[^']*'/g, ''));
    });
  });
  assert.deepEqual(missing, []);
});

test('translations keep the same {values} and have no Russian left', function() {
  function values(s) { return (s.match(/\{\w+\}/g) || []).sort().join(); }
  Object.keys(i18n.EN).forEach(function(k) {
    assert.equal(values(i18n.EN[k]), values(k), k);
    assert.doesNotMatch(i18n.EN[k], /[а-яё]/i);
  });
});

test('values are put in as they are, even when they look like a placeholder', function() {
  assert.equal(i18n.translator('en')('Сделано: {title}', { title: '{x} $& {title}' }), 'Done: {x} $& {title}');
  assert.equal(i18n.translator('nope')('Открыть'), 'Открыть');
});

test('the sign-in letter in English', function() {
  var mail = mailer.buildLogin('123456', 'https://x.example', 'en');
  assert.equal(mail.subject, '123456 is your sign-in code');
  assert.doesNotMatch(mail.html + mail.text + mail.from, /[а-яё]/i);
});

test('letters go from the mailbox of the domain, Gmail is the second choice', function() {
  var gmail = { GMAIL_USER: 'g@gmail.com', GMAIL_PASS: 'p' };
  var own = { HOME_MAIL_USER: 'home@example.com', HOME_MAIL_PASS: 'p' };
  assert.deepEqual([mailer.settings(Object.assign({}, gmail, own)).auth.user, mailer.settings(own).host], ['home@example.com', 'smtp.hostinger.com']);
  assert.equal(mailer.settings(gmail).service, 'gmail');
  assert.equal(mailer.settings({ HOME_MAIL_USER: 'home@example.com' }), null);
});

async function serve(t) {
  var db = makeFakeDb();
  data.init(db);
  users.init(db);
  var app = express();
  app.set('views', path.join(ROOT, 'views'));
  app.set('view engine', 'pug');
  app.use(require('cookie-parser')('secret'));
  app.use(express.json());
  app.get('/test-as/:uid', function(req, res) { users.setSession(res, { id: req.params.uid }); res.send('ok'); });
  app.use(require('../routes/home-account'));
  app.use(require('../routes/home-pages'));
  var develop = process.env.develop;
  process.env.develop = 'true';
  var server = app.listen(0);
  t.after(function() { server.close(); if (develop === undefined) delete process.env.develop; else process.env.develop = develop; });
  var base = 'http://localhost:' + server.address().port;
  // http.get: fetch always adds an Accept-Language of its own
  function get(url, headers) {
    return new Promise(function(resolve, reject) {
      require('http').get(base + url, { headers: headers || {}, agent: false }, function(r) {
        var body = '';
        r.on('data', function(d) { body += d; }).on('end', function() { resolve({ status: r.statusCode, headers: r.headers, body: body, lang: (/<html lang="(\w+)"/.exec(body) || [])[1] }); });
      }).on('error', reject);
    });
  }
  return { db: db, get: get };
}

test('the language comes from the address, then the cookie, then the browser', async function(t) {
  var s = await serve(t);
  assert.equal((await s.get('/')).lang, 'ru');
  assert.equal((await s.get('/', { 'accept-language': 'ru-RU,ru;q=0.9,en;q=0.8' })).lang, 'ru');
  assert.equal((await s.get('/', { 'accept-language': 'ka,en;q=0.8' })).lang, 'en');
  assert.equal((await s.get('/', { 'accept-language': 'ka' })).lang, 'en');
  assert.equal((await s.get('/', { 'accept-language': 'ru', cookie: 'homeLang=en' })).lang, 'en');
  var chosen = await s.get('/?lang=ru', { cookie: 'homeLang=en' });
  assert.equal(chosen.lang, 'ru');
  assert.match(String(chosen.headers['set-cookie']), /homeLang=ru/);
  assert.equal((await s.get('/?lang=constructor')).lang, 'ru');
});

test('only the landing page is open to search engines, and both languages point at each other', async function(t) {
  var s = await serve(t);
  var en = await s.get('/?lang=en');
  assert.equal(en.headers['x-robots-tag'], undefined);
  assert.doesNotMatch(en.body, /noindex/);
  assert.doesNotMatch(en.body.replace("Русский", ""), /[а-яё]/i);
  assert.match(en.body, /<link rel="canonical" href="https:\/\/home\.dimazvali\.com\/\?lang=en">/);
  assert.match(en.body, /hreflang="ru" href="https:\/\/home\.dimazvali\.com\/"/);
  assert.match(en.body, /property="og:image" content="https:\/\/home\.dimazvali\.com\/images\/home\/og-en\.png/);
  var login = await s.get('/login');
  assert.match(login.headers['x-robots-tag'], /noindex/);
  assert.match(login.body, /noindex/);
});

test('an account keeps its language, and the preview of an invitation speaks the language of the inviter', async function(t) {
  var s = await serve(t);
  s.db._store.homeUsers = { own: { name: 'Ann', email: 'a@example.com' } };
  var session = String((await s.get('/test-as/own')).headers['set-cookie']).split(';')[0];
  assert.equal((await s.get('/', { cookie: session, 'accept-language': 'en' })).lang, 'en');
  assert.equal(s.db._store.homeUsers.own.lang, 'en');
  // another device with a Russian browser does not change it, an explicit choice does
  assert.equal((await s.get('/', { cookie: session, 'accept-language': 'ru' })).lang, 'en');
  var day = new Date().toISOString().slice(0, 10);
  var cal = await data.createCalendar('own', { name: 'Trip', startDate: day, endDate: day, tz: 'UTC' });
  var preview = await s.get('/join/' + cal.inviteToken);
  assert.match(preview.body, /og:title" content="Trip"/);
  assert.match(preview.body, /og:description" content="Ann invites you/);
  assert.equal((await s.get('/join/' + cal.inviteToken, { 'accept-language': 'ru' })).lang, 'ru');
  await s.get('/me?lang=ru', { cookie: session });
  assert.equal(s.db._store.homeUsers.own.lang, 'ru');
});
