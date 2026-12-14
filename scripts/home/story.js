'use strict';
// Draws the promo story of home.dimazvali.com, 1080x1920: promo/home/story-ru.mp4 and .png (the cover), the same for en.
// Chores get done one by one, the last one after a reminder. Needs ffmpeg and Edge or Chrome:
//   node scripts/home/story.js [path to the browser]
// The top 250 and the bottom 340 pixels stay free of text: the apps put their own buttons and the link sticker there.
var { spawn, spawnSync } = require('child_process');
var fs = require('fs');
var os = require('os');
var path = require('path');
var i18n = require('../../lib/home-i18n');

var ROOT = path.join(__dirname, '../..');
var OUT = path.join(ROOT, 'promo/home');
var BROWSER = process.argv[2] || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
var FPS = 30;
var SECONDS = 9;
var COVER = 4.9; // the moment shown on the still picture
var PORT = 9455;
var css = fs.readFileSync(path.join(ROOT, 'public/stylesheets/home/style.css'), 'utf8');
var icon = fs.readFileSync(path.join(ROOT, 'public/images/home/icon.svg'), 'utf8');

// Said only here, so not in the dictionary of the site.
var TEXT = {
  ru: { note: 'Напоминание для Лёвы', about: 'Распределите дела и отправьте ссылку. Сервис сам напомнит каждому.' },
  en: { note: 'Reminder for Leo', about: 'Share out the chores and send a link. Everyone gets their own reminders.' },
};

// Runs in the page: puts everything where it is at second `t`.
function seek(t) {
  var DONE = [1.3, 2.1, 2.9, 6.1];
  function ease(from, length) { var x = Math.min(1, Math.max(0, (t - from) / length)); return 1 - Math.pow(1 - x, 3); }
  var left = 0;
  document.querySelectorAll('.chore').forEach(function(el, i) {
    var p = ease(DONE[i], .7);
    if (t < DONE[i] + .1) left++;
    el.classList.toggle('done', t >= DONE[i]);
    el.style.background = p > 0 && p < 1 ? 'radial-gradient(circle at calc(100% - 66px) 66px, var(--done) ' + p * 620 + 'px, var(--tile) ' + (p * 620 + 2) + 'px)' : '';
    // a press: the tile gives way and comes back
    var press = Math.max(0, 1 - Math.abs(t - DONE[i]) / .16);
    el.style.scale = 1 - press * .035;
  });
  document.querySelectorAll('[data-left]').forEach(function(el) { el.hidden = Number(el.dataset.left) !== left; });
  var shown = ease(3.9, .55) - ease(6.5, .45);
  var note = document.querySelector('.note');
  note.style.opacity = Math.min(1, shown * 1.6);
  note.style.translate = '0 ' + (1 - shown) * -70 + 'px';
}

function tile(tr, time, title, who) {
  return '<li class="chore"><span class="tick"></span><div class="open"><strong>' + tr(title) + '</strong><span>' + tr('до {time}', { time: time }) + '</span><em>' + tr(who) + '</em></div></li>';
}
function count(tr, left) {
  return '<span data-left="' + left + '">' + (left ? tr('Осталось {left} из {total}.', { left: left, total: 4 }) : tr('Всё сделано.')) + '</span>';
}

