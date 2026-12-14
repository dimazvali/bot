// Loaded on every page. Registers the service worker, shows that the next page is on its way (an
// installed app has no browser bar to tell), and offers to put the site on the home screen.
(function() {
  var tr = window.homeI18n;
  // ---------------- waiting for the next page ----------------
  var SLOW = 120; // ms; a page that comes faster needs no placeholder
  var timer = null;

  // A form that loads a page: a spinner in its button and no second submit. Forms handled by
  // scripts have already been prevented when the event gets here.
  document.addEventListener('submit', function(e) {
    if (e.defaultPrevented) return;
    if (e.target.dataset.sent) return e.preventDefault();
    e.target.dataset.sent = '1';
    var button = e.submitter || e.target.querySelector('[type=submit]');
    if (button) button.setAttribute('aria-busy', 'true');
  });

  // The list and a calendar wait for the database, so their outline is drawn right away.
  document.addEventListener('click', function(e) {
    var a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.origin !== location.origin) return;
    var calendar = /^\/c\//.test(a.pathname);
    if (!calendar && !(a.pathname === '/' && document.getElementById('app'))) return;
    var name = calendar && a.querySelector('strong');
    clearTimeout(timer);
    timer = setTimeout(function() { placeholder(calendar, name ? name.textContent : tr('Мои календари')); }, SLOW);
  });

  function ghosts(cls, count) {
    var box = document.createElement('div');
    box.className = cls;
    for (var i = 0; i < count; i++) box.appendChild(document.createElement('i'));
    return box;
  }
  function placeholder(calendar, name) {
    var main = document.createElement('main');
    main.className = 'sheet skeleton';
    main.setAttribute('aria-busy', 'true');
    var h1 = document.createElement('h1');
    h1.textContent = name;
    main.append(ghosts('g-bar', 2), h1);
    if (calendar) main.append(ghosts('g-line', 1), ghosts('g-strip', 14), ghosts('g-title', 1), ghosts('g-wall', 4), ghosts('g-rows', 2));
    else main.append(ghosts('g-rows', 3));
    document.body.classList.add('leaving');
    document.body.append(main);
    scrollTo(0, 0);
  }

  // back to a page kept in memory: it must not be stuck waiting
  addEventListener('pageshow', function(e) {
    if (!e.persisted) return;
    clearTimeout(timer);
    document.body.classList.remove('leaving');
    document.querySelectorAll('.skeleton').forEach(function(x) { x.remove(); });
    document.querySelectorAll('form[data-sent]').forEach(function(f) {
      delete f.dataset.sent;
      f.querySelectorAll('[aria-busy]').forEach(function(b) { b.removeAttribute('aria-busy'); });
    });
  });
  addEventListener('pagehide', function() { clearTimeout(timer); });

  // ---------------- app ----------------
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function() {});

  var box = document.getElementById('install');
  if (!box) return;
  var KEY = 'home-install-hidden';
  function hidden() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  var installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (installed || hidden()) return;

  var button = box.querySelector('.btn');
  box.querySelector('[data-hide]').addEventListener('click', function() {
    box.hidden = true;
    try { localStorage.setItem(KEY, '1'); } catch (e) { /* asks again next time */ }
  });
  // iOS has no install prompt, only the Share menu
  if (/iP(hone|ad|od)/.test(navigator.userAgent)) {
    box.querySelector('p').textContent = tr('Чтобы открывать как приложение, нажмите «Поделиться», затем «На экран „Домой“».');
    button.hidden = true;
    box.hidden = false;
  }
  var prompt = null;
  addEventListener('beforeinstallprompt', function(e) {
    e.preventDefault();
    prompt = e;
    box.hidden = false;
  });
  button.addEventListener('click', function() { if (prompt) prompt.prompt(); box.hidden = true; });
  addEventListener('appinstalled', function() { box.hidden = true; });
})();

// A light tap in the hand for every pressed button. Safari has no vibration API, so iPhones stay silent.
// Listens before the button's own handler: that one may replace the tap with a stronger one.
if (navigator.vibrate) {
  document.addEventListener('click', function(e) {
    if (e.isTrusted && e.target.closest('button, .btn, summary, input[type=checkbox]')) navigator.vibrate(12);
  }, true);
}
