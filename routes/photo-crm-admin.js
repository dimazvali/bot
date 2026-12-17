'use strict';
var express = require('express');
var cron = require('node-cron');
var crm = require('../lib/photo-crm');
var finder = require('../lib/photo-crm-finder');
var site = require('../lib/photo-crm-site');
var reminders = require('../lib/photo-crm-reminders');
var leads = require('../lib/photo-leads-data');
var digest = require('../lib/photo-leads-digest');

var BASE = '/admin/crm';
var FIND_LIMIT = 100;

// Mounted by routes/photo-admin.js at /admin/crm behind its requireAuth (after /admin/leads, which inits leads data).
module.exports = function createCrmAdmin(fb) {
  var router = express.Router();
  crm.init(fb);

  function send(text) { return digest.sendToOwner(process.env.dimazvaliToken, text); }

  cron.schedule('0 10 * * *', function() {
    reminders.run({ send: send }).catch(function(e) { console.error('[photo-crm] reminders', e); });
  }, { timezone: 'Asia/Tbilisi' });

  function wrap(fn) { return function(req, res, next) { Promise.resolve(fn(req, res, next)).catch(next); }; }
  function str(v) { return typeof v === 'string' ? v : ''; }
  function back(path, key, message) { return BASE + path + '?' + key + '=' + encodeURIComponent(message); }

  function renderVenue(res, venue, opts) {
    res.render('photo/admin/crm-venue', Object.assign({
      title: (venue.name || 'Новое заведение') + ' — CRM — photo.dimazvali.com Admin',
      venue: venue, score: crm.score(venue), crm: crm, flash: '', error: '',
    }, opts));
  }

  router.get('/', wrap(async function(req, res) {
    var filters = { status: str(req.query.status), q: str(req.query.q), due: req.query.due === '1' };
    var all = await crm.listVenues();
    res.render('photo/admin/crm', {
      title: 'Рестораны — photo.dimazvali.com Admin', venues: crm.rank(all, filters), total: all.length,
      dueCount: crm.rank(all, { due: true }).length, filters: filters, crm: crm, flash: str(req.query.flash),
    });
  }));

  router.get('/find', wrap(async function(req, res) {
    var city = Object.prototype.hasOwnProperty.call(finder.CITIES, str(req.query.city)) ? req.query.city : 'tbilisi';
    var filters = { city: city, q: str(req.query.q), district: str(req.query.district), only: req.query.only == null ? 'new' : str(req.query.only) };
    var found = [];
    var error = '';
    var map = { venues: null, at: null };
    try {
      map = await finder.peekCity(city, 20000);
      found = finder.markSaved(map.venues || [], await crm.listVenues());
    } catch (e) {
      console.error('[photo-crm] find', e.message);
      error = e.message;
    }
    var result = finder.search(found, filters);
    var districts = Array.from(new Set(found.map(function(v) { return v.district; }).filter(Boolean)))
      .sort(function(a, b) { return a.localeCompare(b, 'ru'); });
    res.render('photo/admin/crm-find', {
      title: 'Поиск ресторанов — photo.dimazvali.com Admin', cities: finder.CITIES, filters: filters, districts: districts,
      total: result.length, venues: result.slice(0, FIND_LIMIT), error: error, loading: !map.venues && !error, mapAt: map.at,
    });
  }));

  router.post('/find', wrap(async function(req, res) {
    var ids = [].concat(req.body.ids || []);
    var map = await finder.peekCity(str(req.body.city), 20000);
    var found = finder.markSaved(map.venues || [], await crm.listVenues())
      .filter(function(v) { return !v.crmId && ids.indexOf(v.osmId) !== -1; });
    for (var i = 0; i < found.length; i++) await crm.createVenue(finder.toCrmInput(found[i]));
    res.redirect(back('', 'flash', 'Добавлено: ' + found.length));
  }));

  // ?lead=<id> — start from a lead of /admin/leads
  router.get('/new', wrap(async function(req, res) {
    var venue = { status: 'new', branches: 1, city: 'Тбилиси' };
    var lead = str(req.query.lead) && await leads.getLead(str(req.query.lead));
    if (lead) {
      var c = lead.classification || {};
      venue.name = lead.source === 'jobsge' || lead.source === 'hrge' ? lead.author || '' : '';
      venue.city = { Tbilisi: 'Тбилиси', Batumi: 'Батуми', Kutaisi: 'Кутаиси' }[c.city] || '';
      venue.notes = [c.summaryRu, lead.url].filter(Boolean).join('\n');
    }
    renderVenue(res, venue);
  }));

  router.post('/new', wrap(async function(req, res) {
    try { crm.clean(req.body); } catch (e) {
      res.status(400);
      return renderVenue(res, Object.assign({}, req.body, { id: undefined }), { error: e.message });
    }
    var id = await crm.createVenue(Object.assign({}, req.body, { osmIds: [] }));
    res.redirect(back('/' + id, 'flash', 'Сохранено'));
  }));

  router.param('id', function(req, res, next, id) {
    crm.getVenue(id).then(function(v) {
      if (!v) return res.redirect(back('', 'flash', 'Такого заведения нет'));
      req.venue = v;
      next();
    }).catch(next);
  });

  router.get('/:id', function(req, res) {
    renderVenue(res, req.venue, { flash: str(req.query.flash), error: str(req.query.error) });
  });

  router.post('/:id', wrap(async function(req, res) {
    try { crm.clean(req.body); } catch (e) {
      res.status(400);
      return renderVenue(res, Object.assign({}, req.body, { id: req.venue.id }), { error: e.message });
    }
    await crm.updateVenue(req.venue.id, req.body);
    res.redirect(back('/' + req.venue.id, 'flash', 'Сохранено'));
  }));

  router.post('/:id/contact', wrap(async function(req, res) {
    await crm.logContact(req.venue.id, { note: req.body.note, nextDays: req.body.nextDays });
    res.redirect(back('/' + req.venue.id, 'flash', 'Контакт записан'));
  }));

  // fills only the empty fields
  router.post('/:id/collect', wrap(async function(req, res) {
    var v = req.venue;
    var path = '/' + v.id;
    var got;
    try {
      if (!v.website) throw new Error('сайт не указан');
      got = await site.collect(v.website);
    } catch (e) {
      return res.redirect(back(path, 'error', 'Сайт не прочитан: ' + e.message));
    }
    var filled = ['instagram', 'contact'].filter(function(k) { return got[k] && !v[k]; });
    if (filled.length) {
      var patch = {};
      filled.forEach(function(k) { patch[k] = got[k]; });
      await crm.updateVenue(v.id, Object.assign({}, v, patch));
    }
    res.redirect(back(path, 'flash', filled.length ? 'С сайта добавлено: ' + filled.map(function(k) { return got[k]; }).join(', ') : 'Нового на сайте не нашлось'));
  }));

  router.post('/:id/delete', wrap(async function(req, res) {
    await crm.deleteVenue(req.venue.id);
    res.redirect(back('', 'flash', 'Удалено: ' + req.venue.name));
  }));

  return router;
};