function page(tr) {
  return '<!doctype html><html lang="' + tr.lang + '"><meta charset="utf-8">'
    + '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Onest:wght@400;500;600&display=block"><style>' + css
    + '*,*::before{transition:none!important;animation:none!important}html,body{width:1080px;height:1920px;min-height:0;overflow:hidden}'
    + '.story{position:relative;height:1920px;padding:250px 72px 0}'
    + '.name{display:flex;align-items:center;gap:20px;font-size:38px;font-weight:500;margin-bottom:34px}.name svg{width:76px;height:76px;border-radius:18px}'
    + '.story h1{font-size:96px;line-height:1.02;letter-spacing:-.045em}'
    + '.story .count{font-size:38px;line-height:1.3;margin:44px 0 22px;color:var(--soft)}'
    + '.story .chores{grid-template-columns:1fr 1fr;gap:10px}'
    + '.story .chore{min-height:312px!important;border-radius:22px!important}'
    + '.story .open{padding:32px!important}.story .open strong{font-size:44px!important}.story .open span,.story .open em{font-size:32px!important}.story .open span{min-height:62px!important}'
    + '.story .tick{width:132px!important;height:132px!important}.story .tick::before{width:66px!important;height:66px!important;border-width:3px;border-radius:15px!important;background-size:42px!important}'
    + '.story .today-wall{position:relative}.note{position:absolute;left:0;right:0;top:8px;display:grid;grid-template-columns:auto 1fr auto;gap:4px 26px;align-items:center;padding:30px 34px;border-radius:30px;background:#fff;box-shadow:0 24px 70px rgba(29,43,80,.28)}'
    + '.note svg{width:88px;height:88px;border-radius:20px;grid-row:1/3}.note strong{font-size:40px;font-weight:600;line-height:1.2;letter-spacing:-.015em}.note span{font-size:32px;color:var(--soft);line-height:1.3;grid-column:2}.note time{font-size:30px;color:var(--soft)}'
    + '.about{margin:34px 0 14px;font-size:34px;line-height:1.3;text-wrap:balance}'
    + '.site{font-size:46px;line-height:1.2;font-weight:600;letter-spacing:-.02em;color:var(--action)}'
    + '</style><body><div class="story"><p class="name">' + icon + tr('Домашние дела') + '</p><h1>' + tr('Уезжаете из дома или собираете коммуну?') + '</h1>'
    + '<p class="count">' + [4, 3, 2, 1, 0].map(function(n) { return count(tr, n); }).join('') + '</p>'
    + '<div class="today-wall"><ul class="chores">' + tile(tr, '9:00', 'Покормить кота', 'Анна') + tile(tr, '12:00', 'Полить фикус', 'Анна')
    + tile(tr, '18:00', 'Забрать почту', 'Лёва') + tile(tr, '20:00', 'Вынести мусор', 'Лёва') + '</ul>'
    + '<div class="note">' + icon.replace(/sky/g, 'sky2') + '<strong>' + tr('Пора: вынести мусор') + '</strong><time>20:00</time><span>' + TEXT[tr.lang].note + '</span></div></div>'
    + '<p class="about">' + TEXT[tr.lang].about + '</p><p class="site">home.dimazvali.com</p></div><script>' + seek + '</script></body></html>';
}

function sleep(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }

async function connect() {
  for (var i = 0; i < 50; i++) {
    try {
      var tab = (await (await fetch('http://127.0.0.1:' + PORT + '/json')).json()).find(function(x) { return x.type === 'page'; });
      var ws = new WebSocket(tab.webSocketDebuggerUrl);
      await new Promise(function(ok, no) { ws.onopen = ok; ws.onerror = no; });
      var n = 0;
      var waiting = {};
      ws.onmessage = function(m) { var d = JSON.parse(m.data); if (waiting[d.id]) { waiting[d.id](d); delete waiting[d.id]; } };
      return function(method, params) {
        return new Promise(function(ok, no) {
          waiting[++n] = function(d) { if (d.error || (d.result && d.result.exceptionDetails)) no(new Error(method + ': ' + JSON.stringify(d.error || d.result.exceptionDetails))); else ok(d.result); };
          ws.send(JSON.stringify({ id: n, method: method, params: params || {} }));
        });
      };
    } catch (e) { await sleep(200); }
  }
  throw new Error('the browser did not start');
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'home-story-'));
  var browser = spawn(BROWSER, ['--headless=new', '--hide-scrollbars', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(tmp, 'profile'), 'about:blank'], { stdio: 'ignore' });
  try {
    var cdp = await connect();
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });
    async function shot(t, file) {
      await cdp('Runtime.evaluate', { expression: 'seek(' + t + ')' });
      fs.writeFileSync(file, Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    }
    for (var lang of i18n.LANGS) {
      var html = path.join(tmp, lang + '.html');
      fs.writeFileSync(html, page(i18n.translator(lang)));
      await cdp('Page.navigate', { url: 'file:///' + html.replace(/\\/g, '/') });
      await sleep(1500);
      await cdp('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => 1)', awaitPromise: true });
      var frames = path.join(tmp, lang);
      fs.mkdirSync(frames);
      for (var i = 0; i < FPS * SECONDS; i++) await shot(i / FPS, path.join(frames, String(i).padStart(4, '0') + '.png'));
      await shot(COVER, path.join(OUT, 'story-' + lang + '.png'));
      // a silent track: some apps refuse a video without sound
      var r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-i', path.join(frames, '%04d.png'), '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-shortest',
        // a little grain hides the steps in the soft background gradients
        '-vf', 'noise=alls=4,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
        '-c:a', 'aac', '-movflags', '+faststart', path.join(OUT, 'story-' + lang + '.mp4')], { encoding: 'utf8' });
      if (r.status !== 0) throw new Error('ffmpeg: ' + (r.stderr || r.error));
    }
  } finally { browser.kill(); }
}
main().then(function() { process.exit(0); }, function(e) { console.error(e.message); process.exit(1); });
