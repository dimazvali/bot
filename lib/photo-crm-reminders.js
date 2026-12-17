'use strict';
// Morning Telegram message: whom to write today, and on Mondays what appeared on the map during the week.
var crm = require('./photo-crm');
var finder = require('./photo-crm-finder');
var esc = require('./photo-leads-digest').esc;

var ADMIN_URL = 'https://photo.dimazvali.com/admin/crm';
var LIMIT = 15;
var MAP_CITIES = ['tbilisi', 'batumi'];

function list(items, line, moreUrl) {
  var rows = items.slice(0, LIMIT).map(line);
  if (items.length > LIMIT) rows.push('<a href="' + moreUrl + '">и ещё ' + (items.length - LIMIT) + '</a>');
  return rows.join('\n');
}

// r: { due: ranked venues, fresh: [{ city, venues }], errors: [string], today } → text, or '' when there is nothing to say
function format(r) {
  var blocks = [];
  if (r.due.length) {
    blocks.push('📞 <b>Пора связаться: ' + r.due.length + '</b>\n' + list(r.due, function(v) {
      return '<b>' + v.score.total + '</b> · <a href="' + ADMIN_URL + '/' + encodeURIComponent(v.id) + '">' + esc(v.name) + '</a>'
        + (v.instagram ? ' · <a href="https://www.instagram.com/' + esc(v.instagram) + '/">@' + esc(v.instagram) + '</a>' : '')
        + (v.nextContact < r.today ? ' · ждёт с ' + v.nextContact.split('-').reverse().slice(0, 2).join('.') : '');
    }, ADMIN_URL + '?due=1'));
  }
  r.fresh.forEach(function(f) {
    if (!f.venues.length) return;
    var url = ADMIN_URL + '/find?only=new&amp;city=' + f.city;
    blocks.push('🆕 <b>Появились на карте за неделю, ' + esc(finder.CITIES[f.city].label) + ': ' + f.venues.length + '</b>\n'
      + list(f.venues, function(v) { return esc([v.name, v.type, v.district].filter(Boolean).join(' · ')); }, url)
      + '\n<a href="' + url + '">Добавить в CRM →</a>');
  });
  if (r.errors.length) blocks.push('⚠️ ' + r.errors.map(esc).join('\n'));
  return blocks.length ? ['🍽 <b>Рестораны</b>'].concat(blocks).join('\n\n') : '';
}

// deps: { send(text), now, loadCity }
async function run(deps) {
  var today = crm.todayStr(deps.now);
  var loadCity = deps.loadCity || finder.loadCity;
  var venues = await crm.listVenues();
  var r = { due: crm.rank(venues, { due: true }, today), fresh: [], errors: [], today: today };
  if (new Date(today).getUTCDay() === 1) {
    for (var i = 0; i < MAP_CITIES.length; i++) {
      var city = MAP_CITIES[i];
      try {
        var found = finder.markSaved(await loadCity(city), venues);
        r.fresh.push({ city: city, venues: finder.search(found, { only: 'new', newDays: 7 }, today) });
      } catch (e) {
        r.errors.push(finder.CITIES[city].label + ': ' + e.message);
      }
    }
  }
  var text = format(r);
  if (!text || !(await crm.claimReminder(today))) return false;
  await deps.send(text);
  return true;
}

module.exports = { run: run, format: format };
