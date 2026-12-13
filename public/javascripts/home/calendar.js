// The calendar screen of home.dimazvali.com. Draws everything from one state object; every change goes
// to the API, which answers with the new state. User text is only ever inserted as text nodes.
(function() {
  var state = JSON.parse(document.getElementById('state').textContent);
  var root = '/c/' + state.cal.id;
  var owner = state.role === 'owner';
  var $ = function(id) { return document.getElementById(id); };
  var view = store('home-view') === 'calendar' ? 'calendar' : 'list';
  var onlyMine = !owner && store('home-mine') === '1';
  var daysShown = 14;
  var selected = null;
  // Same width as the phone part of style.css. There today is a wall of big tiles that stay when done.
  var phone = matchMedia('(max-width: 640px)');
  var justDone = null; // the chore whose tile gets glazed on the next redraw

  function store(key, value) {
    try { if (value === undefined) return localStorage.getItem(key); localStorage.setItem(key, value); } catch (e) { return null; }
  }

  // h('button.btn', { onclick: f }, 'text', node…)
  function h(tag, props) {
    var parts = tag.split('.');
    var el = document.createElement(parts[0]);
    if (parts.length > 1) el.className = parts.slice(1).join(' ');
    Object.keys(props || {}).forEach(function(k) {
      var v = props[k];
      if (v === null || v === undefined || v === false) return;
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) [].concat(arguments[i]).forEach(function(c) { if (c) el.append(c); });
    return el;
  }

  // ---------------- dates ----------------
  var DAY = 86400000;
  function utc(date) { return new Date(date + 'T00:00:00Z'); }
  function addDays(date, n) { return new Date(utc(date).getTime() + n * DAY).toISOString().slice(0, 10); }
  function fmt(date, opts) { return new Intl.DateTimeFormat('ru', Object.assign({ timeZone: 'UTC' }, opts)).format(utc(date)); }
  function today() {
    var p = {};
    new Intl.DateTimeFormat('en-US', { timeZone: state.cal.tz, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date()).forEach(function(x) { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day;
  }
  function dayName(date) {
    var t = today();
    var s = fmt(date, { weekday: 'long', day: 'numeric', month: 'long' });
    if (date === t) return 'Сегодня, ' + s;
    if (date === addDays(t, 1)) return 'Завтра, ' + s;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function timeIn(ms) { return new Intl.DateTimeFormat('ru', { timeZone: state.cal.tz, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(ms)); }
  function offset(tz) {
    return new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date())
      .find(function(p) { return p.type === 'timeZoneName'; }).value;
  }

  // ---------------- state ----------------
  function ahead(o) { return o.date > today(); } // cannot be done yet; the server checks it too
  function overdue(o) { return !o.done && o.dueAt <= Date.now(); }
  function visible() { return state.occs.filter(function(o) { return !onlyMine || o.assigneeId === state.me; }); }
  function byId(id) { return state.occs.find(function(o) { return o.id === id; }); }
  function person(id) {
    if (!id) return 'Не назначено';
    if (id === state.me) return 'Вы';
    if (id === state.owner.id) return state.owner.name;
    var g = state.guests.find(function(x) { return x.id === id; });
    return g ? g.name : 'Бывший участник';
  }

  function api(path, body) {
    return fetch('/api' + root + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).then(function(r) {
      return r.json().catch(function() { return {}; }).then(function(d) {
        if (!r.ok) throw new Error(d.error || 'Не получилось. Попробуйте ещё раз.');
        return d;
      });
    }, function() { throw new Error('Нет связи. Проверьте интернет и попробуйте ещё раз.'); });
  }
  // Every answer carries the whole state, so with several requests at once an older answer must not
  // overwrite a newer one, and the newer one may still miss the older change: hence the last refresh.
  var sent = 0;
  var applied = 0;
  var running = 0;
  var overlapped = false;
  var waiting = {}; // ids of chores being marked right now
  function change(path, body, occId) {
    var n = ++sent;
    if (running++) overlapped = true;
    function settle() {
      running--;
      if (occId) delete waiting[occId];
    }
    if (occId) { waiting[occId] = true; render(); }
    return api(path, body).then(function(next) {
      settle();
      if (n > applied) { applied = n; state = next; }
      render();
      keep();
    }, function(e) {
      settle();
      if (occId) render();
      throw e;
    }).finally(function() {
      if (!running && overlapped) { overlapped = false; refresh(); }
    });
  }
  // A spinner in the pressed button until the request is over.
  function busy(button, promise) {
    button.setAttribute('aria-busy', 'true');
    button.disabled = true;
    function free() { button.removeAttribute('aria-busy'); button.disabled = false; }
    promise.then(free, free);
    return promise;
  }
  // The saved page holds the state it was opened with, so the latest one is put next to it for offline.
  function keep() {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) caches.open('home-pages').then(function(c) { return c.put(root + '/state', new Response(JSON.stringify(state))); }).catch(function() {});
  }

  var toastTimer;
  function toast(text, action, fn) {
    var t = $('toast');
    t.replaceChildren(h('span', {}, text), action ? h('button.text', { type: 'button', onclick: function() { t.className = ''; fn(); } }, action) : '');
    t.className = 'on';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function() { t.className = ''; }, 6000);
  }
  function fail(e) { toast(e.message); }

  function mark(o, done) {
    justDone = done ? o.id : null;
    return change('/o/' + o.id + '/done', { done: done }, o.id).then(function() {
      if (done) toast('Сделано: ' + o.title, 'Отменить', function() { mark(o, false); });
      else toast('Дело снова в списке: ' + o.title);
    }).catch(fail);
  }

  // ---------------- drawing ----------------
  function row(o, withDate) {
    var late = overdue(o);
    var when = (withDate ? fmt(o.date, { day: 'numeric', month: 'long' }) + ', ' : '') + 'до ' + o.time;
    return h('li.chore' + (o.done ? '.done' : '') + (late ? '.late' : '') + (o.done && o.id === justDone ? '.just' : ''), {},
      !o.done && ahead(o) ? h('span.tick.ahead', { 'aria-hidden': 'true', onclick: function() { openCard(o.id); } })
      : h('button.tick', { type: 'button', disabled: waiting[o.id], 'aria-busy': waiting[o.id] && 'true', 'aria-pressed': String(o.done), 'aria-label': (o.done ? 'Вернуть в список: ' : 'Выполнено: ') + o.title, onclick: function() { mark(o, !o.done); } }),
      h('button.open', { type: 'button', onclick: function() { openCard(o.id); } },
        h('strong', {}, o.title),
        h('span', {}, o.done ? 'Сделано: ' + (o.doneByName || '') : when),
        h('em' + (o.assigneeId ? '' : '.nobody'), {}, person(o.assigneeId))));
  }
  function group(title, items, withDate, cls) {
    return h('section.group' + (cls || ''), {}, h('h2', {}, title), h('ul.chores', {}, items.map(function(o) { return row(o, withDate); })));
  }

  function listView() {
    var all = visible();
    var t = today();
    var out = [];
    var hero = phone.matches ? all.filter(function(o) { return o.date === t; }) : [];
    var rest = all.filter(function(o) { return hero.indexOf(o) === -1; });
    var late = rest.filter(overdue);
    if (late.length) out.push(group('Просрочено', late, true, '.late'));
    if (hero.length) out.push(todayWall(hero, t));
    var open = rest.filter(function(o) { return !o.done && !overdue(o); });
    var dates = open.map(function(o) { return o.date; }).filter(function(d, i, a) { return a.indexOf(d) === i; });
    if (t >= state.cal.startDate && t <= state.cal.endDate && dates.indexOf(t) === -1 && !late.length && all.length && !hero.length) {
      out.push(h('p.clear', {}, 'На сегодня всё.'));
    }
    dates.slice(0, daysShown).forEach(function(d) { out.push(group(dayName(d), open.filter(function(o) { return o.date === d; }))); });
    if (dates.length > daysShown) {
      out.push(h('button.btn.quiet', { type: 'button', onclick: function() { daysShown += 30; render(); } }, 'Показать следующие дни'));
    }
    var done = rest.filter(function(o) { return o.done; }).sort(function(a, b) { return b.doneAt - a.doneAt; });
    if (done.length) {
      out.push(h('details.group', { open: doneOpen, ontoggle: function() { doneOpen = this.open; } },
        h('summary', {}, 'Выполнено: ' + done.length), h('ul.chores', {}, done.map(function(o) { return row(o, true); }))));
    }
    if (!all.length) out.push(empty());
    return out;
  }
  var doneOpen = false;

  function todayWall(items, t) {
    var left = items.filter(function(o) { return !o.done; }).length;
    var date = fmt(t, { weekday: 'long', day: 'numeric', month: 'long' });
    return h('section.group.today-wall', {}, h('h2', {}, 'Сегодня'),
      h('p', {}, date.charAt(0).toUpperCase() + date.slice(1) + '. ' + (left ? 'Осталось ' + left + ' из ' + items.length : 'Всё сделано') + '.'),
      h('ul.chores', {}, items.map(function(o) { return row(o); })));
  }

  function empty() {
    if (onlyMine && state.occs.length) return h('p.panel', {}, 'Вам пока ничего не назначили. Снимите «Только мои», чтобы увидеть все дела.');
    if (!owner) return h('p.panel', {}, 'Дел пока нет. Они появятся здесь, когда автор календаря их добавит.');
    return h('p.panel', {}, 'Дел пока нет. Добавьте первое: покормить кота, полить цветы, вынести мусор.');
  }

  // Whole weeks from the first day of the period to the last one, as a wall of tiles.
  function calendarView() {
    var cal = state.cal;
    var t = today();
    var first = addDays(cal.startDate, -((utc(cal.startDate).getUTCDay() + 6) % 7));
    var last = addDays(cal.endDate, (7 - utc(cal.endDate).getUTCDay()) % 7);
    if (!selected || selected < cal.startDate || selected > cal.endDate) selected = t >= cal.startDate && t <= cal.endDate ? t : cal.startDate;
    var occs = visible();
    var grid = h('div.wall', {}, ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(function(d) { return h('span.weekday', {}, d); }));
    for (var d = first; d <= last; d = addDays(d, 1)) grid.append(tile(d, occs.filter(function(o) { return o.date === d; }), t));
    var items = occs.filter(function(o) { return o.date === selected; });
    var day = items.length ? group(dayName(selected), items)
      : h('section.group', {}, h('h2', {}, dayName(selected)), h('p.hint', {}, 'На этот день дел нет.'));
    if (owner) {
      var date = selected;
      day.append(h('button.text', { type: 'button', onclick: function() { openTask(null, date); } }, 'Добавить дело на этот день'));
    }
    return [grid, day];
  }

  function tile(date, items, t) {
    var out = date < state.cal.startDate || date > state.cal.endDate;
    if (out) return h('div.tile.out', { 'aria-hidden': 'true' });
    function pick() { selected = date; render(); }
    var num = fmt(date, { day: 'numeric' });
    var label = date === state.cal.startDate || num === '1' ? fmt(date, { day: 'numeric', month: 'short' }).replace('.', '') : num;
    var cls = '.tile' + dayClass(items) + (date === t ? '.today' : '') + (date === selected ? '.selected' : '');
    return h('div' + cls, { onclick: pick },
      h('button.num', { type: 'button', 'aria-pressed': String(date === selected), 'aria-label': dayName(date) + '. Дел: ' + items.length, onclick: function(e) { e.stopPropagation(); pick(); } }, label),
      owner ? h('button.plus', { type: 'button', title: 'Добавить дело', 'aria-label': 'Добавить дело: ' + dayName(date), onclick: function(e) { e.stopPropagation(); openTask(null, date); } }, '+') : '',
      items.slice(0, 3).map(function(o) {
        return h('button.chip' + (o.done ? '.done' : '') + (overdue(o) ? '.late' : ''), {
          type: 'button', title: o.time + ' ' + o.title, onclick: function(e) { e.stopPropagation(); openCard(o.id); },
        }, o.title);
      }),
      items.length > 3 ? h('span.more', {}, 'ещё ' + (items.length - 3)) : '');
  }

  function dayClass(items) {
    if (!items.length) return '';
    if (items.some(overdue)) return '.late';
    return items.every(function(o) { return o.done; }) ? '.full' : '.some';
  }

  // One tile per day of the absence; a day is filled in when all its chores are done.
  function strip() {
    var box = $('strip');
    var left = box.scrollLeft;
    var t = today();
    box.replaceChildren();
    for (var d = state.cal.startDate; d <= state.cal.endDate; d = addDays(d, 1)) {
      var items = state.occs.filter(function(o) { return o.date === d; });
      var done = items.filter(function(o) { return o.done; }).length;
      box.append(h('button.day' + dayClass(items) + (d === t ? '.today' : ''), {
        type: 'button', 'aria-label': dayName(d) + '. ' + (items.length ? 'Сделано ' + done + ' из ' + items.length : 'Дел нет'),
        onclick: (function(date) { return function() { selected = date; setView('calendar'); }; })(d),
      }, h('small', {}, fmt(d, { weekday: 'short' })), fmt(d, { day: 'numeric' })));
    }
    if (strip.ready) box.scrollLeft = left;
    else {
      strip.ready = true;
      var now = box.querySelector('.today');
      if (now) box.scrollLeft = now.offsetLeft - box.offsetLeft - box.clientWidth / 2 + now.offsetWidth / 2;
    }
  }

  function setView(v) { var moved = view !== v; view = v; store('home-view', v); render(); if (moved && phone.matches) scrollTo(0, 0); }

  function render() {
    $('app').dataset.view = view;
    $('cal-name').textContent = document.title = state.cal.name;
    $('cal-period').textContent = state.cal.period;
    var device = Intl.DateTimeFormat().resolvedOptions().timeZone;
    $('cal-tz').hidden = offset(device) === offset(state.cal.tz);
    $('cal-tz').textContent = 'Время дел: ' + state.cal.tz.split('/').pop().replace(/_/g, ' ') + ', ' + offset(state.cal.tz);
    document.querySelectorAll('[data-view]').forEach(function(b) { b.setAttribute('aria-pressed', String(b.dataset.view === view)); });
    strip();
    $('view').replaceChildren.apply($('view'), view === 'calendar' ? calendarView() : listView());
    if (owner) drawGuests();
    if (!running) justDone = null;
  }

  // ---------------- dialogs ----------------
  function showError(dialog, text) {
    var p = dialog.querySelector('.error');
    p.hidden = !text;
    p.textContent = text || '';
  }
  document.querySelectorAll('dialog').forEach(function(d) {
    d.addEventListener('click', function(e) { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
    if (phone.matches) pullToClose(d);
  });

  // On phones dialogs are bottom sheets: pulling one down by its top, or from a scrolled-up body, closes it.
  function pullToClose(d) {
    var from = null;
    var by = 0;
    d.addEventListener('touchstart', function(e) {
      from = e.touches.length === 1 && d.scrollTop <= 0 && !e.target.closest('input, select, textarea') ? e.touches[0].clientY : null;
      by = 0;
    }, { passive: true });
    d.addEventListener('touchmove', function(e) {
      if (from === null) return;
      by = e.touches[0].clientY - from;
      if (by < 0 && !d.classList.contains('pulled')) { from = null; return; } // an ordinary scroll up
      e.preventDefault();
      d.classList.add('pulled');
      d.style.translate = '0 ' + Math.max(0, by) + 'px';
    }, { passive: false });
    function drop() {
      if (from === null) return;
      from = null;
      d.classList.remove('pulled');
      d.style.translate = '';
      if (by > 90) d.close();
    }
    d.addEventListener('touchend', drop);
    d.addEventListener('touchcancel', function() { by = 0; drop(); });
  }

  var card = $('card');
  card.addEventListener('close', function() { history.replaceState(null, '', root); });

  // question: null | 'assign' | 'delete', asked inside the card itself
  function openCard(id, question, uid) {
    var o = byId(id);
    if (!o) { toast('Этого дела больше нет.'); history.replaceState(null, '', root); return; }
    var later = state.occs.filter(function(x) { return x.taskId === o.taskId && !x.done && x.date > o.date; });
    var day = fmt(o.date, { day: 'numeric', month: 'long' });
    function act(button, path, body, text) {
      busy(button, change('/o/' + o.id + path, body)).then(function() {
        toast(text);
        if (byId(id)) openCard(id); else card.close();
      }).catch(function(e) { showError(card, e.message); });
    }
    var body = [
      h('h2', { id: 'card-title' }, o.title),
      h('p.error', { role: 'alert', hidden: true }),
      h('p.when' + (overdue(o) ? '.late' : ''), {}, dayName(o.date) + ', до ' + o.time + (overdue(o) ? '. Просрочено' : '')),
      o.note ? h('p.note', {}, o.note) : '',
    ];
    if (question === 'assign') {
      var who = uid ? 'Исполнитель: ' + person(uid) + '. Назначить на все оставшиеся даты?' : 'Снять исполнителя на всех оставшихся датах?';
      body.push(h('div.ask', {}, h('p', {}, who), h('div.actions', {},
        h('button.btn', { type: 'button', onclick: function() { act(this, '/assign', { uid: uid, all: true }, 'Изменено на всех датах'); } }, 'На все, их ' + (later.length + 1)),
        h('button.btn.quiet', { type: 'button', onclick: function() { act(this, '/assign', { uid: uid }, 'Изменено на ' + day); } }, 'Только на ' + day))));
    } else if (question === 'delete') {
      body.push(h('div.ask', {}, h('p', {}, later.length ? 'Какие даты удалить?' : 'Удалить это дело?'), h('div.actions', {},
        h('button.btn.alarm', { type: 'button', onclick: function() { act(this, '/delete', { scope: 'one' }, 'Удалено'); } }, later.length ? 'Только ' + day : 'Удалить'),
        later.length ? h('button.btn.alarm', { type: 'button', onclick: function() { act(this, '/delete', { scope: 'following' }, 'Удалено'); } }, 'Эту и все следующие') : '',
        h('button.btn.quiet', { type: 'button', onclick: function() { openCard(id); } }, 'Не удалять'))));
    } else {
      if (owner && !o.done) {
        var select = h('select', { id: 'card-assignee', onchange: function() {
          var value = this.value || null;
          if (later.length) openCard(id, 'assign', value); else act(this, '/assign', { uid: value }, 'Сохранено');
        } });
        fillGuests(select, o.assigneeId);
        body.push(h('label', { for: 'card-assignee' }, 'Кто сделает'), select);
        if (!state.guests.length) body.push(h('p.hint', {}, 'Остальные появятся здесь, когда присоединятся по ссылке.'));
      } else if (!o.done) {
        body.push(h('p', {}, 'Кто сделает: ' + person(o.assigneeId)));
      }
      if (o.done) body.push(h('p', {}, 'Сделано: ' + (o.doneByName || '') + ', ' + timeIn(o.doneAt)));
      var early = !o.done && ahead(o);
      if (early) body.push(h('p.hint', {}, 'Отметить можно будет ' + day + '.'));
      body.push(h('div.actions', {},
        early ? '' : h('button.btn' + (o.done ? '.quiet' : ''), { type: 'button', onclick: function() { busy(this, mark(o, !o.done)).then(function() { card.close(); }); } }, o.done ? 'Вернуть в список' : 'Выполнено'),
        h('button.btn.quiet', { type: 'button', 'data-close': true }, 'Закрыть')));
      if (owner) {
        body.push(h('div.actions.minor', {},
          h('button.text', { type: 'button', onclick: function() { card.close(); openTask(o.taskId); } }, 'Изменить дело'),
          h('button.text.danger', { type: 'button', onclick: function() { openCard(id, 'delete'); } }, 'Удалить')));
      }
    }
    card.replaceChildren.apply(card, body);
    if (!card.open) card.showModal();
    history.replaceState(null, '', root + '/o/' + id);
  }

  function fillGuests(select, value) {
    select.replaceChildren(h('option', { value: '' }, 'Не назначено'));
    select.append(h('option', { value: state.owner.id }, 'Я')); // only the owner assigns
    state.guests.forEach(function(g) { select.append(h('option', { value: g.id }, g.name)); });
    select.value = value || '';
  }

  function drawGuests() {
    $('invite-url').value = state.inviteUrl;
    $('guest-list').replaceChildren.apply($('guest-list'), state.guests.length ? state.guests.map(function(g) {
      return h('li', {}, h('div', {}, h('strong', {}, g.name), g.reachable ? '' : h('span', {}, 'напоминания не подключены')),
        h('button.text', { type: 'button', onclick: function() {
          if (confirm('Удалить участника ' + g.name + '? Его дела станут неназначенными.')) busy(this, change('/guests/' + g.id + '/remove', {})).catch(function(e) { showError($('guests'), e.message); });
        } }, 'Удалить'));
    }) : [h('li', {}, 'Пока никто не присоединился.')]);
  }

  function formData(form) { return Object.fromEntries(new FormData(form)); }
  function submit(dialog, form, path, done) {
    var button = form.querySelector('[type=submit]');
    showError(dialog);
    busy(button, change(path, formData(form))).then(function() { dialog.close(); toast(done); })
      .catch(function(e) { showError(dialog, e.message); });
  }

  var editing = null;
  function openTask(taskId, date) {
    var form = $('task-form');
    var t = taskId && state.tasks[taskId];
    var now = today();
    editing = t ? taskId : null;
    form.reset();
    showError($('task-dialog'));
    $('task-heading').textContent = t ? 'Изменить дело' : 'Новое дело';
    $('task-hint').hidden = !t;
    $('t-assignee-row').hidden = !!t;
    fillGuests($('t-assignee'), '');
    form.title.value = t ? t.title : '';
    form.note.value = t ? t.note : '';
    form.startDate.min = t && t.startDate < state.cal.startDate ? t.startDate : state.cal.startDate;
    form.startDate.max = t && t.startDate > state.cal.endDate ? t.startDate : state.cal.endDate;
    form.startDate.value = t ? t.startDate : date || (now > state.cal.startDate && now <= state.cal.endDate ? now : state.cal.startDate);
    form.time.value = t ? t.time : '19:00';
    form.repeat.value = t ? t.repeat : 'once';
    $('task-dialog').showModal();
  }

  if (owner) {
    $('add-task').addEventListener('click', function() { openTask(null, phone.matches && view === 'calendar' ? selected : null); });
    $('task-form').addEventListener('submit', function(e) {
      e.preventDefault();
      submit($('task-dialog'), this, editing ? '/tasks/' + editing : '/tasks', editing ? 'Дело изменено' : 'Дело добавлено');
    });
    $('open-guests').addEventListener('click', function() { showError($('guests')); $('guests').showModal(); });
    $('share').addEventListener('click', function() {
      var url = state.inviteUrl;
      if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ title: state.cal.name, url: url }).catch(function() {});
      var field = $('invite-url');
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function() {
        $('share').textContent = 'Скопировано';
        setTimeout(function() { $('share').textContent = 'Поделиться'; }, 2000);
      }, function() { field.select(); });
    });
    $('rotate').addEventListener('click', function() {
      busy(this, change('/invite', {})).then(function() { toast('Ссылка заменена'); }).catch(function(e) { showError($('guests'), e.message); });
    });
    $('open-settings').addEventListener('click', function() {
      var f = $('settings-form');
      showError($('settings'));
      f.elements.name.value = state.cal.name;
      f.startDate.value = state.cal.startDate;
      f.endDate.value = state.cal.endDate;
      f.tz.value = state.cal.tz;
      f.tz.dispatchEvent(new Event('refresh'));
      $('settings').showModal();
    });
    $('settings-form').addEventListener('submit', function(e) {
      e.preventDefault();
      submit($('settings'), this, '/settings', 'Настройки сохранены');
    });
    $('delete-calendar').addEventListener('click', function() {
      if (!confirm('Удалить календарь «' + state.cal.name + '» со всеми делами? Вернуть его будет нельзя.')) return;
      busy(this, api('/delete', {}).then(function(r) { location.href = r.next; return new Promise(function() {}); })).catch(function(e) { showError($('settings'), e.message); });
    });
  } else {
    $('only-mine').checked = onlyMine;
    $('only-mine').addEventListener('change', function() { onlyMine = this.checked; store('home-mine', onlyMine ? '1' : '0'); render(); });
  }
  document.querySelectorAll('[data-view]').forEach(function(b) { b.addEventListener('click', function() { setView(b.dataset.view); }); });

  document.querySelectorAll('[data-for]').forEach(function(b) { b.addEventListener('click', function() { $(b.dataset.for).click(); }); });
  phone.addEventListener('change', render);

  // ---------------- start ----------------
  function refresh() {
    if (document.hidden || running || document.querySelector('dialog[open]')) return;
    var n = sent;
    api('/').then(function(next) { if (n === sent && !document.querySelector('dialog[open]')) { state = next; render(); keep(); } }).catch(function() {});
  }
  function online() {
    $('offline').hidden = navigator.onLine;
    if (navigator.onLine) refresh();
  }
  addEventListener('online', online);
  addEventListener('offline', online);
  render();
  if (!navigator.onLine) {
    online();
    if (window.caches) caches.match(root + '/state').then(function(r) { return r && r.json(); }).then(function(s) { if (s) { state = s; render(); } }).catch(function() {});
  }
  var asked = /\/o\/([A-Za-z0-9_-]+)$/.exec(location.pathname);
  if (asked) openCard(asked[1]);
  else if (owner && location.hash === '#guests') { history.replaceState(null, '', root); $('guests').showModal(); }
  setInterval(refresh, 60000);
  document.addEventListener('visibilitychange', refresh);
})();
