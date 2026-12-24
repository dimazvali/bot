// "More from the lab": a carousel of the other /lab/ projects, shared by every lab page.
// <script src="/lab/more.js" defer></script>, then either
//   • an element with data-lab-more on the page (a scrolling page's footer): the carousel is drawn inside it;
//   • nothing (a full-screen app): a small button in a corner opens the carousel as a bottom sheet.
//     data-pos on the script tag picks the spot: bl (default), br, tl, tr, bc (bottom centre).
// Speaks the page's language (<html lang>, ru/en/ka) and follows it when the page switches language.
// The list below is the lab index (PROJECTS in lib/lab-index-page.js) in short — add a new project to both.
(function () {
  var PROJECTS = [
    // hidden for now (see lib/lab-index-page.js): { href: '/lab/wine/', thumb: 'wine', ru: ['Путь грузинского вина', 'анимированная карта'], en: ['The road of Georgian wine', 'animated map'], ka: ['ქართული ღვინის გზა', 'ანიმაციური რუკა'] },
    { href: '/lab/dogs/', thumb: 'dogs', ru: ['Bark & Order: Сололаки', 'игра'], en: ['Bark & Order: Sololaki', 'game'], ka: ['Bark & Order: სოლოლაკი', 'თამაში'] },
    { href: '/lab/snowflake/', thumb: 'snowflake', ru: ['Вырасти снежинку', 'симуляция'], en: ['Grow a snowflake', 'simulation'], ka: ['გაზარდე ფიფქი', 'სიმულაცია'] },
    { href: '/lab/ssimulator/', thumb: 'ssimulator', ru: ['Ссимулятор', 'игра для телефона'], en: ['Pissimulator', 'phone game'], ka: ['ფსიმულატორი', 'თამაში ტელეფონისთვის'] },
    { href: '/lab/hamsi/', thumb: 'hamsi', ru: ['Хамса идёт', 'игра'], en: ['The anchovy run', 'game'], ka: ['ქაფშია მოდის', 'თამაში'] },
    { href: '/lab/prospect/', thumb: 'prospect', ru: ['Разведка недр', 'игра'], en: ['Prospecting', 'game'], ka: ['წიაღის ძიება', 'თამაში'] },
    { href: '/lab/books/', thumb: 'books', ru: ['Куда улетели книги', 'карта'], en: ['Where the books flew', 'map'], ka: ['სად გაფრინდნენ წიგნები', 'რუკა'] },
    { href: '/lab/harvest/', thumb: 'harvest', ru: ['Что растим, кого разводим', 'карта и инфографика'], en: ['More grapes, fewer cows', 'map & charts'], ka: ['მეტი ყურძენი, ნაკლები ძროხა', 'რუკა და ინფოგრაფიკა'] },
    { href: '/lab/snow/', thumb: 'snow', ru: ['Снежинка с письмом', 'открытка'], en: ['A letter in a snowflake', 'greeting card'], ka: ['წერილი ფიფქში', 'ღია ბარათი'] },
    { href: 'https://home.dimazvali.com/', thumb: 'home', ru: ['Домашние дела', 'сервис'], en: ['Home Chores', 'web app'], ka: ['საოჯახო საქმეები', 'სერვისი'] },
    { href: '/lab/mountains/', thumb: 'mountains', ru: ['Горы Грузии', 'галерея и игра'], en: ['Mountains of Georgia', 'gallery & game'], ka: ['საქართველოს მთები', 'გალერეა და თამაში'] },
    { href: '/lab/tv-tower/', thumb: 'tv-tower', ru: ['Телебашня в разобранном виде', '3D-модель'], en: ['The TV tower taken apart', '3D model'], ka: ['ტელეანძა დაშლილი სახით', '3D მოდელი'] },
    { href: '/lab/toponyms/', thumb: 'toponyms', ru: ['Что в имени', 'карта и игра'], en: ["What's in a name", 'map & game'], ka: ['რა არის სახელში', 'რუკა და თამაში'] },
    { href: '/lab/ktm-5/', thumb: 'ktm-5', ru: ['КТМ-5 в разобранном виде', '3D-модель'], en: ['KTM-5 taken apart', '3D model'], ka: ['KTM-5 დაშლილი სახით', '3D მოდელი'] },
    { href: '/lab/tiflis-1913/', thumb: 'tiflis-1913', ru: ['Тифлис 1913D', '3D-модель'], en: ['Tiflis 1913D', '3D model'], ka: ['ტფილისი 1913D', '3D მოდელი'] },
    { href: '/lab/twins/', thumb: 'twins', ru: ['Побратимы', 'карта и игра'], en: ['Twin towns', 'map & game'], ka: ['დაძმობილებული ქალაქები', 'რუკა და თამაში'] },
    { href: '/lab/mosaic/', thumb: 'mosaic', ru: ['Дионис и Ариадна', 'игра'], en: ['Dionysus and Ariadne', 'game'], ka: ['დიონისე და არიადნე', 'თამაში'] },
    { href: '/lab/streets/', thumb: 'streets', ru: ['Чьи улицы Тбилиси', 'карта и угадайка'], en: ["Whose streets are Tbilisi's", 'map & quiz'], ka: ['ვისი ქუჩებია თბილისში', 'რუკა და ვიქტორინა'] },
    { href: '/lab/underground/', thumb: 'underground', ru: ['Подземный Тбилиси', '3D-модель'], en: ['Underground Tbilisi', '3D model'], ka: ['მიწისქვეშა თბილისი', '3D მოდელი'] },
    { href: 'https://it.dimazvali.com/blackout', thumb: 'blackout', ru: ['Тбилиси без света', 'игра'], en: ['Tbilisi blackout', 'game'], ka: ['თბილისი შუქის გარეშე', 'თამაში'] },
  ];
  var T = {
    ru: { more: 'Ещё из лаборатории', all: 'все проекты →', close: 'Закрыть', prev: 'Назад', next: 'Вперёд' },
    en: { more: 'More from the lab', all: 'all projects →', close: 'Close', prev: 'Back', next: 'Next' },
    ka: { more: 'კიდევ ლაბორატორიიდან', all: 'ყველა პროექტი →', close: 'დახურვა', prev: 'უკან', next: 'წინ' },
  };
  var script = document.currentScript;
  var pos = (script && script.dataset.pos) || 'bl';

  var CSS = '' +
    '.lm{--lm-paper:#f4f1ea;--lm-ink:#15120f;--lm-muted:#56514a;--lm-rule:#d8d3c8;font-family:"JetBrains Mono",ui-monospace,monospace;color:var(--lm-ink)}' +
    '.lm *{box-sizing:border-box}' +
    '.lm-head{display:flex;align-items:baseline;gap:12px;margin:0 0 10px}' +
    '.lm-head h2{margin:0;font:700 15px/1.2 Oswald,"Arial Narrow",sans-serif;letter-spacing:.06em;text-transform:uppercase}' +
    '.lm-head a{margin-left:auto;font-size:11px;letter-spacing:.06em;color:var(--lm-muted)}' +
    '.lm-nav{display:flex;gap:4px}' +
    '.lm button{font:inherit;color:inherit;background:none;border:1px solid var(--lm-ink);cursor:pointer;padding:0 8px;line-height:22px}' +
    '.lm button:hover{background:var(--lm-ink);color:var(--lm-paper)}' +
    '.lm-row{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-behavior:smooth;padding-bottom:6px;scrollbar-width:thin}' +
    '.lm-card{flex:0 0 220px;scroll-snap-align:start;text-decoration:none;color:inherit;display:block}' +
    '.lm-card img{display:block;width:100%;height:auto;aspect-ratio:16/10;object-fit:cover;border:1px solid var(--lm-ink);background:#e7e1d3;transition:transform .2s}' +
    '.lm-card:hover img{transform:translateY(-2px)}' +
    '.lm-card b{display:block;margin:7px 0 2px;font:500 15px/1.15 Oswald,"Arial Narrow",sans-serif;letter-spacing:.02em}' +
    '.lm-card span{font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--lm-muted)}' +
    'html[lang=ka] .lm-card b,html[lang=ka] .lm-head h2{font-family:"Noto Sans Georgian",sans-serif;text-transform:none;letter-spacing:0}' +
    '.lm-pill{position:fixed;z-index:50;background:rgba(244,241,234,.94)!important;padding:3px 10px!important;font-size:11px!important;letter-spacing:.06em;backdrop-filter:blur(4px)}' +
    '.lm-pill:hover{background:var(--lm-ink)!important}' +
    '.lm-pill.bl{left:16px;bottom:16px}.lm-pill.br{right:16px;bottom:16px}.lm-pill.tl{left:16px;top:16px}.lm-pill.tr{right:16px;top:16px}.lm-pill.bc{left:50%;bottom:16px;transform:translateX(-50%)}' +
    '.lm-sheet{position:fixed;z-index:60;left:0;right:0;bottom:0;background:var(--lm-paper);border-top:1px solid var(--lm-ink);padding:16px 20px 14px;box-shadow:0 -8px 30px rgba(0,0,0,.18);transform:translateY(105%);transition:transform .25s ease}' +
    '.lm-sheet.on{transform:none}' +
    '.lm-sheet .lm-x{margin-left:8px}' +
    '@media (max-width:600px){.lm-card{flex-basis:70%}.lm-sheet{padding:12px 12px 10px}.lm-nav{display:none}.lm-pill.bl,.lm-pill.br,.lm-pill.bc{bottom:10px}}' +
    '@media (prefers-reduced-motion:reduce){.lm-sheet,.lm-card img{transition:none}.lm-row{scroll-behavior:auto}}';

  function lang() { var l = document.documentElement.lang; return T[l] ? l : 'ru'; }
  function here(p) {
    if (/^https?:/.test(p.href)) return false;
    return location.pathname.indexOf(p.href) === 0;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function track(ev, extra) { if (window.gtag) window.gtag('event', ev, Object.assign({ from: location.pathname }, extra || {})); }

  // the carousel itself, into box; withClose adds the sheet's ✕
  function draw(box, withClose) {
    var l = lang(), t = T[l];
    var cards = PROJECTS.filter(function (p) { return !here(p); }).map(function (p) {
      return '<a class="lm-card" href="' + esc(p.href) + '"><img src="/lab/thumbs/' + esc(p.thumb) + '.webp" alt="" width="960" height="600" loading="lazy">' +
        '<b>' + esc(p[l][0]) + '</b><span>' + esc(p[l][1]) + '</span></a>';
    }).join('');
    box.innerHTML = '<div class="lm-head"><h2>' + esc(t.more) + '</h2>' +
      '<span class="lm-nav"><button type="button" data-d="-1" aria-label="' + esc(t.prev) + '">←</button><button type="button" data-d="1" aria-label="' + esc(t.next) + '">→</button></span>' +
      '<a href="/lab/">' + esc(t.all) + '</a>' +
      (withClose ? '<button type="button" class="lm-x" aria-label="' + esc(t.close) + '">✕</button>' : '') + '</div>' +
      '<div class="lm-row">' + cards + '</div>';
    var row = box.querySelector('.lm-row');
    box.querySelectorAll('[data-d]').forEach(function (b) {
      b.onclick = function () { row.scrollBy({ left: +b.dataset.d * row.clientWidth * 0.8 }); };
    });
    box.querySelectorAll('.lm-card').forEach(function (a) {
      a.onclick = function () { track('lab_more_click', { to: a.getAttribute('href') }); };
    });
  }

  function init() {
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    var slot = document.querySelector('[data-lab-more]');
    var redraw;
    if (slot) {
      slot.classList.add('lm');
      redraw = function () { draw(slot, false); };
    } else {
      var pill = document.createElement('button');
      pill.type = 'button'; pill.className = 'lm lm-pill ' + pos;
      var sheet = document.createElement('div');
      sheet.className = 'lm lm-sheet'; sheet.setAttribute('role', 'dialog'); sheet.hidden = true;
      document.body.appendChild(pill); document.body.appendChild(sheet);
      var close = function () {
        sheet.classList.remove('on');
        setTimeout(function () { if (!sheet.classList.contains('on')) sheet.hidden = true; }, 260);
      };
      pill.onclick = function () {
        sheet.hidden = false;
        requestAnimationFrame(function () { sheet.classList.add('on'); });
        track('lab_more_open');
      };
      sheet.addEventListener('click', function (e) { if (e.target.closest('.lm-x')) close(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet.classList.contains('on')) close(); });
      // keep the app's own pointer and wheel handlers (orbit controls, map pan) off the sheet
      ['pointerdown', 'wheel', 'touchstart'].forEach(function (ev) {
        sheet.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
      });
      redraw = function () { pill.textContent = T[lang()].more + ' ↑'; draw(sheet, true); };
    }
    redraw();
    // pages switch language in place: follow <html lang>
    new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
