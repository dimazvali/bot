'use strict';
// What turns home.dimazvali.com into an installable app: manifest, service worker, offline page.
// Mounted before the session: none of this depends on who is asking.
var express = require('express');
var fs = require('fs');
var path = require('path');

var router = express.Router();
var SW_FILE = path.join(__dirname, '../public/javascripts/home/sw.js');

router.get('/manifest.webmanifest', function(req, res) {
  var v = '?v=' + res.locals.v;
  var tr = res.locals.tr;
  res.set('Cache-Control', 'no-cache').type('application/manifest+json').send(JSON.stringify({
    id: '/', start_url: '/', scope: '/', display: 'standalone', lang: tr.lang,
    name: tr('Домашние дела'), short_name: tr('Дела'),
    description: tr('Общий список домашних дел с напоминаниями: на время отъезда или для тех, кто живёт вместе.'),
    background_color: '#e8f0fd', theme_color: '#e8f0fd',
    icons: [
      { src: '/images/home/icon-192.png' + v, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/images/home/icon-512.png' + v, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/images/home/icon-512.png' + v, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [{ name: tr('Новый календарь'), url: '/new' }],
  }));
});

// Served from the root so that its scope is the whole site; the version makes every deploy a new worker.
router.get('/sw.js', function(req, res, next) {
  fs.readFile(SW_FILE, 'utf8', function(err, text) {
    if (err) return next(err);
    res.set('Cache-Control', 'no-cache').type('application/javascript').send(text.replace('__VERSION__', res.locals.v));
  });
});

router.get('/offline', function(req, res) {
  res.set('Cache-Control', 'no-cache').render('home/offline', { title: res.locals.tr('Нет связи') });
});

module.exports = router;
