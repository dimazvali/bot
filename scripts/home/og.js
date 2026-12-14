'use strict';
// Draws the link previews of home.dimazvali.com: public/images/home/og-ru.png and og-en.png, and
// og-invite-*.png, the same without the headline: lib/home-og.js puts the name of a calendar there.
// Run after changing the headline or the design: node scripts/home/og.js [path to Edge or Chrome]
var { execFileSync } = require('child_process');
var fs = require('fs');
var os = require('os');
var path = require('path');
var i18n = require('../../lib/home-i18n');

var ROOT = path.join(__dirname, '../..');
var BROWSER = process.argv[2] || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
var css = fs.readFileSync(path.join(ROOT, 'public/stylesheets/home/style.css'), 'utf8');
var icon = fs.readFileSync(path.join(ROOT, 'public/images/home/icon.svg'), 'utf8');

function tile(tr, time, title, who, done) {
  return '<li class="chore' + (done ? ' done' : '') + '"><span class="tick"></span><div class="open"><strong>' + tr(title) + '</strong><span>'
    + tr('до {time}', { time: time }) + '</span><em>' + tr(who) + '</em></div></li>';
}

function page(tr, invite) {
  return '<!doctype html><html lang="' + tr.lang + '"><meta charset="utf-8">'
    + '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Onest:wght@400;500;600&display=block"><style>' + css
    + 'html,body{width:1200px;height:630px;min-height:0;overflow:hidden}'
    + '.og{display:grid;grid-template-columns:552px 480px;gap:48px;align-items:center;height:630px;padding:0 60px}'
    + '.og .name{display:flex;align-items:center;gap:16px;font-size:28px;font-weight:500;margin-bottom:34px}'
    + '.og svg{width:60px;height:60px;border-radius:14px}'
    + '.og h1{font-size:66px;line-height:1.04;letter-spacing:-.045em}'
    + '.og .chores{grid-template-columns:236px 236px;gap:8px}'
    + '.og .chore{min-height:251px!important;border-radius:16px!important}'
    + '.og .open{padding:24px!important}.og .open strong{font-size:32px!important}.og .open span,.og .open em{font-size:22px!important}'
    + '.og .tick{width:84px!important;height:84px!important}.og .tick::before{width:46px!important;height:46px!important;background-size:28px!important}'
    + (invite ? '.og h1{visibility:hidden}.og .name{position:absolute;top:60px;left:60px}' : '')
    + '</style><body><div class="og"><div><p class="name">' + icon + tr('Домашние дела') + '</p><h1>' + tr('Уезжаете из дома или собираете коммуну?') + '</h1></div>'
    + '<div class="today-wall"><ul class="chores">' + tile(tr, '9:00', 'Покормить кота', 'Анна', true) + tile(tr, '12:00', 'Полить фикус', 'Анна')
    + tile(tr, '18:00', 'Забрать почту', 'Лёва') + tile(tr, '20:00', 'Вынести мусор', 'Лёва') + '</ul></div></div></body></html>';
}

var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'home-og-'));
i18n.LANGS.map(function(lang) { return [lang, 'og-']; }).concat(i18n.LANGS.map(function(lang) { return [lang, 'og-invite-']; })).forEach(function(x) {
  var name = x[1] + x[0];
  var html = path.join(tmp, name + '.html');
  fs.writeFileSync(html, page(i18n.translator(x[0]), x[1] === 'og-invite-'));
  execFileSync(BROWSER, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--window-size=1200,630',
    '--virtual-time-budget=8000', '--user-data-dir=' + path.join(tmp, 'profile'), '--screenshot=' + path.join(ROOT, 'public/images/home/' + name + '.png'), 'file:///' + html.replace(/\\/g, '/')], { stdio: 'ignore' });
});
