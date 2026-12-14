// Service worker of home.dimazvali.com, served as /sw.js by routes/home-pwa.js.
// Pages: network first, the last saved copy without a connection. Assets: cache first, they are versioned.
var VERSION = '__VERSION__';
var STATIC = 'home-static-' + VERSION;
var PAGES = 'home-pages'; // personal: emptied on sign-out; calendar.js also keeps the fresh state here
var V = '?v=' + VERSION;
var SHELL = ['/offline', '/stylesheets/home/style.css' + V, '/javascripts/home/i18n.js' + V, '/javascripts/home/calendar.js' + V, '/javascripts/home/pwa.js' + V, '/javascripts/home/push.js' + V, '/javascripts/home/tz.js' + V];

self.addEventListener('install', function(e) {
  e.waitUntil(caches.open(STATIC).then(function(c) { return c.addAll(SHELL); }).then(function() { return self.skipWaiting(); }));
});

self.addEventListener('activate', function(e) {
  e.waitUntil(caches.keys().then(function(keys) {
    return Promise.all(keys.filter(function(k) { return k.indexOf('home-static-') === 0 && k !== STATIC; }).map(function(k) { return caches.delete(k); }));
  }).then(function() { return self.clients.claim(); }));
});

function asset(req) {
  return caches.match(req).then(function(hit) {
    return hit || fetch(req).then(function(res) {
      if (res.ok) { var copy = res.clone(); caches.open(STATIC).then(function(c) { return c.put(req, copy); }); }
      return res;
    }).catch(function(err) {
      // a saved page may ask for the assets of an older deploy
      return caches.match(req, { ignoreSearch: true }).then(function(old) { if (old) return old; throw err; });
    });
  });
}

// Only the list of calendars and the calendars themselves are worth reading offline.
// A chore's own address shows the same calendar, so it is saved and looked up as that calendar.
function pageKey(url) {
  var m = /^\/c\/[A-Za-z0-9_-]+/.exec(url.pathname);
  return m ? m[0] : url.pathname === '/' ? '/' : null;
}

function page(e, url) {
  var key = pageKey(url);
  return fetch(e.request).then(function(res) {
    // the landing page or the sign-in page instead of a calendar means the session is over
    if (url.pathname === '/login' || res.headers.get('X-Home-Guest')) e.waitUntil(caches.delete(PAGES));
    else if (key && res.ok) { var copy = res.clone(); e.waitUntil(caches.open(PAGES).then(function(c) { return c.put(key, copy); })); }
    else if (key && res.status === 404) e.waitUntil(caches.open(PAGES).then(function(c) { return Promise.all([c.delete(key), c.delete(key + '/state')]); }));
    // another language was chosen: the page for "no connection" was saved in the old one
    if (res.ok && url.searchParams.has('lang')) e.waitUntil(caches.open(STATIC).then(function(c) { return c.add(new Request('/offline', { cache: 'reload' })); }).catch(function() {}));
    return res;
  }, function() {
    return (key ? caches.match(key) : Promise.resolve()).then(function(hit) { return hit || caches.match('/offline'); });
  });
}

self.addEventListener('fetch', function(e) {
  var req = e.request;
  var url = new URL(req.url);
  var own = url.origin === location.origin;
  if (own && req.method === 'POST' && url.pathname === '/auth/logout') e.waitUntil(caches.delete(PAGES));
  if (req.method !== 'GET') return;
  if (req.mode === 'navigate' && own) e.respondWith(page(e, url));
  else if (own ? /^\/(stylesheets|javascripts|images)\/home\//.test(url.pathname) : /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) e.respondWith(asset(req));
});

// ---------------- notifications ----------------
// The server sends { title, body, path, lang, tag, occId, done }, see lib/home-push.js.
self.addEventListener('push', function(e) {
  var m = {};
  try { m = e.data.json(); } catch (err) { /* shown without details: a push without a notification costs the permission */ }
  e.waitUntil(self.registration.showNotification(m.title || 'Home Chores', {
    body: m.body || '', lang: m.lang, tag: m.tag || 'home', renotify: true,
    icon: '/images/home/icon-192.png' + V, badge: '/images/home/badge.png' + V,
    data: { path: m.path || '/', occId: m.occId },
    actions: m.occId ? [{ action: 'done', title: m.done }] : [],
  }));
});

function openPage(path) {
  return self.clients.matchAll({ type: 'window' }).then(function(all) {
    if (!all.length) return self.clients.openWindow(path);
    return all[0].navigate(path).then(function(c) { return (c || all[0]).focus(); }).catch(function() { return self.clients.openWindow(path); });
  });
}

// "Done" right in the notification; when the server refuses, the chore opens and explains itself.
function markDone(data) {
  return fetch('/api' + data.path + '/done', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ done: true }),
  }).then(function(r) { if (!r.ok) throw new Error(); }).catch(function() { return openPage(data.path); });
}

self.addEventListener('notificationclick', function(e) {
  var data = e.notification.data || { path: '/' };
  e.notification.close();
  e.waitUntil(e.action === 'done' && data.occId ? markDone(data) : openPage(data.path));
});
