'use strict';
// home.dimazvali.com: chores to keep in mind while the owner is away. This file only wires things up;
// pages are in home-account.js (sign-in, profile), home-pages.js (calendars, JSON API) and home-admin.js.
var express = require('express');
var { initializeApp, getApps, cert } = require('firebase-admin/app');
var { getFirestore } = require('firebase-admin/firestore');
var data = require('../lib/home-data');
var users = require('../lib/home-users');
var bot = require('../lib/home-bot');
var mailer = require('../lib/home-mailer');
var reminders = require('../lib/home-reminders');
var alerts = require('../lib/home-alerts');
var avatars = require('../lib/home-avatars');
var push = require('../lib/home-push');
var photos = require('../lib/home-photos');

// Same project and credentials as routes/memories.js; collections are prefixed with `home`.
var homeApp = getApps().find(function(a) { return a.name === 'home'; }) || initializeApp({
  credential: cert({
    type: 'service_account',
    project_id: 'dimazvalimisc',
    private_key: (process.env.sssGCPKey || '').replace(/\\n/g, '\n'),
    client_email: 'firebase-adminsdk-4iwd4@dimazvalimisc.iam.gserviceaccount.com',
  }),
}, 'home');

var db = getFirestore(homeApp);
data.init(db);
users.init(db);
avatars.init(db);
photos.init(db);
push.init({ db: db, publicKey: process.env.HOME_VAPID_PUBLIC, privateKey: process.env.HOME_VAPID_PRIVATE });
mailer.init();

// A local copy shares the database with production: it must neither send anything nor take the webhook.
var live = process.env.develop !== 'true';
// Without a bot of its own home works inside @dimazvalibot, see takeShared() in routes/dimazvali.js.
bot.init({ token: process.env.HOME_BOT_TOKEN || process.env.dimazvaliToken, shared: !process.env.HOME_BOT_TOKEN, webhook: live });
alerts.init({ on: live });
if (live) reminders.start();

var router = express.Router();
router.use(require('./home-account'));
router.use('/admin', require('./home-admin'));
router.use(require('./home-pages'));
module.exports = router;
