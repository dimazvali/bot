// Google sign-in button; data attributes come from views/home/_google.pug
(function() {
  var box = document.getElementById('google-button');
  function onCredential(r) {
    fetch('/auth/google', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: r.credential, next: box.dataset.next, link: box.dataset.link }),
    }).then(function(x) { return x.json(); }).then(function(d) { location.href = d.next; })
      .catch(function() { location.href = '?error=google'; });
  }
  window.addEventListener('load', function() {
    if (!window.google) { box.remove(); return; } // blocked or offline: the other ways still work
    google.accounts.id.initialize({ client_id: box.dataset.client, callback: onCredential });
    google.accounts.id.renderButton(box, { type: 'standard', theme: 'outline', size: 'large', width: Math.min(box.clientWidth || 320, 400), locale: document.documentElement.lang });
  });
})();
