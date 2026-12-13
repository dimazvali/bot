// Waits until the bot confirms the sign-in. Phones freeze timers while Telegram is in front,
// so the check also runs the moment the page is visible again.
(function() {
  var busy = false;
  function check() {
    if (busy || document.hidden) return;
    busy = true;
    fetch('/auth/telegram/check', { method: 'POST', headers: { Accept: 'application/json' } })
      .then(function(r) { return r.json(); })
      .then(function(d) { if (d.next) location.href = d.next; })
      .catch(function() {})
      .then(function() { busy = false; });
  }
  setInterval(check, 2000);
  document.addEventListener('visibilitychange', check);
})();
