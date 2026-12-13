// Time zone inputs: the device zone by default, a searchable list, and the current time there.
(function() {
  var tr = window.homeI18n;
  var list = document.getElementById('tz-list');
  function offset(tz) {
    return new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date())
      .find(function(p) { return p.type === 'timeZoneName'; }).value;
  }
  var device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  var zones = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [];
  if (zones.indexOf(device) === -1) zones.unshift(device);
  zones.forEach(function(z) {
    var o = document.createElement('option');
    o.value = z;
    o.label = offset(z);
    list.appendChild(o);
  });
  document.querySelectorAll('input.tz').forEach(function(input) {
    var hint = document.querySelector('.tz-hint[data-for="' + input.id + '"]');
    var base = hint.textContent;
    function show() {
      var now = null;
      try { now = new Intl.DateTimeFormat(tr.locale, { timeZone: input.value, hour: '2-digit', minute: '2-digit' }).format(new Date()) + ', ' + offset(input.value); } catch (e) { /* still typing */ }
      hint.textContent = now ? tr('Сейчас там {now}.', { now: now }) + ' ' + base : tr('Начните вводить город латиницей, например Tbilisi.');
    }
    if (!input.value) input.value = device;
    input.addEventListener('input', show);
    // an open list shows only matches of the current text: clear it on focus, restore if nothing is picked
    input.addEventListener('focus', function() { input.dataset.was = input.value; input.value = ''; });
    input.addEventListener('blur', function() { if (!input.value) input.value = input.dataset.was || device; show(); });
    input.addEventListener('refresh', show);
    show();
  });
})();
