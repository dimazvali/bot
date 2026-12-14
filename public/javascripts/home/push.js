// Turning notifications on and off for this browser. #push is on the calendar page (an offer that can be
// hidden) and in the profile (data-full: always tells how things stand).
(function() {
  var tr = window.homeI18n;
  var box = document.getElementById('push');
  if (!box) return;
  var full = 'full' in box.dataset;
  var text = box.querySelector('p');
  var button = box.querySelector('.btn');
  var hide = box.querySelector('[data-hide]');
  var KEY = 'home-push-hidden';
  function hidden() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }

  function post(path, body) {
    return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) })
      .then(function(r) { if (!r.ok) throw new Error(); });
  }
  function show(message, action, fn) {
    text.textContent = message;
    button.hidden = !action;
    button.textContent = action || '';
    button.onclick = fn || null;
    box.hidden = false;
  }
  function busy(promise) {
    button.setAttribute('aria-busy', 'true');
    button.disabled = true;
    return promise.catch(function() {
      text.textContent = tr('Не получилось. Попробуйте ещё раз.');
    }).then(function() { button.removeAttribute('aria-busy'); button.disabled = false; });
  }

  if (hide) hide.addEventListener('click', function() {
    box.hidden = true;
    try { localStorage.setItem(KEY, '1'); } catch (e) { /* asks again next time */ }
  });

  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    if (!full) return;
    // iOS gives notifications only to sites on the home screen
    if (/iP(hone|ad|od)/.test(navigator.userAgent)) show(tr('На айфоне уведомления работают, если сайт добавлен на экран «Домой»: нажмите «Поделиться», затем «На экран „Домой“», и откройте его оттуда.'));
    else show(tr('Этот браузер не умеет показывать уведомления.'));
    return;
  }

  function key() {
    var raw = atob(box.dataset.key.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, function(c) { return c.charCodeAt(0); });
  }
  function current() { return navigator.serviceWorker.ready.then(function(r) { return r.pushManager.getSubscription(); }); }

  function offer() {
    if (Notification.permission === 'denied') {
      if (full) show(tr('Уведомления запрещены в настройках браузера. Разрешите их там и обновите страницу.'));
      else box.hidden = true;
    } else if (full || !hidden()) show(tr('Присылать уведомления на это устройство?'), tr('Включить'), function() { busy(enable()); });
  }
  function ready() {
    if (full) show(tr('Уведомления приходят на это устройство.'), tr('Выключить'), function() { busy(disable().then(offer)); });
    else box.hidden = true;
  }

  async function enable() {
    if (await Notification.requestPermission() !== 'granted') return offer();
    var manager = (await navigator.serviceWorker.ready).pushManager;
    var old = await manager.getSubscription();
    if (old) await old.unsubscribe(); // may have been made with another key
    var sub = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key() });
    try { await post('/me/push', sub.toJSON()); } catch (e) { await sub.unsubscribe(); throw e; }
    ready();
  }
  async function disable() {
    var sub = await current();
    if (!sub) return;
    await post('/me/push/remove', { endpoint: sub.endpoint });
    await sub.unsubscribe();
  }

  current().then(function(sub) {
    if (!sub || Notification.permission !== 'granted') return offer();
    ready();
    // browsers replace the address now and then, and another person may have signed in here
    return post('/me/push', sub.toJSON());
  }).catch(function() {});

  // After signing out the reminders of this person must not appear here any more.
  var logout = document.querySelector('form.logout');
  if (logout) logout.addEventListener('submit', function(e) {
    e.preventDefault();
    var leave = function() { logout.submit(); };
    Promise.race([disable(), new Promise(function(r) { setTimeout(r, 3000); })]).then(leave, leave);
  });
})();
