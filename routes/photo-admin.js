var express = require('express');
var router = express.Router();
var path = require('path');
var cron = require('node-cron');
var multer = require('multer');
var sharp = require('sharp');
var exifr = require('exifr');
var { getData, saveData, initFromFirestore } = require('../lib/photo-data');
var { getTags, saveTags, initTagsFromFirestore } = require('../lib/photo-tags');
var photoStats = require('../lib/photo-stats');
var shootStats = require('../lib/photo-shoot-stats');
var shootHeat = require('../lib/photo-shoot-heat');
var { extractColorFamilies, COLOR_FAMILIES, getPhotoColorFamilies } = require('../lib/color-utils');
var subscriptions = require('../lib/photo-subscriptions');
var mailer = require('../lib/photo-mailer');
var copyright = require('../lib/photo-copyright');
var adminNav = require('../lib/photo-admin-nav');
var photoDownloads = require('../lib/photo-downloads'); // initialised by routes/photo-v2.js (same process)
var downloadWatchersLib = require('../lib/photo-download-watchers');
var copyrightCheck = require('../lib/photo-copyright-check');
var shoots = require('../lib/photo-shoots');
var storageCache = require('../lib/storage-cache');
var photoPeople = require('../lib/photo-people');
var photoUsers = require('../lib/photo-users');
var photoTgLogin = require('../lib/photo-tg-login');
var tgNotifier = require('../lib/photo-tg-notifier');
var photoComments = require('../lib/photo-comments');
var photoSettings = require('../lib/photo-settings');
var adminDashboard = require('../lib/photo-admin-dashboard');
var photoLeadsData = require('../lib/photo-leads-data');
var photoVariants = require('../lib/photo-variants');

var axios = require('axios');

var { initializeApp, getApps, cert } = require('firebase-admin/app');
var { getFirestore } = require('firebase-admin/firestore');
var { getStorage } = require('firebase-admin/storage');
var { JWT } = require('google-auth-library');

var GCP_SERVICE_ACCOUNT_EMAIL = 'firebase-adminsdk-4iwd4@dimazvalimisc.iam.gserviceaccount.com';

var photoApp = getApps().find(a => a.name === 'photo') || initializeApp({
  credential: cert({
    type: 'service_account',
    project_id: 'dimazvalimisc',
    private_key_id: '5eb5025afc0fe53b63f518ba071f89e7b7ce03af',
    private_key: process.env.sssGCPKey.replace(/\\n/g, '\n'),
    client_email: GCP_SERVICE_ACCOUNT_EMAIL,
    client_id: '110523994931477712119',
    auth_uri: 'https://accounts.google.com/o/oauth2/auth',
    token_uri: 'https://oauth2.googleapis.com/token',
    auth_provider_x509_cert_url: 'https://www.googleapis.com/oauth2/v1/certs',
    client_x509_cert_url: 'https://www.googleapis.com/robot/v1/metadata/x509/firebase-adminsdk-4iwd4%40dimazvalimisc.iam.gserviceaccount.com',
  }),
  storageBucket: process.env.PHOTO_BUCKET,
}, 'photo');

// Reuses the Firebase service account key — it must also be added as an
// Owner of the photo.dimazvali.com property in Search Console, and the
// "Web Search Indexing API" must be enabled on the dimazvalimisc GCP project.
// Note: this API is only officially sanctioned for JobPosting/BroadcastEvent
// pages; using it for regular photo pages works in practice but is unsupported
// by Google and could stop working or get the account rate-limited without notice.
var indexingAuth = new JWT({
  email: GCP_SERVICE_ACCOUNT_EMAIL,
  key: process.env.sssGCPKey.replace(/\\n/g, '\n'),
  scopes: ['https://www.googleapis.com/auth/indexing'],
});

var fb = getFirestore(photoApp);
var bucket = getStorage(photoApp).bucket();
var adminTokens = fb.collection('PHOTOadminTokens');
// keep the admin out of search: /admin/login had made it into Google's results
router.use(function(req, res, next) { res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });

// Every admin page extends views/photo/admin/layout.pug, which builds the side menu from this.
router.use(function(req, res, next) {
  res.locals.adminNav = adminNav.navFor;
  next();
});

initFromFirestore(fb).catch(console.error);
initTagsFromFirestore(fb).catch(console.error);
photoStats.init(fb);
subscriptions.init(fb);
photoUsers.init(fb);
photoComments.init(fb);
mailer.init();
copyright.init(fb);
shoots.initFromFirestore(fb).catch(console.error);
photoPeople.initFromFirestore(fb).catch(console.error);
photoSettings.initFromFirestore(fb).catch(console.error);

// Daily copyright/usage scan, chunked to stay within Vision Web Detection's
// 1000-unit/month free tier (see photo-copyright-check.js#runQuotaBatch for
// the cursor + monthly-budget bookkeeping). Skips silently if a manual scan
// (admin button) is already running.
cron.schedule('0 4 * * *', function() {
  copyrightCheck.runQuotaBatch(fb, getData(), process.env.PHOTO_ENV || 'dev', shoots.getData())
    .catch(function(e) { console.error('[copyright-check cron]', e.message); });
});

var upload = multer({
  storage: multer.memoryStorage(),
  // Panoramas keep an unresized original-size copy (see savePanoAsset) — those
  // source files routinely exceed the old 30MB cap, so give plenty of headroom.
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.originalname) return cb(null, false);
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only images allowed'));
    cb(null, true);
  },
});

// IndexNow (Bing/Yandex/…): submits the URL and its /en/ twin. Replaces the old bing.com/ping sitemap ping,
// which Bing shut down in 2023.
var indexnow = require('../lib/indexnow');
function indexNowSubmit(urls) { indexnow.submit(urls); }

function googleIndexingSubmit(urls) {
  (Array.isArray(urls) ? urls : [urls]).forEach(function(url) {
    indexingAuth.request({
      url: 'https://indexing.googleapis.com/v3/urlNotifications:publish',
      method: 'POST',
      data: { url: url, type: 'URL_UPDATED' },
    }).catch(function(e) { console.error('[google-indexing]', e.message); });
  });
}

function slugify(str) {
  var map = {
    а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'yo',ж:'zh',з:'z',и:'i',й:'j',
    к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',
    х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya',
    // Georgian (Mkhedruli) — no case, safe to list alongside the (already lower) Cyrillic map
    ა:'a',ბ:'b',გ:'g',დ:'d',ე:'e',ვ:'v',ზ:'z',თ:'t',ი:'i',კ:'k',ლ:'l',
    მ:'m',ნ:'n',ო:'o',პ:'p',ჟ:'zh',რ:'r',ს:'s',ტ:'t',უ:'u',ფ:'f',ქ:'k',
    ღ:'gh',ყ:'q',შ:'sh',ჩ:'ch',ც:'ts',ძ:'dz',წ:'ts',ჭ:'ch',ხ:'kh',ჯ:'j',ჰ:'h',
  };
  return str.toLowerCase()
    .split('').map(c => map[c] !== undefined ? map[c] : c).join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function uniqueId(base, existingIds) {
  // slugify() can legitimately return '' — a title in a script it has no transliteration
  // table for (or emoji-only) leaves nothing after the [^a-z0-9]+ strip. Never hand back
  // an empty id: it breaks every link built from it (/country/series/ with a trailing
  // slash and nothing after).
  if (!base) base = 'photo-' + Date.now().toString(36);
  if (!existingIds.includes(base)) return base;
  var n = 2;
  while (existingIds.includes(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

// Panoramas get one extra asset: a full-resolution (unresized) webp, used by the
// zoom/pan viewer instead of the 2400px "full" copy. Re-encoded (not stored raw)
// to keep it a reasonable size while staying pixel-original.
async function savePanoAsset(fileBuffer, storagePath) {
  var buf = await sharp(fileBuffer).webp({ quality: 90 }).toBuffer();
  await bucket.file(storagePath).save(buf, storageCache.saveOptions('image/webp'));
  await bucket.file(storagePath).makePublic();
}

async function requireAuth(req, res, next) {
  var tokenId = req.signedCookies && req.signedCookies.photoAdminToken;
  if (!tokenId) return res.redirect('/admin/login');
  try {
    var doc = await adminTokens.doc(tokenId).get();
    if (!doc.exists) return res.redirect('/admin/login');
    next();
  } catch (e) {
    res.redirect('/admin/login');
  }
}

router.get('/login', (req, res) => {
  res.render('photo/admin/login', { title: 'Вход — photo.dimazvali.com Admin', error: null });
});

router.post('/login', async (req, res) => {
  var { pass } = req.body;
  if (!pass || pass !== process.env.PHOTO_ADMIN_PASS) {
    return res.render('photo/admin/login', { title: 'Вход — photo.dimazvali.com Admin', error: 'Неверный пароль' });
  }
  var doc = await adminTokens.add({ createdAt: new Date() });
  res.cookie('photoAdminToken', doc.id, { signed: true, httpOnly: true, maxAge: 30 * 24 * 60 * 60 * 1000 });
  res.redirect('/admin');
});

router.get('/logout', async (req, res) => {
  var tokenId = req.signedCookies && req.signedCookies.photoAdminToken;
  if (tokenId) {
    try { await adminTokens.doc(tokenId).delete(); } catch (e) {}
  }
  res.clearCookie('photoAdminToken');
  res.redirect('/admin/login');
});

// Recent activity for the dashboard views counters and the content "heat" (lib/photo-shoot-heat.js):
// four weeks of photo_views is ~20k docs (mostly bots) and takes seconds to read, so the raw events
// (+ the download log and comments) are kept in memory and refreshed in the background at most every
// 10 minutes. The cache is warmed up shortly after start, so admin pages rarely wait for the query.
// Everything is recomputed from the cached events on each load — at most 10 minutes stale.
var ACTIVITY_CACHE_MS = 10 * 60 * 1000;
var HEAT_VIEW_TYPES = { shoot: 1, 'shoot-photo': 1, country: 1, series: 1, photo: 1, instagram: 1, inquiry: 1, review: 1 };
var activityCache = { views: null, downloads: null, comments: null, loadedAt: 0, loading: null, heat: null, heatAt: 0 };

function loadActivity() {
  if (!activityCache.loading) {
    var sinceMs = Date.now() - shootHeat.WINDOW;
    activityCache.loading = Promise.all([
      // same query shape as /admin/stats (env + timestamp desc → existing index); only the fields we need
      fb.collection('photo_views')
        .where('env', '==', process.env.PHOTO_ENV || 'dev')
        .where('timestamp', '>=', new Date(sinceMs))
        .orderBy('timestamp', 'desc')
        .select('timestamp', 'bot', 'entityType', 'entityId', 'ip')
        .get(),
      photoDownloads.recent(sinceMs).catch(function(e) { console.error('[activity downloads]', e.message); return []; }),
      photoComments.getAllComments(500).catch(function(e) { console.error('[activity comments]', e.message); return []; }),
    ])
      .then(function(r) {
        activityCache.views = r[0].docs.map(function(d) {
          var ts = d.get('timestamp');
          var v = { ms: ts ? ts.toMillis() : 0, bot: !!d.get('bot') };
          var type = d.get('entityType');
          // only scored, human events need the rest (heat); keeps 20k cached rows small
          if (!v.bot && HEAT_VIEW_TYPES[type]) {
            v.entityType = type; v.entityId = d.get('entityId'); v.ip = d.get('ip') || null;
          }
          return v;
        });
        activityCache.downloads = r[1];
        activityCache.comments = r[2].map(function(c) {
          return { photoId: c.photoId, userId: c.userId, hidden: c.hidden, ms: Date.parse(c.createdAt) || 0 };
        });
        activityCache.loadedAt = Date.now();
        return activityCache;
      })
      .finally(function() { activityCache.loading = null; });
  }
  return activityCache.loading;
}

async function getActivityCached() {
  if (!activityCache.views) return loadActivity();
  if (Date.now() - activityCache.loadedAt > ACTIVITY_CACHE_MS) {
    loadActivity().catch(function(e) { console.error('[activity]', e.message); });
  }
  return activityCache;
}

setTimeout(function() { loadActivity().catch(function(e) { console.error('[activity warm-up]', e.message); }); }, 15 * 1000).unref();

// sinceMs is ignored: the cache always holds the whole heat window, dashboard periods filter by time
async function getRecentViewsCached() {
  return (await getActivityCached()).views;
}

// { shoots, series, countries, photos } → { key: heat } — recomputed once per cache refresh
async function getHeatCached() {
  var a = await getActivityCached();
  if (activityCache.heat && activityCache.heatAt === a.loadedAt) return activityCache.heat;
  var events = a.views.map(shootHeat.fromView)
    .concat(a.downloads.map(shootHeat.fromDownload))
    .concat(a.comments.map(shootHeat.fromComment))
    .filter(Boolean);
  activityCache.heat = shootHeat.computeAll(events, { sizes: heatSizes() });
  activityCache.heatAt = a.loadedAt;
  return activityCache.heat;
}

// frames per shoot / gallery series → the size correction of the heat (lib/photo-shoot-heat.js). Read at
// compute time: a shoot that grew since the last refresh is corrected on the next one (≤ 10 minutes).
function heatSizes() {
  var sizes = {};
  var allShoots = shoots.getData() || {};
  Object.keys(allShoots).forEach(function(slug) { sizes['shoot:' + slug] = (allShoots[slug].photos || []).length; });
  var tree = getData() || {};
  Object.keys(tree).forEach(function(ck) {
    var series = (tree[ck] && tree[ck].series) || {};
    Object.keys(series).forEach(function(sk) { sizes['series:' + ck + '/' + sk] = (series[sk].photos || []).length; });
  });
  return sizes;
}

async function getShootHeatCached() {
  return (await getHeatCached()).shoots;
}

// One frame's numbers for views/photo/admin/_frame-stats.pug, from the cached 4 weeks of activity.
//   viewType/viewId: its photo_views entity ('photo' 'c/s/id' | 'shoot-photo' 'slug/id');
//   heatKey: its key in heat.photos ('c/s/id' | 'shoot:slug/id'); commentId: photoComments.photoId
async function frameStats(viewType, viewId, heatKey, commentId, allTime) {
  var out = { allTime: allTime || 0, views: 0, inquiries: 0, reviews: 0, igClicks: 0, comments: 0, heat: shootHeat.of(null) };
  try {
    var [a, heatAll] = await Promise.all([getActivityCached(), getHeatCached()]);
    a.views.forEach(function(v) {
      if (!v.entityType) return;
      if (v.entityType === viewType && v.entityId === viewId) out.views++;
      else if (v.entityType === 'inquiry' && v.entityId === viewId) out.inquiries++;
      else if (v.entityType === 'review' && v.entityId === viewId) out.reviews++;
      else if (v.entityType === 'instagram') {
        var u = shootHeat.unitOfPath(v.entityId);
        if (u && u.photo === heatKey) out.igClicks++;
      }
    });
    out.comments = a.comments.filter(function(c) { return !c.hidden && c.photoId === commentId; }).length;
    var place = shootHeat.rankOf(heatAll.photos, heatKey);
    out.heat = Object.assign({}, shootHeat.of(heatAll.photos, heatKey), { rank: place.rank, rankOf: place.of });
  } catch (e) {
    console.error('[frame stats]', e.message);
  }
  return out;
}

router.get('/', requireAuth, async (req, res) => {
  var shootsData = shoots.getData();
  var dashboard = await adminDashboard.buildDashboard({
    shootsData: shootsData,
    getCopyrightHits: copyright.getHits,
    getComments: photoComments.getAllComments,
    listLeads: photoLeadsData.listLeads,
    getRecentViews: getRecentViewsCached,
    getHeat: getHeatCached,
    photoData: getData(),
    // same count as the "нераспознанные" part of /admin/people
    countAnonFaceGroups: function() {
      return Object.keys(shootsData).reduce(function(n, slug) {
        return n + photoPeople.groupShootFaces(slug, shootsData[slug], { includeHidden: true })
          .filter(function(g) { return g.key.indexOf('person:') !== 0; }).length;
      }, 0);
    },
  });
  res.render('photo/admin/dashboard', { title: 'Дашборд — AERO Admin', dashboard: dashboard });
});

router.get('/series', requireAuth, async (req, res) => {
  var [heatAll, seriesViews, countryViews] = await Promise.all([
    getHeatCached().catch(function(e) { console.error('[series] heat:', e.message); return null; }),
    photoStats.getStatsByType('series').catch(function() { return {}; }),
    photoStats.getStatsByType('country').catch(function() { return {}; }),
  ]);
  res.render('photo/admin/series', {
    data: getData(), title: 'Серии и страны — AERO Admin',
    heat: heatAll || { series: {}, countries: {} }, seriesViews, countryViews,
  });
});

router.get('/settings', requireAuth, (req, res) => {
  res.render('photo/admin/settings', { title: 'Настройки — AERO Admin', seoTgPreview: !!photoSettings.get('seoTgPreview') });
});

// TEMPORARY: on/off for the Telegram preview of generated SEO captions (lib/photo-seo-tg-preview.js)
router.post('/settings/seo-tg-preview', requireAuth, async (req, res) => {
  await photoSettings.set('seoTgPreview', !photoSettings.get('seoTgPreview'));
  res.redirect('/admin/settings');
});

// Photo leads — daily "нужен фотограф" monitoring (see lib/photo-leads-*).
router.use('/leads', requireAuth, require('./photo-leads-admin')(fb));

// Restaurants the owner pitches shoots to: search, ranking, reminders (see lib/photo-crm*).
router.use('/crm', requireAuth, require('./photo-crm-admin')(fb));

// Resolves a comment's opaque photoId ("country_series_id" for gallery photos,
// "shoot_slug_id" for shoot photos — no part contains "_", validateSlug enforces
// it) to a human label + public URL.
function resolveCommentPhoto(photoId, photoData, shootsData) {
  var parts = String(photoId || '').split('_');
  if (parts[0] === 'shoot') {
    var slug = parts[1], pid = parts.slice(2).join('_');
    var sh = shootsData[slug];
    var ph = sh && (sh.photos || []).find(function(x) { return x.id === pid; });
    return {
      kind: 'shoot',
      label: (sh ? sh.label : slug) + ' · ' + (ph ? ph.title : pid),
      url: '/shoot/' + slug + '/' + pid,
      editUrl: sh ? '/admin/shoots/' + slug + '/photos/' + pid + '/edit' : null,
    };
  }
  var country = parts[0], series = parts[1], pid2 = parts.slice(2).join('_');
  var c = photoData[country];
  var s = c && c.series && c.series[series];
  var ph2 = s && s.photos.find(function(x) { return x.id === pid2; });
  return {
    kind: 'gallery',
    label: (c ? c.label : country) + ' · ' + (s ? s.label : series) + ' · ' + (ph2 ? ph2.title : pid2),
    url: '/' + country + '/' + series + '/' + pid2,
    editUrl: s ? '/admin/' + country + '/' + series + '/' + pid2 + '/edit' : null,
  };
}

// GET /admin/feedback — all visitor comments + all visitor marks in one place
router.get('/feedback', requireAuth, async (req, res) => {
  var photoData = getData();
  var shootsData = shoots.getData();

  var rawComments = await photoComments.getAllComments(500).catch(function(e) {
    console.error('[feedback] getAllComments:', e.message);
    return [];
  });
  var comments = rawComments.map(function(c) {
    var loc = resolveCommentPhoto(c.photoId, photoData, shootsData);
    return Object.assign({}, c, { photoLabel: loc.label, photoUrl: loc.url, photoEditUrl: loc.editUrl });
  });

  var marks = [];
  Object.keys(shootsData).forEach(function(slug) {
    var sh = shootsData[slug];
    (sh.photos || []).forEach(function(photo) {
      (photo.annotations || []).forEach(function(a) {
        if (a.source !== 'client') return;
        marks.push({
          slug: slug,
          shootLabel: sh.label,
          photoId: photo.id,
          photoTitle: photo.title,
          annotId: a.id,
          text: a.text,
          authorName: a.authorName || '',
          authorPicture: a.authorPicture || '',
          createdAt: a.createdAt || '',
          photoUrl: '/shoot/' + slug + '/' + photo.id,
          photoEditUrl: '/admin/shoots/' + slug + '/photos/' + photo.id + '/edit',
        });
      });
    });
  });
  marks.sort(function(a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });

  res.render('photo/admin/feedback', {
    title: 'Комментарии и отметки — AERO Admin',
    comments: comments,
    marks: marks,
  });
});

router.post('/feedback/comment-hide', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var id = (req.body.commentId || '').trim();
  if (/^[A-Za-z0-9]+$/.test(id)) await photoComments.hideComment(id).catch(function(e) { console.error('[feedback hide]', e.message); });
  res.redirect('/admin/feedback');
});

router.post('/feedback/comment-unhide', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var id = (req.body.commentId || '').trim();
  if (/^[A-Za-z0-9]+$/.test(id)) await photoComments.unhideComment(id).catch(function(e) { console.error('[feedback unhide]', e.message); });
  res.redirect('/admin/feedback');
});

router.post('/feedback/mark-delete', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var slug = (req.body.slug || '').trim();
  var photoId = (req.body.photoId || '').trim();
  var annotId = (req.body.annotId || '').trim();
  if (/^[a-z0-9-]+$/.test(slug) && /^[a-z0-9-]+$/.test(photoId) && annotId) {
    await shoots.removeAnnotation(slug, photoId, annotId).catch(function(e) { console.error('[feedback mark-delete]', e.message); });
  }
  res.redirect('/admin/feedback');
});

router.get('/subscribers', requireAuth, async (req, res) => {
  try {
    var [emailSubs, googleUsers, tgUsers, downloadsByUser] = await Promise.all([
      subscriptions.listAll(),
      photoUsers.listAll(),
      photoTgLogin.listUsers(fb).catch(function(e) { console.error('[subscribers] tg users:', e.message); return []; }),
      photoDownloads.byUser().catch(function(e) { console.error('[subscribers] downloads by user:', e.message); return {}; }),
    ]);
    var authorized = photoUsers.mergeAuthorized(googleUsers, tgUsers, downloadsByUser);
    res.render('photo/admin/subscribers', { title: 'Подписчики — AERO Admin', emailSubs, googleUsers, authorized, error: null });
  } catch (err) {
    console.error('[subscribers] list error:', err.message);
    res.render('photo/admin/subscribers', { title: 'Подписчики — AERO Admin', emailSubs: [], googleUsers: [], authorized: [], error: err.message });
  }
});

router.post('/subscribers/email/:id/toggle', requireAuth, async (req, res) => {
  await subscriptions.toggleActive(req.params.id).catch(function(e) { console.error('[subscribers] toggle email error:', e.message); });
  res.redirect('/admin/subscribers');
});

router.post('/subscribers/google/:id/toggle', requireAuth, async (req, res) => {
  await photoUsers.toggleActive(req.params.id).catch(function(e) { console.error('[subscribers] toggle google error:', e.message); });
  res.redirect('/admin/subscribers');
});

var ENTITY_TYPE_ORDER = ['country', 'series', 'photo', 'shoot', 'shoot-photo', 'instagram', 'inquiry', 'review'];
var ENTITY_TYPE_LABELS = { country: 'СТРАНЫ', series: 'СЕРИИ', photo: 'ФОТО', shoot: 'СЪЁМКИ', 'shoot-photo': 'КАДРЫ СЪЁМОК', instagram: 'ПЕРЕХОДЫ В INSTAGRAM', inquiry: 'ЗАЯВКИ (ПЕЧАТЬ / ЛИЦЕНЗИЯ)', review: 'ОТЗЫВЫ' };

function resolveEntityInfo(typeStr, idStr, photoData, shootsData) {
  var label = idStr;
  var url = null;
  if (typeStr === 'country') {
    url = '/' + idStr;
    label = (photoData[idStr] || {}).label || idStr;
  } else if (typeStr === 'series') {
    var p = idStr.split('/');
    url = '/' + idStr;
    var c = photoData[p[0]];
    if (c && c.series && c.series[p[1]]) label = c.label + ' · ' + c.series[p[1]].label;
  } else if (typeStr === 'photo' || typeStr === 'inquiry' || typeStr === 'review') {
    var p = idStr.split('/');
    url = '/' + idStr;
    var c = photoData[p[0]];
    if (c && c.series && c.series[p[1]]) {
      var ph = c.series[p[1]].photos.find(function(x) { return x.id === p[2]; });
      if (ph) label = ph.title || idStr;
    }
  } else if (typeStr === 'shoot') {
    url = '/shoot/' + idStr;
    label = ((shootsData[idStr] || {}).label) || idStr;
  } else if (typeStr === 'shoot-photo') {
    var p = idStr.split('/');
    url = '/shoot/' + idStr;
    var sh = shootsData[p[0]];
    if (sh) {
      var ph = (sh.photos || []).find(function(x) { return x.id === p[1]; });
      if (ph) label = ph.title || idStr;
    }
  } else if (typeStr === 'instagram') {
    url = idStr !== 'unknown' ? idStr : null;
  }
  return { type: typeStr, id: idStr, label: label, url: url };
}

function buildEntityGroups(byEntity, photoData, shootsData) {
  var byType = {};
  Object.entries(byEntity).forEach(function(entry) {
    var colon = entry[0].indexOf(':');
    var t = entry[0].slice(0, colon);
    var id = entry[0].slice(colon + 1);
    if (!byType[t]) byType[t] = {};
    byType[t][id] = entry[1];
  });
  return ENTITY_TYPE_ORDER.filter(function(t) { return byType[t]; }).map(function(t) {
    var items = Object.entries(byType[t])
      .sort(function(a, b) { return b[1] - a[1]; })
      .slice(0, 15)
      .map(function(e) {
        var info = resolveEntityInfo(t, e[0], photoData, shootsData);
        return { type: t, id: e[0], count: e[1], label: info.label, url: info.url };
      });
    return { type: t, typeLabel: ENTITY_TYPE_LABELS[t] || t.toUpperCase(), items: items };
  });
}

router.get('/stats', requireAuth, async (req, res) => {
  var days = Math.min(parseInt(req.query.days) || 30, 90);
  var env = process.env.PHOTO_ENV || 'dev';
  var since = new Date();
  since.setDate(since.getDate() - days);
  try {
    var snap = await fb.collection('photo_views')
      .where('env', '==', env)
      .where('timestamp', '>=', since)
      .orderBy('timestamp', 'desc')
      .limit(10000)
      .get();
    var byDay = {}, byEntity = {}, byDevice = { desktop: 0, mobile: 0, tablet: 0, unknown: 0 };
    var botTotal = 0;
    snap.docs.forEach(function(doc) {
      var d = doc.data();
      if (d.bot) { botTotal++; return; }
      var ts = d.timestamp ? d.timestamp.toDate() : null;
      if (!ts) return;
      var day = ts.toISOString().slice(0, 10);
      byDay[day] = (byDay[day] || 0) + 1;
      var key = d.entityType + ':' + d.entityId;
      byEntity[key] = (byEntity[key] || 0) + 1;
      if (d.deviceType && byDevice[d.deviceType] !== undefined) byDevice[d.deviceType]++;
    });
    var allDays = [];
    for (var i = days - 1; i >= 0; i--) {
      var dt = new Date(); dt.setDate(dt.getDate() - i);
      var dayStr = dt.toISOString().slice(0, 10);
      allDays.push({ day: dayStr, count: byDay[dayStr] || 0 });
    }
    var maxCount = Math.max.apply(null, allDays.map(function(d) { return d.count; }).concat([1]));
    var entityGroups = buildEntityGroups(byEntity, getData(), shoots.getData());
    res.render('photo/admin/stats', { title: 'Статистика — Admin', days: days, total: snap.size - botTotal, botTotal: botTotal, allDays: allDays, maxCount: maxCount, entityGroups: entityGroups, byDevice: byDevice, error: null });
  } catch (err) {
    res.render('photo/admin/stats', { title: 'Статистика — Admin', days: days, total: 0, botTotal: 0, allDays: [], maxCount: 1, entityGroups: [], byDevice: {}, error: err.message });
  }
});

router.get('/stats/entity', requireAuth, async (req, res) => {
  var entityType = req.query.type || '';
  var entityId = req.query.id || '';
  var days = Math.min(parseInt(req.query.days) || 30, 90);
  var env = process.env.PHOTO_ENV || 'dev';
  var since = new Date();
  since.setDate(since.getDate() - days);
  try {
    var snap = await fb.collection('photo_views')
      .where('env', '==', env)
      .where('entityType', '==', entityType)
      .where('entityId', '==', entityId)
      .where('timestamp', '>=', since)
      .orderBy('timestamp', 'desc')
      .limit(5000)
      .get();
    var byDay = {}, byDevice = { desktop: 0, mobile: 0, tablet: 0, unknown: 0 };
    var botTotal = 0;
    snap.docs.forEach(function(doc) {
      var d = doc.data();
      if (d.bot) { botTotal++; return; }
      var ts = d.timestamp ? d.timestamp.toDate() : null;
      if (!ts) return;
      var day = ts.toISOString().slice(0, 10);
      byDay[day] = (byDay[day] || 0) + 1;
      if (d.deviceType && byDevice[d.deviceType] !== undefined) byDevice[d.deviceType]++;
    });
    var allDays = [];
    for (var i = days - 1; i >= 0; i--) {
      var dt = new Date(); dt.setDate(dt.getDate() - i);
      var dayStr = dt.toISOString().slice(0, 10);
      allDays.push({ day: dayStr, count: byDay[dayStr] || 0 });
    }
    var maxCount = Math.max.apply(null, allDays.map(function(d) { return d.count; }).concat([1]));
    var entityInfo = resolveEntityInfo(entityType, entityId, getData(), shoots.getData());
    res.render('photo/admin/stats-entity', {
      title: 'Статистика · ' + entityInfo.label,
      entityType, entityId, entityInfo, days,
      total: snap.size - botTotal, botTotal, allDays, maxCount, byDevice, error: null,
    });
  } catch (err) {
    var entityInfo = { type: entityType, id: entityId, label: entityId, url: null };
    res.render('photo/admin/stats-entity', {
      title: 'Статистика', entityType, entityId, entityInfo, days,
      total: 0, botTotal: 0, allDays: [], maxCount: 1, byDevice: {}, error: err.message,
    });
  }
});

router.post('/country', requireAuth, (req, res) => {
  var { key, label } = req.body;
  if (!key || !label) return res.redirect('/admin/series');
  var data = getData();
  var k = slugify(key);
  if (!data[k]) {
    data[k] = { label, series: {}, createdAt: new Date().toISOString().slice(0, 10) };
    saveData(data);
  }
  res.redirect('/admin/series');
});

router.get('/country/:key/edit', requireAuth, async (req, res) => {
  var { key } = req.params;
  if (!/^[a-z0-9-]+$/.test(key)) return res.redirect('/admin/series');
  var data = getData();
  var country = data[key];
  if (!country) return res.redirect('/admin/series');
  var seriesKeys = country.seriesOrder || Object.keys(country.series);
  var [heatAll, seriesViews, countryViews, photoViews] = await Promise.all([
    getHeatCached().catch(function(e) { console.error('[country] heat:', e.message); return null; }),
    photoStats.getStatsByType('series').catch(function() { return {}; }),
    photoStats.getStatsByType('country').catch(function() { return {}; }),
    photoStats.getStatsByType('photo').catch(function() { return {}; }),
  ]);
  heatAll = heatAll || { series: {}, countries: {} };
  var countryRank = shootHeat.rankOf(heatAll.countries, key);
  // its series, hottest first: heat + all-time views of the series page and of its frames
  var seriesStats = seriesKeys.filter(function(sk) { return country.series[sk]; }).map(function(sk) {
    var s = country.series[sk];
    return {
      key: sk, label: s.label, archived: !!s.archived, photoCount: (s.photos || []).length,
      heat: shootHeat.of(heatAll.series, key + '/' + sk),
      pageViews: seriesViews[key + '/' + sk] || 0,
      frameViews: (s.photos || []).reduce(function(n, p) { return n + (photoViews[key + '/' + sk + '/' + p.id] || 0); }, 0),
    };
  }).sort(function(a, b) { return b.heat.score - a.heat.score || b.frameViews - a.frameViews; });
  res.render('photo/admin/country-edit', {
    title: `${country.label} — AERO Admin`,
    countryKey: key,
    country,
    seriesKeys,
    countryHeat: Object.assign({}, shootHeat.of(heatAll.countries, key), { rank: countryRank.rank, rankOf: countryRank.of }),
    countryViews: countryViews[key] || 0,
    seriesStats,
    canDelete: Object.keys(country.series).length === 0,
    error: req.query.error || null,
  });
});

router.post('/country/:key/edit', requireAuth, (req, res) => {
  var { key } = req.params;
  if (!/^[a-z0-9-]+$/.test(key)) return res.redirect('/admin/series');
  var { label, label_en } = req.body;
  if (!label || !label.trim()) return res.redirect(`/admin/country/${key}/edit`);
  var data = getData();
  if (!data[key]) return res.redirect('/admin/series');
  data[key].label = label.trim();
  if (label_en && label_en.trim()) { data[key].label_en = label_en.trim(); } else { delete data[key].label_en; }
  var defaultPhotoType = req.body.defaultPhotoType;
  if (['copter', 'camera', 'mobile'].includes(defaultPhotoType)) {
    data[key].defaultPhotoType = defaultPhotoType;
  } else {
    delete data[key].defaultPhotoType;
  }
  saveData(data);
  res.redirect(`/admin/country/${key}/edit`);
});

router.post('/country/:key/toggle-feed', requireAuth, (req, res) => {
  var { key } = req.params;
  if (!/^[a-z0-9-]+$/.test(key)) return res.redirect('/admin/series');
  var data = getData();
  if (!data[key]) return res.redirect('/admin/series');
  data[key].hiddenFromFeed = !data[key].hiddenFromFeed;
  saveData(data);
  res.redirect(`/admin/country/${key}/edit`);
});

router.post('/country/:key/archive', requireAuth, (req, res) => {
  var { key } = req.params;
  if (!/^[a-z0-9-]+$/.test(key)) return res.redirect('/admin/series');
  var data = getData();
  if (!data[key]) return res.redirect('/admin/series');
  data[key].archived = !data[key].archived;
  saveData(data);
  res.redirect(`/admin/country/${key}/edit`);
});

router.post('/country/:key/delete', requireAuth, (req, res) => {
  var { key } = req.params;
  if (!/^[a-z0-9-]+$/.test(key)) return res.redirect('/admin/series');
  var data = getData();
  if (!data[key]) return res.redirect('/admin/series');
  if (Object.keys(data[key].series).length > 0) {
    return res.redirect(`/admin/country/${key}/edit?error=Удалите все серии перед удалением страны`);
  }
  delete data[key];
  saveData(data);
  res.redirect('/admin/series');
});

router.post('/country/:key/reorder-series', requireAuth, express.json(), (req, res) => {
  var { key } = req.params;
  if (!/^[a-z0-9-]+$/.test(key)) return res.status(400).json({ ok: false });
  var { order } = req.body;
  var data = getData();
  if (!data[key] || !Array.isArray(order)) return res.status(400).json({ ok: false });
  var validKeys = Object.keys(data[key].series);
  if (!order.every(k => validKeys.includes(k))) return res.status(400).json({ ok: false });
  if (order.length !== validKeys.length) return res.status(400).json({ ok: false });
  if (new Set(order).size !== order.length) return res.status(400).json({ ok: false });
  data[key].seriesOrder = order;
  saveData(data);
  res.json({ ok: true });
});

router.post('/series/:country', requireAuth, (req, res) => {
  var { country } = req.params;
  var { key, label } = req.body;
  if (!key || !label) return res.redirect('/admin/series');
  var data = getData();
  if (!data[country]) return res.redirect('/admin/series');
  var k = slugify(key);
  if (!data[country].series[k]) {
    data[country].series[k] = { label, photos: [], createdAt: new Date().toISOString().slice(0, 10) };
    if (data[country].seriesOrder) {
      data[country].seriesOrder.push(k);
    }
    saveData(data);
  }
  res.redirect('/admin/series');
});

router.get('/:country/:series/upload', requireAuth, function(req, res, next) { if (req.params.country === 'shoots') return next('route'); next(); }, async (req, res) => {
  var { country, series } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(series)) return res.redirect('/admin/series');
  var data = getData();
  if (!data[country] || !data[country].series[series]) return res.redirect('/admin/series');
  var sort = req.query.sort === 'views' ? 'views' : 'manual';
  var stats = await photoStats.getStatsByType('photo').catch(function() { return {}; });
  var photos = data[country].series[series].photos.map(function(photo, index) {
    var entityId = country + '/' + series + '/' + photo.id;
    return Object.assign({}, photo, {
      views: stats[entityId] || 0,
      _adminIndex: index,
    });
  });
  if (sort === 'views') {
    photos.sort(function(a, b) {
      return (b.views || 0) - (a.views || 0) || a._adminIndex - b._adminIndex;
    });
  }
  res.render('photo/admin/upload', {
    title: 'Загрузка — photo.dimazvali.com Admin',
    country,
    series,
    seriesLabel: data[country].series[series].label,
    countryLabel: data[country].label,
    photos,
    sort,
    tags: getTags(),
    tagUsage: tagUsage(),
    defaultPhotoType: data[country].defaultPhotoType || 'copter',
  });
});

router.post('/:country/:series/upload', requireAuth, function(req, res, next) { if (req.params.country === 'shoots') return next('route'); next(); }, upload.single('photo'), async (req, res) => {
  var { country, series } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(series)) return res.redirect('/admin/series');
  var { title, date, desc } = req.body;
  var photoType = ['copter', 'camera', 'mobile'].includes(req.body.type) ? req.body.type : 'copter';
  var isPanorama = !!req.body.panorama;
  var instagramUrl = req.body.instagram ? req.body.instagram.trim() : '';
  if (instagramUrl && !instagramUrl.startsWith('https://')) instagramUrl = '';
  var data = getData();

  if (!data[country] || !data[country].series[series]) return res.redirect('/admin/series');
  if (!req.file) return res.redirect(`/admin/${country}/${series}/upload`);

  var knownTags = getTags();
  var rawTags = req.body.tags ? (Array.isArray(req.body.tags) ? req.body.tags : [req.body.tags]) : [];
  var tags = rawTags.filter(s => knownTags[s]);
  var latRaw = parseFloat(req.body.lat);
  var lngRaw = parseFloat(req.body.lng);
  var altRaw = parseFloat(req.body.altitude);
  var coords = null;
  var altitude = !isNaN(altRaw) && altRaw >= 0 ? Math.round(altRaw) : null;
  if (!isNaN(latRaw) && !isNaN(lngRaw) && Math.abs(latRaw) <= 90 && Math.abs(lngRaw) <= 180) {
    coords = { lat: latRaw, lng: lngRaw };
  }
  var shotAt = null;
  try {
    var exifData = await exifr.parse(req.file.buffer, { gps: true, pick: ['DateTimeOriginal', 'CreateDate'] });
    if (exifData) {
      if (!coords && exifData.latitude != null) coords = { lat: exifData.latitude, lng: exifData.longitude };
      if (altitude === null && exifData.GPSAltitude != null) altitude = Math.round(exifData.GPSAltitude);
      var exifDate = exifData.DateTimeOriginal || exifData.CreateDate;
      if (exifDate instanceof Date && !isNaN(exifDate)) shotAt = exifDate.toISOString();
    }
  } catch (e) {}

  try {
    var baseName = path.basename(req.file.originalname, path.extname(req.file.originalname));
    var existingIds = data[country].series[series].photos.map(p => p.id);
    var id = uniqueId(slugify((title && title.trim()) || baseName), existingIds);

    var [buf400, buf800, buf2400, colorFamilies, imgMeta] = await Promise.all([
      sharp(req.file.buffer).resize({ width: 400, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
      sharp(req.file.buffer).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 85 }).toBuffer(),
      sharp(req.file.buffer).resize({ width: 2400, withoutEnlargement: true }).webp({ quality: 90 }).toBuffer(),
      extractColorFamilies(req.file.buffer),
      sharp(req.file.buffer).metadata(),
    ]);

    var path400 = `${country}/${series}/${id}-400.webp`;
    var path800 = `${country}/${series}/${id}-800.webp`;
    var path2400 = `${country}/${series}/${id}-2400.webp`;
    var pathPano = `${country}/${series}/${id}-orig.webp`;

    await Promise.all([
      bucket.file(path400).save(buf400, storageCache.saveOptions('image/webp')).then(() => bucket.file(path400).makePublic()),
      bucket.file(path800).save(buf800, storageCache.saveOptions('image/webp')).then(() => bucket.file(path800).makePublic()),
      bucket.file(path2400).save(buf2400, storageCache.saveOptions('image/webp')).then(() => bucket.file(path2400).makePublic()),
      isPanorama ? savePanoAsset(req.file.buffer, pathPano) : Promise.resolve(),
    ]);

    var base = `https://storage.googleapis.com/${process.env.PHOTO_BUCKET}`;
    var uploadV = Date.now().toString(36);
    var photoEntry = {
      id,
      title: title || baseName,
      date: date || '',
      desc: desc || '',
      type: photoType,
      createdAt: new Date().toISOString().slice(0, 10),
      width: imgMeta.width,
      height: imgMeta.height,
      // ?v=: the id can repeat after a delete + re-upload, and the files are cached for a year
      urls: {
        thumb: storageCache.versioned(`${base}/${path400}`, uploadV),
        preview: storageCache.versioned(`${base}/${path800}`, uploadV),
        full: storageCache.versioned(`${base}/${path2400}`, uploadV),
      },
    };
    if (isPanorama) {
      photoEntry.panorama = true;
      photoEntry.urls.pano = storageCache.versioned(`${base}/${pathPano}`, uploadV);
    }
    if (tags.length) photoEntry.tags = tags;
    if (coords) photoEntry.coords = coords;
    if (altitude !== null) photoEntry.altitude = altitude;
    if (shotAt) photoEntry.shotAt = shotAt;
    if (instagramUrl) photoEntry.instagram = instagramUrl;
    if (colorFamilies.length) photoEntry.colorFamilies = colorFamilies;
    data[country].series[series].photos.push(photoEntry);
    saveData(data);
    indexNowSubmit('https://photo.dimazvali.com/' + country + '/' + series + '/' + id);
    googleIndexingSubmit('https://photo.dimazvali.com/' + country + '/' + series + '/' + id);

    // Auto-generate SEO desc+keywords async (fire-and-forget)
    (function() {
      var { generatePhotoSeo } = require('../lib/photo-seo');
      generatePhotoSeo(photoEntry, {
        countryLabel: data[country].label,
        seriesLabel: data[country].series[series].label,
        allTags: getTags(),
      }).then(function(result) {
        var d2 = getData();
        var p = d2[country] && d2[country].series[series] && d2[country].series[series].photos.find(function(x) { return x.id === photoEntry.id; });
        if (p) {
          p.seo_desc = result.desc;
          p.seo_keywords = result.keywords;
          if (result.title !== undefined) { p.seo_title = result.title; p.seo_title_en = result.titleEn; }
          saveData(d2);
        }
      }).catch(function(e) { console.error('[auto-seo]', e.message); });
    }());

    mailer.sendPhotoNotification(photoEntry, {
      countryLabel: data[country].label,
      seriesLabel: data[country].series[series].label,
      countryKey: country,
      seriesKey: series,
    }).catch(err => console.error('[mailer] notification error:', err.message));

    tgNotifier.queue(photoEntry, country, series);

    res.redirect(`/admin/${country}/${series}/upload`);
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).send('Ошибка при загрузке: ' + err.message);
  }
});

router.post('/:country/:series/:id/delete', requireAuth, async (req, res) => {
  var { country, series, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(series) || !/^[a-z0-9-]+$/.test(id)) return res.redirect('/admin/series');
  var data = getData();
  if (!data[country] || !data[country].series[series]) return res.redirect('/admin/series');

  var photos = data[country].series[series].photos;
  var idx = photos.findIndex(p => p.id === id);
  if (idx === -1) return res.redirect('/admin/series');

  var photo = photos[idx];
  if (photo.urls) {
    try {
      await Promise.all([
        bucket.file(`${country}/${series}/${id}-400.webp`).delete().catch(() => {}),
        bucket.file(`${country}/${series}/${id}-800.webp`).delete(),
        bucket.file(`${country}/${series}/${id}-2400.webp`).delete(),
      ]);
    } catch (e) {}
  }
  await Promise.all((photo.variants || []).map(function(v) {
    var vp = photoVariants.storagePaths(country, series, id, v.id);
    return Promise.all([vp.p400, vp.p800, vp.p2400].map(function(p) { return bucket.file(p).delete().catch(() => {}); }));
  }));

  data[country].series[series].photos.splice(idx, 1);
  saveData(data);
  res.redirect(`/admin/${country}/${series}/edit#photos`);
});

// ── Shoots ──────────────────────────────────────────────────────────────────

router.get('/shoots', requireAuth, async (req, res) => {
  var [stats, heat] = await Promise.all([
    photoStats.getStatsByType('shoot').catch(function() { return {}; }),
    getShootHeatCached().catch(function(e) { console.error('[shoots] heat:', e.message); return {}; }),
  ]);
  // newest publication first (createdAt is set on create, or falls back to the Firestore doc time);
  // ?sort=heat (link from the dashboard) — hottest first
  var sortByHeat = req.query.sort === 'heat';
  var shootEntries = Object.entries(shoots.getData()).sort(function(a, b) {
    if (sortByHeat) {
      var d = shootHeat.of(heat, b[0]).score - shootHeat.of(heat, a[0]).score;
      if (d) return d;
    }
    return (Date.parse(b[1].createdAt) || 0) - (Date.parse(a[1].createdAt) || 0);
  });
  var downloadStats = {};
  shootEntries.forEach(function(e) { downloadStats[e[0]] = photoDownloads.stats(e[0]); });
  res.render('photo/admin/shoots', {
    title: 'Съёмки — AERO Admin',
    shootEntries,
    stats,
    heat,
    sortByHeat,
    downloadStats,
    error: req.query.error || null,
  });
});

router.post('/shoots', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var { slug, label, password, public: isPublic } = req.body;
  if (!slug || !label) return res.redirect('/admin/shoots');
  var cleanSlug = slug.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '');
  if (!cleanSlug) return res.redirect('/admin/shoots');
  if (shoots.getShoot(cleanSlug)) return res.redirect('/admin/shoots?error=' + encodeURIComponent('Съёмка с таким ключом уже существует'));
  try {
    await shoots.createShoot(cleanSlug, label.trim(), '', (password || '').trim(), !!isPublic);
    res.redirect('/admin/shoots/' + cleanSlug + '/edit');
  } catch (e) {
    console.error('[shoots] create error:', e);
    res.redirect('/admin/shoots?error=' + encodeURIComponent(e.message));
  }
});

router.get('/shoots/:slug/edit', requireAuth, async (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.redirect('/admin/shoots');
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.redirect('/admin/shoots');
  var stats = await photoStats.getStatsByType('shoot-photo').catch(function() { return {}; });
  var photoViews = {};
  (shoot.photos || []).forEach(function(photo) {
    photoViews[photo.id] = stats[slug + '/' + photo.id] || 0;
  });
  res.render('photo/admin/shoot-edit', {
    title: shoot.label + ' — AERO Admin',
    slug,
    shoot,
    tags: getTags(),
    tagUsage: tagUsage(),
    photoViews,
    faceGroups: photoPeople.groupShootFaces(slug, shoot, { includeHidden: true }).map(function(g) {
      var photoIds = {};
      g.faces.forEach(function(f) { photoIds[f.photoId] = true; });
      return Object.assign({}, g, { photoCount: Object.keys(photoIds).length });
    }).sort(function(a, b) { return b.photoCount - a.photoCount; }),
    people: Object.values(photoPeople.getPeopleData()).sort(function(a, b) { return (a.name || '').localeCompare(b.name || '', 'ru'); }),
    data: getData(),
    allShoots: shoots.getData(),
    error: req.query.error || null,
  });
});

// A client's collection (POST /shoot/:slug/collections in routes/photo.js): frames, author, file names to
// copy, the zip of these frames, and the client's own page (/shoot/:slug/collections/:id).
router.get('/shoots/:slug/collections/:id', requireAuth, function(req, res) {
  var { slug, id } = req.params;
  var shoot = /^[a-z0-9-]+$/.test(slug) ? shoots.getShoot(slug) : null;
  if (!shoot) return res.redirect('/admin/shoots');
  var collection = shoots.getCollection(slug, id);
  if (!collection) return res.redirect('/admin/shoots/' + slug + '/edit#collections');
  var byId = {};
  shoot.photos.forEach(function(p) { byId[p.id] = p; });
  var photos = (collection.photoIds || []).map(function(pid) { return byId[pid]; }).filter(Boolean);
  res.render('photo/admin/collection', {
    title: collection.name + ' — ' + shoot.label + ' — AERO Admin',
    slug: slug,
    shoot: shoot,
    collection: collection,
    createdAt: collection.createdAt && collection.createdAt.toDate ? collection.createdAt.toDate() : (collection.createdAt ? new Date(collection.createdAt) : null),
    photos: photos,
    missing: (collection.photoIds || []).length - photos.length,
    publicUrl: '/shoot/' + slug + '/collections/' + collection.id,
    downloadUrl: photos.length ? '/shoot/' + slug + '/download?ids=' + encodeURIComponent(photos.map(function(p) { return p.id; }).join(',')) : null,
  });
});

router.post('/shoots/:slug/collections/:id/delete', requireAuth, async (req, res) => {
  var { slug, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug) || !shoots.getCollection(slug, id)) return res.redirect('/admin/shoots');
  try {
    await shoots.deleteCollection(slug, id);
    res.redirect('/admin/shoots/' + slug + '/edit#collections');
  } catch (e) {
    console.error('[collections] delete error:', e.message);
    res.redirect('/admin/shoots/' + slug + '/edit?error=' + encodeURIComponent('Не удалось удалить подборку: ' + e.message) + '#collections');
  }
});

// "Статистика" tabs of the shoot and series edit pages — an HTML fragment loaded on first open of the tab
// (photo_views queries take a moment, the rest of the page shouldn't wait for them). The shared template is
// views/photo/admin/_content-stats.pug; cfg says what differs:
//   { kind: 'shoot'|'series', spec (lib/photo-shoot-stats), photos, heatGroup, heatKey, pageCounter:[type,id],
//     frameCounterType, unit (heat unit for Instagram clicks), v (template labels/links), actions(ctx) → tiles }
function statsDays(req) {
  var d = parseInt(req.query.days);
  return [7, 30, 90].indexOf(d) !== -1 ? d : 30;
}

async function renderContentStats(req, res, cfg) {
  var days = statsDays(req);
  try {
    var [events, pageCounters, frameCounters, comments, heatAll, activity] = await Promise.all([
      shootStats.loadSpecEvents(fb, process.env.PHOTO_ENV || 'dev', cfg.spec, days),
      photoStats.getStatsByType(cfg.pageCounter[0]).catch(function() { return {}; }),
      photoStats.getStatsByType(cfg.frameCounterType).catch(function() { return {}; }),
      photoComments.getAllComments(500).catch(function() { return []; }),
      getHeatCached().catch(function(e) { console.error('[stats] heat:', e.message); return null; }),
      getActivityCached().catch(function() { return null; }),
    ]);
    var group = heatAll ? heatAll[cfg.heatGroup] : null;
    var heat = null;
    if (group) {
      var place = shootHeat.rankOf(group, cfg.heatKey);
      heat = Object.assign({}, shootHeat.of(group, cfg.heatKey), { rank: place.rank, rankOf: place.of }); // copy: keep the cache clean
    }
    var photosById = {};
    cfg.photos.forEach(function(p) { photosById[p.id] = p; });
    // Instagram clicks from this page or its frames — only the cached 4 weeks of activity hold them
    var igClicks = activity ? activity.views.filter(function(v) {
      if (v.entityType !== 'instagram') return false;
      var u = shootHeat.unitOfPath(v.entityId);
      return u && u.unit === cfg.unit;
    }).length : 0;
    var ctx = {
      s: shootStats.summarize(events, { days: days, prefix: cfg.spec.prefix, pageType: cfg.spec.pageType }),
      comments: comments.filter(function(c) { return !c.hidden && String(c.photoId).indexOf(cfg.commentPrefix) === 0; }).length,
      igClicks: igClicks,
    };
    res.render('photo/admin/_content-stats', {
      days: days, heat: heat, s: ctx.s, photosById: photosById,
      allTime: {
        page: pageCounters[cfg.pageCounter[1]] || 0,
        photos: cfg.photos.reduce(function(n, p) { return n + (frameCounters[cfg.spec.prefix + p.id] || 0); }, 0),
      },
      v: Object.assign({ kind: cfg.kind, pageType: cfg.spec.pageType, pageId: cfg.spec.pageId, frameType: cfg.spec.frameType, framePrefix: cfg.spec.prefix }, cfg.v, { actions: cfg.actions(ctx) }),
    });
  } catch (e) {
    console.error('[' + cfg.kind + '] stats error:', e.message);
    res.status(500).send('<p class="admin-notice admin-notice--error">Ошибка загрузки статистики: ' + String(e.message).replace(/</g, '&lt;') + '</p>');
  }
}

router.get('/shoots/:slug/stats', requireAuth, async (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.status(400).end();
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.status(404).end();
  var photos = shoot.photos || [];
  var downloads = photoDownloads.stats(slug);
  await renderContentStats(req, res, {
    kind: 'shoot',
    spec: shootStats.shootSpec(slug, photos.map(function(p) { return p.id; })),
    photos: photos, heatGroup: 'shoots', heatKey: slug, unit: 'shoot:' + slug,
    pageCounter: ['shoot', slug], frameCounterType: 'shoot-photo', commentPrefix: 'shoot_' + slug + '_',
    v: { kindPlural: 'съёмок', pageLabel: 'страница съёмки', frameEditBase: '/admin/shoots/' + slug + '/photos/',
         actionsHint: 'Скачивания, подборки, отметки и комментарии — за всё время; переходы в Instagram — за 4 недели.' },
    actions: function(ctx) {
      return [
        { count: downloads.zip, label: 'скачали архив целиком' },
        { count: downloads.sel, label: 'скачали архив подборки' },
        { count: downloads.ig, label: 'скачали JPG «для Instagram»' },
        { count: (shoot.collections || []).length, label: 'подборок клиента' },
        { count: photos.reduce(function(n, p) { return n + (p.annotations || []).filter(function(a) { return a.source === 'client'; }).length; }, 0), label: 'отметок на фото' },
        { count: ctx.comments, label: 'комментариев' },
        { count: ctx.igClicks, label: 'переходов в Instagram' },
      ];
    },
  });
});

router.get('/:country/:series/stats', requireAuth, async (req, res, next) => {
  var { country, series: seriesKey } = req.params;
  if (country === 'shoots') return next('route');
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey)) return res.status(400).end();
  var data = getData();
  var series = data[country] && data[country].series[seriesKey];
  if (!series) return res.status(404).end();
  var photos = series.photos || [];
  var key = country + '/' + seriesKey;
  await renderContentStats(req, res, {
    kind: 'series',
    spec: shootStats.seriesSpec(country, seriesKey, photos.map(function(p) { return p.id; })),
    photos: photos, heatGroup: 'series', heatKey: key, unit: 'series:' + key,
    pageCounter: ['series', key], frameCounterType: 'photo', commentPrefix: country + '_' + seriesKey + '_',
    v: { kindPlural: 'серий', pageLabel: 'страница серии', frameEditBase: '/admin/' + key + '/',
         actionsHint: 'Заявки и отзывы — за выбранный период; комментарии — за всё время; переходы в Instagram — за 4 недели.' },
    actions: function(ctx) {
      return [
        { count: ctx.s.actions.inquiry, label: 'заявок на печать / лицензию' },
        { count: ctx.s.actions.review, label: 'отзывов' },
        { count: ctx.comments, label: 'комментариев' },
        { count: ctx.igClicks, label: 'переходов в Instagram' },
      ];
    },
  });
});

// Manual "announce this shoot to subscribers" button — deliberately not automatic
// on shoot creation, since at that point there's usually no photos/cover/password
// decided yet. Admin clicks it once the shoot is actually ready to show.
router.post('/shoots/:slug/notify-subscribers', requireAuth, async (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.status(400).json({ ok: false, error: 'Bad slug' });
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.status(404).json({ ok: false, error: 'Not found' });
  if (!shoot.public) return res.status(400).json({ ok: false, error: 'Съёмка не публична — сделайте её публичной, чтобы оповестить подписчиков' });
  if (!shoot.photos.length) return res.status(400).json({ ok: false, error: 'В съёмке нет фото' });
  try {
    var [emailResult, tgResult] = await Promise.all([
      mailer.sendShootNotification(shoot, slug),
      tgNotifier.notifyShoot(shoot, slug),
    ]);
    await shoots.saveShoot(slug, { notifiedAt: new Date().toISOString() });
    res.json({ ok: true, emailSent: emailResult.sent, tgSent: tgResult.sent });
  } catch (e) {
    console.error('[shoots] notify-subscribers error:', e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Copyright / usage check scoped to a single shoot
router.post('/shoots/:slug/copyright/run', requireAuth, (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.status(400).json({ started: false });
  if (!shoots.getShoot(slug)) return res.status(404).json({ started: false });
  var started = copyrightCheck.run(fb, getData(), process.env.PHOTO_ENV || 'dev', shoots.getData(), { shootSlug: slug });
  res.json({ started });
});

router.post('/shoots/:slug/edit', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.redirect('/admin/shoots');
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.redirect('/admin/shoots');
  var { label, desc, label_en, desc_en, seoPrompt, password, public: isPublic, showFaces, hideUnnamedFaces, showCuratorSelection, offerSelection, showInstagramCard, relatedShoots } = req.body;
  if (!label || !label.trim()) return res.redirect('/admin/shoots/' + slug + '/edit');
  var knownSlugs = Object.keys(shoots.getData());
  var relatedList = Array.isArray(relatedShoots) ? relatedShoots : (relatedShoots ? [relatedShoots] : []);
  relatedList = relatedList.filter(function(s) { return s && s !== slug && knownSlugs.indexOf(s) !== -1; });
  var mapLatRaw = parseFloat(req.body.mapLat);
  var mapLngRaw = parseFloat(req.body.mapLng);
  var mapCenter = (!isNaN(mapLatRaw) && !isNaN(mapLngRaw) && Math.abs(mapLatRaw) <= 90 && Math.abs(mapLngRaw) <= 180)
    ? { lat: mapLatRaw, lng: mapLngRaw }
    : null;
  var knownPhotoIds = shoot.photos.map(function(p) { return p.id; });
  var ogPhotoId = (req.body.ogPhotoId && knownPhotoIds.indexOf(req.body.ogPhotoId) !== -1) ? req.body.ogPhotoId : null;
  var heroPhotoId = (req.body.heroPhotoId && knownPhotoIds.indexOf(req.body.heroPhotoId) !== -1) ? req.body.heroPhotoId : null;
  var knownTags = getTags();
  var rawTags = req.body.tags ? (Array.isArray(req.body.tags) ? req.body.tags : [req.body.tags]) : [];
  try {
    var downloadWatchers = await downloadWatchersLib.resolve(fb, downloadWatchersLib.parseNicks(req.body.downloadWatchers), shoot.downloadWatchers);
    await shoots.saveShoot(slug, {
      downloadWatchers: downloadWatchers,
      tags: rawTags.filter(function(t) { return knownTags[t]; }),
      label: label.trim(),
      label_en: (label_en || '').trim(),
      desc: (desc || '').trim(),
      desc_en: (desc_en || '').trim(),
      seoPrompt: (seoPrompt || '').trim(),
      password: (password || '').trim(),
      public: !!isPublic,
      showFaces: !!showFaces,
      hideUnnamedFaces: !!hideUnnamedFaces,
      showCuratorSelection: !!showCuratorSelection,
      offerSelection: !!offerSelection,
      showInstagramCard: !!showInstagramCard,
      mapCenter: mapCenter,
      ogPhotoId: ogPhotoId,
      heroPhotoId: heroPhotoId,
    });
    await shoots.setRelatedShoots(slug, relatedList);
    res.redirect('/admin/shoots/' + slug + '/edit');
  } catch (e) {
    console.error('[shoots] save error:', e);
    res.redirect('/admin/shoots/' + slug + '/edit?error=' + encodeURIComponent(e.message));
  }
});

router.post('/shoots/:slug/upload', requireAuth, upload.single('photo'), async (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.redirect('/admin/shoots');
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.redirect('/admin/shoots');
  if (!req.file) return res.redirect('/admin/shoots/' + slug + '/edit#photos');

  var { title, date, desc } = req.body;
  var shootType = ['copter', 'camera', 'mobile'].includes(req.body.type) ? req.body.type : 'camera';
  var isPanorama = !!req.body.panorama;
  var shootCoords = null;
  var shootShotAt = null;
  try {
    var shootExif = await exifr.parse(req.file.buffer, { gps: true, pick: ['DateTimeOriginal', 'CreateDate'] });
    if (shootExif) {
      if (shootExif.latitude != null) shootCoords = { lat: shootExif.latitude, lng: shootExif.longitude };
      var shootExifDate = shootExif.DateTimeOriginal || shootExif.CreateDate;
      if (shootExifDate instanceof Date && !isNaN(shootExifDate)) shootShotAt = shootExifDate.toISOString();
    }
  } catch (e) {}

  try {
    var baseName = path.basename(req.file.originalname, path.extname(req.file.originalname));
    var existingIds = shoot.photos.map(function(p) { return p.id; });
    var id = uniqueId(slugify((title && title.trim()) || baseName), existingIds);

    var [buf400, buf800, buf2400, bufInstagram, colorFamilies, imgMeta] = await Promise.all([
      sharp(req.file.buffer).resize({ width: 400, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
      sharp(req.file.buffer).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 85 }).toBuffer(),
      sharp(req.file.buffer).resize({ width: 2400, withoutEnlargement: true }).webp({ quality: 90 }).toBuffer(),
      sharp(req.file.buffer).resize({ width: 2400, withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer(),
      extractColorFamilies(req.file.buffer),
      sharp(req.file.buffer).metadata(),
    ]);

    var p400  = 'shoots/' + slug + '/' + id + '-400.webp';
    var p800  = 'shoots/' + slug + '/' + id + '-800.webp';
    var p2400 = 'shoots/' + slug + '/' + id + '-2400.webp';
    var pInstagram = 'shoots/' + slug + '/' + id + '-instagram.jpg';
    var pPano = 'shoots/' + slug + '/' + id + '-orig.webp';

    await Promise.all([
      bucket.file(p400).save(buf400, storageCache.saveOptions('image/webp')).then(function() { return bucket.file(p400).makePublic(); }),
      bucket.file(p800).save(buf800, storageCache.saveOptions('image/webp')).then(function() { return bucket.file(p800).makePublic(); }),
      bucket.file(p2400).save(buf2400, storageCache.saveOptions('image/webp')).then(function() { return bucket.file(p2400).makePublic(); }),
      bucket.file(pInstagram).save(bufInstagram, storageCache.saveOptions('image/jpeg')).then(function() { return bucket.file(pInstagram).makePublic(); }),
      isPanorama ? savePanoAsset(req.file.buffer, pPano) : Promise.resolve(),
    ]);

    var base = 'https://storage.googleapis.com/' + process.env.PHOTO_BUCKET;
    var uploadV = Date.now().toString(36);
    var photoEntry = {
      id,
      title: (title && title.trim()) || baseName,
      date: date || '',
      desc: desc || '',
      type: shootType,
      createdAt: new Date().toISOString().slice(0, 10),
      width: imgMeta.width,
      height: imgMeta.height,
      // ?v=: the id can repeat after a delete + re-upload, and the files are cached for a year
      urls: {
        thumb:     storageCache.versioned(base + '/' + p400, uploadV),
        preview:   storageCache.versioned(base + '/' + p800, uploadV),
        full:      storageCache.versioned(base + '/' + p2400, uploadV),
        instagram: storageCache.versioned(base + '/' + pInstagram, uploadV),
      },
    };
    if (isPanorama) {
      photoEntry.panorama = true;
      photoEntry.urls.pano = storageCache.versioned(base + '/' + pPano, uploadV);
    }
    if (colorFamilies.length) photoEntry.colorFamilies = colorFamilies;
    if (shootCoords) photoEntry.coords = shootCoords;
    if (shootShotAt) photoEntry.shotAt = shootShotAt;

    await shoots.addPhoto(slug, photoEntry);
    indexNowSubmit('https://photo.dimazvali.com/shoot/' + slug);
    googleIndexingSubmit('https://photo.dimazvali.com/shoot/' + slug);

    // Index faces, then auto-generate SEO desc+keywords (fire-and-forget, faces first so names are known)
    (async function() {
      try {
        var faces = await photoPeople.indexAndMatchFaces(buf800);
        await shoots.updatePhotoFaces(slug, photoEntry.id, faces);
        var knownPeople = photoPeople.resolvePhotoPeopleNames({ faces: faces });

        var { generatePhotoSeo, shootSeoOptions } = require('../lib/photo-seo');
        var previousCaptions = shoot.photos
          .filter(function(p) { return p.seo_desc; })
          .slice(-6)
          .map(function(p) { return p.seo_desc; });
        var result = await generatePhotoSeo(photoEntry, shootSeoOptions(shoot, photoEntry, {
          previousCaptions: previousCaptions,
          knownPeople: knownPeople,
        }));
        await shoots.updatePhotoSeo(slug, photoEntry.id, result.desc, result.keywords, result.descEn, result.keywordsEn, result.title, result.titleEn);
      } catch (e) {
        console.error('[auto-faces+seo]', e.message);
      }
    }());

    res.redirect('/admin/shoots/' + slug + '/edit#photos');
  } catch (err) {
    console.error('[shoots] upload error:', err);
    res.status(500).send('Ошибка при загрузке: ' + err.message);
  }
});

router.get('/shoots/:slug/photos/:id/edit', requireAuth, async (req, res) => {
  var { slug, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9-]+$/.test(id)) return res.redirect('/admin/shoots');
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.redirect('/admin/shoots');
  var photo = shoot.photos.find(function(p) { return p.id === id; });
  if (!photo) return res.redirect('/admin/shoots/' + slug + '/edit');
  var viewStats = await photoStats.getStatsByType('shoot-photo').catch(function() { return {}; });
  // this photo's faces + which shoot-level group each currently falls into (for the per-face override form)
  var groupByFaceId = {};
  photoPeople.groupShootFaces(slug, shoot, { includeHidden: true }).forEach(function(g) {
    var photoIds = {};
    g.faces.forEach(function(f) { photoIds[f.photoId] = true; });
    g.faces.forEach(function(f) { groupByFaceId[f.faceId] = { name: g.name, photoCount: Object.keys(photoIds).length }; });
  });
  var photoFaces = (photo.faces || []).map(function(f) {
    return Object.assign({}, f, { avatarStyle: photoPeople.faceAvatarStyle(photo, f.boundingBox), group: groupByFaceId[f.faceId] || null });
  });
  var viewId = slug + '/' + id;
  var fstats = await frameStats('shoot-photo', viewId, 'shoot:' + viewId, 'shoot_' + slug + '_' + id, viewStats[viewId]);
  res.render('photo/admin/shoot-photo-edit', {
    frameStats: fstats,
    statsUrl: '/admin/stats/entity?type=shoot-photo&id=' + encodeURIComponent(viewId),
    title: photo.title + ' — AERO Admin',
    slug,
    shootLabel: shoot.label,
    photo,
    photoFaces,
    people: Object.values(photoPeople.getPeopleData()).sort(function(a, b) { return (a.name || '').localeCompare(b.name || '', 'ru'); }),
    photoViews: viewStats[slug + '/' + id] || 0,
    colorFamilies: COLOR_FAMILIES,
    photoColors: getPhotoColorFamilies(photo),
    shootMapCenter: shoot.mapCenter || null,
  });
});

router.post('/shoots/:slug/photos/:id/edit', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var { slug, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9-]+$/.test(id)) return res.redirect('/admin/shoots');
  if (!shoots.getShoot(slug)) return res.redirect('/admin/shoots');
  var { title, date, desc, title_en, desc_en } = req.body;
  var photoType = req.body.type;
  var seoDesc = (req.body.seo_desc || '').trim();
  var seoKeywords = (req.body.seo_keywords || '').trim();
  var seoDescEn = (req.body.seo_desc_en || '').trim();
  var seoKeywordsEn = (req.body.seo_keywords_en || '').trim();
  if (!title || !title.trim()) return res.redirect('/admin/shoots/' + slug + '/photos/' + id + '/edit');
  var latRaw = parseFloat(req.body.lat);
  var lngRaw = parseFloat(req.body.lng);
  var coords = (!isNaN(latRaw) && !isNaN(lngRaw) && Math.abs(latRaw) <= 90 && Math.abs(lngRaw) <= 180)
    ? { lat: latRaw, lng: lngRaw }
    : null;
  var rawColors = req.body.colorFamilies ? (Array.isArray(req.body.colorFamilies) ? req.body.colorFamilies : [req.body.colorFamilies]) : [];
  var colorFamilies = rawColors.filter(function(c) { return COLOR_FAMILIES[c]; });
  var titleTrim = title.trim();
  var descTrim = (desc || '').trim();
  var titleEnTrim = (title_en || '').trim();
  var descEnTrim = (desc_en || '').trim();
  try {
    if (!titleEnTrim || (descTrim && !descEnTrim)) {
      try {
        var { translateTitleDesc } = require('../lib/photo-seo');
        var translated = await translateTitleDesc({
          title: !titleEnTrim ? titleTrim : null,
          desc: (descTrim && !descEnTrim) ? descTrim : null,
        });
        if (translated.title) titleEnTrim = translated.title;
        if (translated.desc) descEnTrim = translated.desc;
      } catch (e) {
        console.error('[shoots] auto-translate error:', e.message);
      }
    }
    await shoots.updatePhoto(slug, id, {
      title: titleTrim,
      title_en: titleEnTrim,
      date: (date || '').trim(),
      desc: descTrim,
      desc_en: descEnTrim,
      type: photoType,
      panorama: !!req.body.panorama,
      curatorPick: !!req.body.curatorPick,
      coords: coords,
      colorFamilies: colorFamilies,
    });
    await shoots.updatePhotoSeo(slug, id, seoDesc, seoKeywords, seoDescEn, seoKeywordsEn,
      (req.body.seo_title || '').trim(), (req.body.seo_title_en || '').trim());
  } catch (e) {
    console.error('[shoots] update photo error:', e);
  }
  res.redirect('/admin/shoots/' + slug + '/edit#photos');
});

// POST /admin/shoots/:slug/photos/:id/replace-file — swap the source image, keep id/title/desc/SEO/annotations
router.post('/shoots/:slug/photos/:id/replace-file', requireAuth, upload.single('photo'), async (req, res) => {
  var { slug, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9-]+$/.test(id)) return res.redirect('/admin/shoots');
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.redirect('/admin/shoots');
  var photo = shoot.photos.find(function(p) { return p.id === id; });
  if (!photo) return res.redirect('/admin/shoots/' + slug + '/edit');
  if (!req.file) return res.redirect('/admin/shoots/' + slug + '/photos/' + id + '/edit');

  try {
    var [buf400, buf800, buf2400, bufInstagram, colorFamilies, imgMeta] = await Promise.all([
      sharp(req.file.buffer).resize({ width: 400, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
      sharp(req.file.buffer).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 85 }).toBuffer(),
      sharp(req.file.buffer).resize({ width: 2400, withoutEnlargement: true }).webp({ quality: 90 }).toBuffer(),
      sharp(req.file.buffer).resize({ width: 2400, withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer(),
      extractColorFamilies(req.file.buffer),
      sharp(req.file.buffer).metadata(),
    ]);

    var p400  = 'shoots/' + slug + '/' + id + '-400.webp';
    var p800  = 'shoots/' + slug + '/' + id + '-800.webp';
    var p2400 = 'shoots/' + slug + '/' + id + '-2400.webp';
    var pInstagram = 'shoots/' + slug + '/' + id + '-instagram.jpg';
    var pPano = 'shoots/' + slug + '/' + id + '-orig.webp';

    await Promise.all([
      bucket.file(p400).save(buf400, storageCache.saveOptions('image/webp')).then(function() { return bucket.file(p400).makePublic(); }),
      bucket.file(p800).save(buf800, storageCache.saveOptions('image/webp')).then(function() { return bucket.file(p800).makePublic(); }),
      bucket.file(p2400).save(buf2400, storageCache.saveOptions('image/webp')).then(function() { return bucket.file(p2400).makePublic(); }),
      bucket.file(pInstagram).save(bufInstagram, storageCache.saveOptions('image/jpeg')).then(function() { return bucket.file(pInstagram).makePublic(); }),
      photo.panorama ? savePanoAsset(req.file.buffer, pPano) : Promise.resolve(),
    ]);

    // Same paths as before, overwritten: ?v= makes browsers drop their (year-long) cached copy.
    var base = 'https://storage.googleapis.com/' + process.env.PHOTO_BUCKET;
    var v = Date.now().toString(36);
    var fields = {
      width: imgMeta.width,
      height: imgMeta.height,
      urls: Object.assign({}, photo.urls, {
        thumb: storageCache.versioned(base + '/' + p400, v),
        preview: storageCache.versioned(base + '/' + p800, v),
        full: storageCache.versioned(base + '/' + p2400, v),
        instagram: storageCache.versioned(base + '/' + pInstagram, v),
      }),
    };
    if (photo.panorama) fields.urls.pano = storageCache.versioned(base + '/' + pPano, v);
    if (colorFamilies.length) fields.colorFamilies = colorFamilies;

    await shoots.updatePhotoAssets(slug, id, fields);

    // Faces were detected against the old image content — re-run so bounding boxes match.
    try {
      var faces = await photoPeople.indexAndMatchFaces(buf800);
      await shoots.updatePhotoFaces(slug, id, faces);
    } catch (e) {
      console.error('[shoots replace-file] face reindex:', e.message);
    }
  } catch (err) {
    console.error('[shoots] replace-file error:', err);
    return res.status(500).send('Ошибка при замене файла: ' + err.message);
  }
  res.redirect('/admin/shoots/' + slug + '/photos/' + id + '/edit');
});

// Bulk "regenerate descriptions" for a whole shoot. Runs in the background, one photo at a
// time in shoot order, so each caption sees the freshly generated ones before it as context.
// In-memory progress per slug, polled by the edit page (lost on restart — just re-run).
var seoRegenJobs = {};

router.post('/shoots/:slug/seo/regenerate', requireAuth, (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.status(400).json({ started: false });
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.status(404).json({ started: false });
  if (seoRegenJobs[slug] && seoRegenJobs[slug].running) return res.json({ started: false });

  var photos = shoot.photos.slice();
  var job = seoRegenJobs[slug] = { running: true, done: 0, total: photos.length, errors: 0, finishedAt: null };
  res.json({ started: true });

  (async function() {
    var { generatePhotoSeo, shootSeoOptions } = require('../lib/photo-seo');
    var captions = [];
    for (var photo of photos) {
      try {
        var result = await generatePhotoSeo(photo, shootSeoOptions(shoot, photo, {
          previousCaptions: captions.slice(-6),
          knownPeople: photoPeople.resolvePhotoPeopleNames(photo),
        }));
        await shoots.updatePhotoSeo(slug, photo.id, result.desc, result.keywords, result.descEn, result.keywordsEn, result.title, result.titleEn);
        captions.push(result.desc);
      } catch (e) {
        job.errors++;
        console.error('[shoots seo regenerate] ' + slug + '/' + photo.id + ':', e.message);
        if (photo.seo_desc) captions.push(photo.seo_desc);
      }
      job.done++;
    }
    job.running = false;
    job.finishedAt = new Date().toISOString();
  }());
});

router.get('/shoots/:slug/seo/regenerate/status', requireAuth, (req, res) => {
  res.json(seoRegenJobs[req.params.slug] || { running: false, finishedAt: null });
});

// Bulk "regenerate faces" for a shoot, same background/polling shape as the SEO job above.
// Photos never indexed (no `faces` field) get detected from the 800px preview, as on upload;
// already-detected faces are kept (names stay) and only get fresh match lists + person links.
var faceRegenJobs = {};

router.post('/shoots/:slug/faces/regenerate', requireAuth, (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.status(400).json({ started: false });
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.status(404).json({ started: false });
  if (faceRegenJobs[slug] && faceRegenJobs[slug].running) return res.json({ started: false });

  var photos = shoot.photos.slice();
  var job = faceRegenJobs[slug] = { running: true, done: 0, total: photos.length, errors: 0, indexed: 0, finishedAt: null };
  res.json({ started: true });

  (async function() {
    for (var photo of photos) {
      try {
        var faces;
        if (!photo.faces) {
          var src = photo.urls && (photo.urls.preview || photo.urls.full);
          if (src) {
            var img = await axios.get(src, { responseType: 'arraybuffer', timeout: 20000 });
            faces = await photoPeople.indexAndMatchFaces(Buffer.from(img.data));
            job.indexed++;
          }
        } else if (photo.faces.length) {
          faces = await photoPeople.refreshFaceMatches(photo.faces);
        }
        if (faces) await shoots.updatePhotoFaces(slug, photo.id, faces);
      } catch (e) {
        job.errors++;
        console.error('[shoots faces regenerate] ' + slug + '/' + photo.id + ':', e.message);
      }
      job.done++;
    }
    job.groups = photoPeople.groupShootFaces(slug, shoot).length;
    job.running = false;
    job.finishedAt = new Date().toISOString();
  }());
});

router.get('/shoots/:slug/faces/regenerate/status', requireAuth, (req, res) => {
  res.json(faceRegenJobs[req.params.slug] || { running: false, finishedAt: null });
});

// Names a whole face group from the shoot's faces widget: either a new person (`name`) or an
// existing one (`personId`); every face of the group gets linked, so the group stays together.
router.post('/shoots/:slug/faces/assign', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var { slug } = req.params;
  // the /admin/people board names groups through here too and wants to come back there
  var back = req.body.back === 'people' ? '/admin/people' + (/^\d+$/.test(req.body.page || '') ? '?page=' + req.body.page : '') : '/admin/shoots/' + slug + '/edit#faces';
  var shoot = /^[a-z0-9-]+$/.test(slug) && shoots.getShoot(slug);
  if (!shoot) return res.redirect('/admin/shoots');
  var group = findFaceGroup(slug, shoot, req.body.groupKey);
  var name = (req.body.name || '').trim();
  var personId = req.body.personId || '';
  if (!group || (!name && !personId)) return res.redirect(back);
  try {
    var groupPersonId = group.key.indexOf('person:') === 0 ? group.key.slice(7) : null;
    if (groupPersonId && name && !personId) {
      // an unnamed person (made by drag-and-drop grouping) just gets its name
      await photoPeople.renamePerson(groupPersonId, name);
      return res.redirect(back);
    }
    if (groupPersonId && personId) {
      await mergePersonEverywhere(groupPersonId, personId);
      return res.redirect(back);
    }
    if (!personId) personId = (await photoPeople.createPerson(name, group.faces[0].faceId)).id;
    for (var f of group.faces) await photoPeople.linkFaceToPerson(personId, f.faceId);
    await updateGroupFaces(slug, shoot, group, { personId: personId, manual: true });
  } catch (e) {
    console.error('[shoots faces assign]', e);
    return res.redirect('/admin/shoots/' + slug + '/edit?error=' + encodeURIComponent(e.message));
  }
  res.redirect(back);
});

// Shows/hides a whole face group in the public "find yourself" widget (random passers-by).
// Stored per face (`hidden`), so it survives regrouping.
router.post('/shoots/:slug/faces/visibility', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var { slug } = req.params;
  var shoot = /^[a-z0-9-]+$/.test(slug) && shoots.getShoot(slug);
  if (!shoot) return res.redirect('/admin/shoots');
  var group = findFaceGroup(slug, shoot, req.body.groupKey);
  if (group) {
    try {
      await updateGroupFaces(slug, shoot, group, { hidden: req.body.hidden === '1' });
    } catch (e) {
      console.error('[shoots faces visibility]', e);
    }
  }
  res.redirect('/admin/shoots/' + slug + '/edit#faces');
});

// Per-photo override for one face (fixing false matches):
//   person — tie to an existing person; new — to a new person `name`; detach — "nobody from the other
//   groups" (own group, never auto-linked); auto — back to automatic matching; hide / show — public widget;
//   delete — false detection, removed from the photo, the person and the Rekognition collection.
router.post('/shoots/:slug/photos/:id/faces/:faceId/set', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var { slug, id, faceId } = req.params;
  var back = '/admin/shoots/' + slug + '/photos/' + id + '/edit#faces';
  var shoot = /^[a-z0-9-]+$/.test(slug) && shoots.getShoot(slug);
  var photo = shoot && shoot.photos.find(function(p) { return p.id === id; });
  var face = photo && (photo.faces || []).find(function(f) { return f.faceId === faceId; });
  if (!face) return res.redirect('/admin/shoots');
  var action = req.body.action;
  try {
    var fields;
    if (action === 'person' || action === 'new') {
      var personId = action === 'person' ? req.body.personId : null;
      if (action === 'new') {
        var name = (req.body.name || '').trim();
        if (!name) return res.redirect(back);
        await photoPeople.unlinkFace(faceId);
        personId = (await photoPeople.createPerson(name, faceId)).id;
      } else {
        if (!personId || !photoPeople.getPeopleData()[personId]) return res.redirect(back);
        await photoPeople.unlinkFace(faceId);
        await photoPeople.linkFaceToPerson(personId, faceId);
      }
      fields = { personId: personId, manual: true };
    } else if (action === 'detach') {
      await photoPeople.unlinkFace(faceId);
      fields = { personId: null, manual: true };
    } else if (action === 'auto') {
      await photoPeople.unlinkFace(faceId);
      var refreshed = (await photoPeople.refreshFaceMatches([Object.assign({}, face, { personId: null, manual: false })]))[0];
      fields = { personId: refreshed.personId || null, manual: false, matchedFaceId: refreshed.matchedFaceId, matchedFaceIds: refreshed.matchedFaceIds };
    } else if (action === 'hide' || action === 'show') {
      fields = { hidden: action === 'hide' };
    } else if (action === 'delete') {
      // false detection (not a face / not worth keeping): gone from the photo, the person and Rekognition
      await photoPeople.unlinkFace(faceId);
      await photoPeople.deleteFaceFromCollection(faceId).catch(function(e) { console.error('[faces] delete from collection', e.message); });
      await shoots.updatePhotoFaces(slug, id, photo.faces.filter(function(f) { return f.faceId !== faceId; }));
      return res.redirect(back);
    } else {
      return res.redirect(back);
    }
    var faces = photo.faces.map(function(f) { return f.faceId === faceId ? Object.assign({}, f, fields) : f; });
    await shoots.updatePhotoFaces(slug, id, faces);
  } catch (e) {
    console.error('[shoot photo face set]', e);
  }
  res.redirect(back);
});

// Hand-marks a face the detector missed: box drawn on the photo edit page (fractions of the photo),
// optionally tied to a person (existing `personId` or new `name`). See photoPeople.addManualFace.
router.post('/shoots/:slug/photos/:id/faces/add', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var { slug, id } = req.params;
  var back = '/admin/shoots/' + slug + '/photos/' + id + '/edit#faces';
  var shoot = /^[a-z0-9-]+$/.test(slug) && shoots.getShoot(slug);
  var photo = shoot && shoot.photos.find(function(p) { return p.id === id; });
  if (!photo) return res.redirect('/admin/shoots');
  var box = { Left: parseFloat(req.body.left), Top: parseFloat(req.body.top), Width: parseFloat(req.body.width), Height: parseFloat(req.body.height) };
  var valid = [box.Left, box.Top, box.Width, box.Height].every(function(v) { return !isNaN(v) && v >= 0 && v <= 1; })
    && box.Width > 0.005 && box.Height > 0.005 && box.Left + box.Width <= 1.001 && box.Top + box.Height <= 1.001;
  if (!valid) return res.redirect(back);
  try {
    var src = photo.urls && (photo.urls.full || photo.urls.preview);
    var img = await axios.get(src, { responseType: 'arraybuffer', timeout: 30000 });
    var added = await photoPeople.addManualFace(Buffer.from(img.data), box);
    var face = { faceId: added.faceId, boundingBox: box };

    var name = (req.body.name || '').trim();
    var personId = req.body.personId && photoPeople.getPeopleData()[req.body.personId] ? req.body.personId : null;
    if (name) personId = (await photoPeople.createPerson(name, face.faceId)).id;
    else if (personId) await photoPeople.linkFaceToPerson(personId, face.faceId);

    if (personId) Object.assign(face, { personId: personId, manual: true });
    else if (added.detected) face = (await photoPeople.refreshFaceMatches([face]))[0]; // groups/links like any detected face
    else face.manual = true; // not recognisable as a face → stands on its own
    await shoots.updatePhotoFaces(slug, id, (photo.faces || []).concat([face]));
  } catch (e) {
    console.error('[shoot photo face add]', e);
    return res.redirect('/admin/shoots/' + slug + '/photos/' + id + '/edit?error=' + encodeURIComponent(e.message) + '#faces');
  }
  res.redirect(back);
});

// ── Drag-and-drop grouping on the shoot edit page (JSON; the page reloads after each change) ──
// An anonymous group becomes a person without a name on its first merge, so the grouping sticks
// (anon groups are only derived from Rekognition matches and would fall apart again).

// Person id for a group, creating an unnamed person for an anonymous group.
async function groupToPerson(slug, shoot, group) {
  if (group.key.indexOf('person:') === 0) return group.key.slice(7);
  var personId = (await photoPeople.createPerson('', group.faces[0].faceId)).id;
  for (var f of group.faces) await photoPeople.linkFaceToPerson(personId, f.faceId);
  await updateGroupFaces(slug, shoot, group, { personId: personId, manual: true });
  return personId;
}

// Merges two people across ALL shoots (a person's faces can sit in several shoots).
async function mergePersonEverywhere(fromId, toId) {
  if (fromId === toId) return;
  await photoPeople.mergePeople(fromId, toId);
  var all = shoots.getData();
  for (var s of Object.keys(all)) {
    for (var p of all[s].photos) {
      if (!(p.faces || []).some(function(f) { return f.personId === fromId; })) continue;
      await shoots.updatePhotoFaces(s, p.id, p.faces.map(function(f) { return f.personId === fromId ? Object.assign({}, f, { personId: toId }) : f; }));
    }
  }
}

// A board tile is { key, slug }: 'person:<id>' (global — slug ignored) or an anonymous group key
// ('anon:<faceId>') that only means something inside shoot `slug`.
function resolveBoardGroup(ref) {
  if (!ref || typeof ref.key !== 'string') return null;
  if (ref.key.indexOf('person:') === 0) {
    return photoPeople.getPeopleData()[ref.key.slice(7)] ? { personId: ref.key.slice(7) } : null;
  }
  var shoot = /^[a-z0-9-]+$/.test(ref.slug || '') && shoots.getShoot(ref.slug);
  var group = shoot && findFaceGroup(ref.slug, shoot, ref.key);
  return group ? { slug: ref.slug, shoot: shoot, group: group } : null;
}

async function boardGroupToPerson(g) {
  return g.personId || groupToPerson(g.slug, g.shoot, g.group);
}

// Drop group `from` onto group `to` → one person (shoot page and people page boards).
router.post('/faces/merge', requireAuth, express.json(), async (req, res) => {
  var from = resolveBoardGroup(req.body.from), to = resolveBoardGroup(req.body.to);
  if (!from || !to) return res.status(400).json({ ok: false, error: 'Группа не найдена — обновите страницу' });
  if (from.personId && from.personId === to.personId) return res.json({ ok: true });
  try {
    var toId = await boardGroupToPerson(to);
    if (from.personId) {
      await mergePersonEverywhere(from.personId, toId);
    } else {
      for (var f of from.group.faces) await photoPeople.linkFaceToPerson(toId, f.faceId);
      await updateGroupFaces(from.slug, from.shoot, from.group, { personId: toId, manual: true });
    }
    res.json({ ok: true });
  } catch (e) {
    console.error('[faces merge]', e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Drag one face onto a group (`to` = { key, slug }) or onto "new group" (`to` = 'new').
router.post('/faces/move', requireAuth, express.json(), async (req, res) => {
  var faceId = req.body.faceId;
  var all = shoots.getData(), slug = null, photo = null;
  Object.keys(all).some(function(s) {
    photo = all[s].photos.find(function(p) { return (p.faces || []).some(function(f) { return f.faceId === faceId; }); });
    if (photo) slug = s;
    return !!photo;
  });
  if (!photo) return res.status(400).json({ ok: false, error: 'Лицо не найдено — обновите страницу' });
  try {
    var personId;
    if (req.body.to === 'new') {
      await photoPeople.unlinkFace(faceId);
      personId = (await photoPeople.createPerson('', faceId)).id;
    } else {
      var to = resolveBoardGroup(req.body.to);
      if (!to) return res.status(400).json({ ok: false, error: 'Группа не найдена — обновите страницу' });
      await photoPeople.unlinkFace(faceId);
      personId = await boardGroupToPerson(to);
      await photoPeople.linkFaceToPerson(personId, faceId);
    }
    var fresh = shoots.getShoot(slug).photos.find(function(p) { return p.id === photo.id; }); // may have been rewritten above
    await shoots.updatePhotoFaces(slug, photo.id, fresh.faces.map(function(f) {
      return f.faceId === faceId ? Object.assign({}, f, { personId: personId, manual: true }) : f;
    }));
    res.json({ ok: true });
  } catch (e) {
    console.error('[faces move]', e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

function findFaceGroup(slug, shoot, key) {
  return photoPeople.groupShootFaces(slug, shoot, { includeHidden: true }).find(function(g) { return g.key === key; });
}

// Applies the same field changes to every face of a group, one Firestore write per photo.
async function updateGroupFaces(slug, shoot, group, fields) {
  var byPhoto = {};
  group.faces.forEach(function(f) { (byPhoto[f.photoId] = byPhoto[f.photoId] || {})[f.faceId] = true; });
  for (var photoId of Object.keys(byPhoto)) {
    var photo = shoot.photos.find(function(p) { return p.id === photoId; });
    var faces = photo.faces.map(function(fc) { return byPhoto[photoId][fc.faceId] ? Object.assign({}, fc, fields) : fc; });
    await shoots.updatePhotoFaces(slug, photoId, faces);
  }
}

// POST /admin/shoots/:slug/photos/:id/generate-seo — AI SEO generation for a shoot photo
router.post('/shoots/:slug/photos/:id/generate-seo', requireAuth, express.json(), async (req, res) => {
  var { slug, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9-]+$/.test(id)) return res.status(400).json({ error: 'Invalid params' });
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.status(404).json({ error: 'Not found' });
  var photo = shoot.photos.find(function(p) { return p.id === id; });
  if (!photo) return res.status(404).json({ error: 'Not found' });

  try {
    var { generatePhotoSeo, shootSeoOptions } = require('../lib/photo-seo');
    var idx = shoot.photos.findIndex(function(p) { return p.id === id; });
    var previousCaptions = shoot.photos
      .slice(0, idx)
      .filter(function(p) { return p.seo_desc; })
      .slice(-6)
      .map(function(p) { return p.seo_desc; });
    var result = await generatePhotoSeo(photo, shootSeoOptions(shoot, photo, {
      previousCaptions: previousCaptions,
      knownPeople: photoPeople.resolvePhotoPeopleNames(photo),
    }));
    await shoots.updatePhotoSeo(slug, id, result.desc, result.keywords, result.descEn, result.keywordsEn, result.title, result.titleEn);
    res.json({ ok: true, desc: result.desc, keywords: result.keywords, descEn: result.descEn, keywordsEn: result.keywordsEn, title: result.title, titleEn: result.titleEn });
  } catch (err) {
    console.error('[shoots generate-seo]', err.message);
    res.status(500).json({ error: err.message });
  }
});

var ANON_PAGE_SIZE = 200; // unrecognised-face groups per page on /admin/people

// Every face across all shoots: faceId → { slug, photoId, thumb, boundingBox, avatarStyle }, plus the
// faces not tied to anyone yet.
function collectAllFaces() {
  var shootsData = shoots.getData();
  var pending = [];
  var facesByFaceId = {};
  Object.keys(shootsData).forEach(function(slug) {
    shootsData[slug].photos.forEach(function(photo) {
      (photo.faces || []).forEach(function(face) {
        var entry = { slug: slug, photoId: photo.id, thumb: photo.urls && photo.urls.preview, boundingBox: face.boundingBox, faceId: face.faceId, avatarStyle: photoPeople.faceAvatarStyle(photo, face.boundingBox) };
        facesByFaceId[face.faceId] = entry;
        if (!face.personId) pending.push(entry);
      });
    });
  });
  return { facesByFaceId: facesByFaceId, pending: pending };
}

function ruPlural(n, one, few, many) {
  var m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

router.get('/people', requireAuth, function(req, res) {
  var all = collectAllFaces();
  var shootsData = shoots.getData();
  function photoCount(faces) {
    var ids = {};
    faces.forEach(function(f) { ids[f.slug + '/' + f.photoId] = true; });
    return Object.keys(ids).length;
  }
  // People tiles: named first, then unnamed (made by drag-and-drop grouping); within each — most photos first
  var people = Object.values(photoPeople.getPeopleData()).map(function(p) {
    var faces = p.faceIds.map(function(fid) { return all.facesByFaceId[fid]; }).filter(Boolean);
    var shootSlugs = {};
    faces.forEach(function(f) { shootSlugs[f.slug] = true; });
    var n = photoCount(faces), sc = Object.keys(shootSlugs).length;
    return {
      id: p.id, key: 'person:' + p.id, name: p.name, tagKey: p.tagKey, faces: faces, photoCount: n,
      href: '/admin/people/' + p.id,
      subtitle: n + ' фото · ' + sc + ' ' + ruPlural(sc, 'съёмка', 'съёмки', 'съёмок') + (p.tagKey ? ' · #' + p.tagKey : ''),
    };
  }).filter(function(p) { return p.faces.length; }).sort(function(a, b) {
    return (!!b.name - !!a.name) || (b.photoCount - a.photoCount) || (a.name || '').localeCompare(b.name || '', 'ru');
  });
  // Unrecognised: anonymous groups of every shoot (they only exist within a shoot), biggest first
  var anon = [];
  Object.keys(shootsData).forEach(function(slug) {
    photoPeople.groupShootFaces(slug, shootsData[slug], { includeHidden: true }).forEach(function(g) {
      if (g.key.indexOf('person:') === 0) return;
      anon.push(Object.assign({}, g, { slug: slug, photoCount: photoCount(g.faces), subtitle: shootsData[slug].label + ' · ' + photoCount(g.faces) + ' фото' }));
    });
  });
  anon.sort(function(a, b) { return b.faces.length - a.faces.length; });
  var pageCount = Math.max(1, Math.ceil(anon.length / ANON_PAGE_SIZE));
  var page = Math.min(pageCount, Math.max(1, parseInt(req.query.page, 10) || 1));
  res.render('photo/admin/people', {
    title: 'Люди — AERO Admin',
    people: people,
    peopleForSelect: people.filter(function(p) { return p.name; }),
    anon: anon.slice((page - 1) * ANON_PAGE_SIZE, page * ANON_PAGE_SIZE),
    anonTotal: anon.length,
    page: page,
    pageCount: pageCount,
  });
});

router.post('/people/new', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var { slug, photoId, faceId, name } = req.body;
  if (!slug || !photoId || !faceId || !name || !name.trim()) return res.redirect('/admin/people');
  var shoot = shoots.getShoot(slug);
  var photo = shoot && shoot.photos.find(function(p) { return p.id === photoId; });
  if (!photo) return res.redirect('/admin/people');
  try {
    var person = await photoPeople.createPerson(name.trim(), faceId);
    var faces = (photo.faces || []).map(function(f) { return f.faceId === faceId ? Object.assign({}, f, { personId: person.id }) : f; });
    await shoots.updatePhotoFaces(slug, photoId, faces);
  } catch (e) {
    console.error('[people/new]', e);
  }
  res.redirect('/admin/people');
});

router.post('/people/link', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var { personId, slug, photoId, faceId } = req.body;
  if (!personId || !slug || !photoId || !faceId) return res.redirect('/admin/people');
  var shoot = shoots.getShoot(slug);
  var photo = shoot && shoot.photos.find(function(p) { return p.id === photoId; });
  if (!photo) return res.redirect('/admin/people');
  try {
    await photoPeople.linkFaceToPerson(personId, faceId);
    var faces = (photo.faces || []).map(function(f) { return f.faceId === faceId ? Object.assign({}, f, { personId: personId }) : f; });
    await shoots.updatePhotoFaces(slug, photoId, faces);
  } catch (e) {
    console.error('[people/link]', e);
  }
  res.redirect('/admin/people');
});

router.post('/people/:personId/rename', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var { personId } = req.params;
  var name = (req.body.name || '').trim();
  // the person page posts here too and wants to come back to itself
  var back = req.body.back === 'person' ? '/admin/people/' + encodeURIComponent(personId) : '/admin/people';
  if (!name) return res.redirect(back);
  try {
    await photoPeople.renamePerson(personId, name);
  } catch (e) {
    console.error('[people/rename]', e);
  }
  res.redirect(back);
});

// Person page: name, linked "person" tag, the shoots they appear in, all their faces.
router.get('/people/:personId', requireAuth, function(req, res) {
  var person = photoPeople.getPeopleData()[req.params.personId];
  if (!person) return res.redirect('/admin/people');
  var all = collectAllFaces();
  var faces = person.faceIds.map(function(fid) { return all.facesByFaceId[fid]; }).filter(Boolean);
  var shootsData = shoots.getData();
  var bySlug = {};
  faces.forEach(function(f) {
    if (!bySlug[f.slug]) bySlug[f.slug] = { slug: f.slug, label: shootsData[f.slug] ? shootsData[f.slug].label : f.slug, photoIds: {}, faces: [] };
    bySlug[f.slug].photoIds[f.photoId] = true;
    bySlug[f.slug].faces.push(f);
  });
  var personShoots = Object.values(bySlug).map(function(s) {
    return Object.assign(s, { photoCount: Object.keys(s.photoIds).length });
  }).sort(function(a, b) { return b.photoCount - a.photoCount; });
  var tags = getTags();
  var personTags = Object.keys(tags).filter(function(k) { return tags[k].type === 'person'; })
    .map(function(k) { return { key: k, label: tags[k].label }; })
    .sort(function(a, b) { return a.label.localeCompare(b.label, 'ru'); });
  res.render('photo/admin/person', {
    title: (person.name || 'Без имени') + ' — Люди — AERO Admin',
    person: person,
    faces: faces,
    personShoots: personShoots,
    personTags: personTags,
    linkedTag: person.tagKey && tags[person.tagKey] ? { key: person.tagKey, label: tags[person.tagKey].label } : null,
  });
});

router.post('/people/:personId/tag', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var { personId } = req.params;
  var tagKey = req.body.tagKey || null;
  var tags = getTags();
  if (tagKey && (!tags[tagKey] || tags[tagKey].type !== 'person')) tagKey = null;
  try {
    await photoPeople.setPersonTag(personId, tagKey);
  } catch (e) {
    console.error('[people/tag]', e);
  }
  res.redirect('/admin/people/' + encodeURIComponent(personId));
});

router.post('/shoots/:slug/photos/:id/faces/:faceId/unlink', requireAuth, async (req, res) => {
  var { slug, id, faceId } = req.params;
  var shoot = shoots.getShoot(slug);
  var photo = shoot && shoot.photos.find(function(p) { return p.id === id; });
  // ?back=<personId>: came from that person's page
  var back = req.query.back && photoPeople.getPeopleData()[req.query.back] ? '/admin/people/' + encodeURIComponent(req.query.back) : '/admin/people';
  if (!photo) return res.redirect(back);
  try {
    // manual: the matcher must not re-link it (it would, to the very person it was just removed from)
    await photoPeople.unlinkFace(faceId);
    var faces = (photo.faces || []).map(function(f) { return f.faceId === faceId ? Object.assign({}, f, { personId: null, manual: true }) : f; });
    await shoots.updatePhotoFaces(slug, id, faces);
  } catch (e) {
    console.error('[shoots faces unlink]', e);
  }
  res.redirect(back);
});

router.post('/shoots/:slug/photos/:id/publish', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var { slug, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9-]+$/.test(id)) return res.redirect('/admin/shoots');
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.redirect('/admin/shoots');
  var photo = shoot.photos.find(function(p) { return p.id === id; });
  if (!photo) return res.redirect('/admin/shoots/' + slug + '/edit');

  var target = String(req.body.target || '').split('/');
  var country = target[0], series = target[1];
  var data = getData();
  if (!country || !series || !data[country] || !data[country].series[series]) {
    return res.redirect('/admin/shoots/' + slug + '/edit?error=' + encodeURIComponent('Выберите раздел для публикации'));
  }

  var existingIds = data[country].series[series].photos.map(function(p) { return p.id; });
  var newId = uniqueId(slugify(photo.title) || photo.id, existingIds);

  var photoEntry = {
    id: newId,
    title: photo.title || '',
    date: photo.date || '',
    desc: photo.desc || '',
    type: photo.type || 'camera',
    createdAt: photo.createdAt || new Date().toISOString().slice(0, 10),
    width: photo.width,
    height: photo.height,
    urls: photo.urls,
    sourceShoot: slug,
  };
  if (photo.coords) photoEntry.coords = photo.coords;
  if (photo.altitude != null) photoEntry.altitude = photo.altitude;
  if (photo.shotAt) photoEntry.shotAt = photo.shotAt;
  if (photo.colorFamilies && photo.colorFamilies.length) photoEntry.colorFamilies = photo.colorFamilies;
  if (photo.panorama) photoEntry.panorama = true;
  // EN texts + SEO meta (description/keywords) — the series photo page renders the same fields
  ['title_en', 'desc_en', 'seo_desc', 'seo_keywords', 'seo_desc_en', 'seo_keywords_en'].forEach(function(k) {
    if (photo[k]) photoEntry[k] = photo[k];
  });

  data[country].series[series].photos.push(photoEntry);
  saveData(data);
  indexNowSubmit('https://photo.dimazvali.com/' + country + '/' + series + '/' + newId);
  googleIndexingSubmit('https://photo.dimazvali.com/' + country + '/' + series + '/' + newId);

  res.redirect('/admin/shoots/' + slug + '/edit#photos');
});

router.post('/shoots/:slug/photos/:id/annotation/add', requireAuth, express.json(), async (req, res) => {
  var { slug, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9-]+$/.test(id)) return res.status(400).json({ ok: false });
  var { x, y, text, text_en } = req.body;
  if (typeof x !== 'number' || typeof y !== 'number' || !text || !text.trim()) return res.status(400).json({ ok: false, error: 'invalid params' });
  if (x < 0 || x > 100 || y < 0 || y > 100) return res.status(400).json({ ok: false });
  if (!shoots.getShoot(slug)) return res.status(404).json({ ok: false });
  var annot = { id: Date.now().toString(), x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, text: text.trim(), createdAt: new Date().toISOString().slice(0, 10) };
  if (text_en && text_en.trim()) annot.text_en = text_en.trim();
  try {
    await shoots.addAnnotation(slug, id, annot);
    res.json({ ok: true, annotation: annot });
  } catch (e) {
    console.error('[shoots] addAnnotation error:', e);
    res.status(500).json({ ok: false });
  }
});

router.post('/shoots/:slug/photos/:id/annotation/:annotId/move', requireAuth, express.json(), async (req, res) => {
  var { slug, id, annotId } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9-]+$/.test(id)) return res.status(400).json({ ok: false });
  var { x, y } = req.body;
  if (typeof x !== 'number' || typeof y !== 'number' || x < 0 || x > 100 || y < 0 || y > 100) return res.status(400).json({ ok: false });
  try {
    await shoots.moveAnnotation(slug, id, annotId, Math.round(x * 100) / 100, Math.round(y * 100) / 100);
    res.json({ ok: true });
  } catch (e) {
    console.error('[shoots] moveAnnotation error:', e);
    res.status(500).json({ ok: false });
  }
});

router.post('/shoots/:slug/photos/:id/annotation/:annotId/delete', requireAuth, async (req, res) => {
  var { slug, id, annotId } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9-]+$/.test(id)) return res.redirect('/admin/shoots');
  try {
    await shoots.removeAnnotation(slug, id, annotId);
  } catch (e) {
    console.error('[shoots] removeAnnotation error:', e);
  }
  res.redirect('/admin/shoots/' + slug + '/photos/' + id + '/edit');
});

router.post('/shoots/:slug/photos/reorder', requireAuth, express.json(), async (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.status(400).json({ ok: false });
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.status(404).json({ ok: false });
  var { order } = req.body;
  if (!Array.isArray(order)) return res.status(400).json({ ok: false });
  var validIds = shoot.photos.map(function(p) { return p.id; });
  if (order.length !== validIds.length ||
    new Set(order).size !== order.length ||
    !order.every(function(id) { return validIds.includes(id); })) {
    return res.status(400).json({ ok: false });
  }
  try {
    await shoots.reorderPhotos(slug, order);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false });
  }
});

router.post('/shoots/:slug/toggle-curator-selection', requireAuth, async (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.redirect('/admin/shoots');
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.redirect('/admin/shoots');
  try {
    await shoots.saveShoot(slug, { showCuratorSelection: !shoot.showCuratorSelection });
  } catch (e) {
    console.error('[shoots] toggle-curator-selection error:', e);
  }
  res.redirect('/admin/shoots/' + slug + '/edit#photos');
});

// Every file the shoot upload route writes for a photo (sizes, Instagram JPG, panorama
// original). Missing ones (no panorama, older uploads without the IG copy) are ignored.
var SHOOT_PHOTO_FILE_SUFFIXES = ['-400.webp', '-800.webp', '-2400.webp', '-instagram.jpg', '-orig.webp'];
function deleteShootPhotoFiles(slug, id) {
  return Promise.all(SHOOT_PHOTO_FILE_SUFFIXES.map(function(suffix) {
    return bucket.file('shoots/' + slug + '/' + id + suffix).delete().catch(function() {});
  }));
}

router.post('/shoots/:slug/photos/bulk-delete', requireAuth, express.json(), async (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.status(400).json({ ok: false });
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.status(404).json({ ok: false });
  var validIds = new Set(shoot.photos.map(function(p) { return p.id; }));
  var ids = Array.isArray(req.body.ids) ? req.body.ids.filter(function(id) { return validIds.has(id); }) : [];
  if (!ids.length) return res.status(400).json({ ok: false });
  try {
    await Promise.all(ids.map(async function(id) {
      await deleteShootPhotoFiles(slug, id);
      await shoots.removePhoto(slug, id);
    }));
    res.json({ ok: true });
  } catch (e) {
    console.error('[shoots] bulk-delete error:', e);
    res.status(500).json({ ok: false });
  }
});

router.post('/shoots/:slug/photos/bulk-curator-pick', requireAuth, express.json(), async (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.status(400).json({ ok: false });
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.status(404).json({ ok: false });
  var validIds = new Set(shoot.photos.map(function(p) { return p.id; }));
  var ids = Array.isArray(req.body.ids) ? req.body.ids.filter(function(id) { return validIds.has(id); }) : [];
  if (!ids.length) return res.status(400).json({ ok: false });
  var value = !!req.body.value;
  try {
    await Promise.all(ids.map(function(id) { return shoots.updatePhotoCuratorPick(slug, id, value); }));
    res.json({ ok: true });
  } catch (e) {
    console.error('[shoots] bulk-curator-pick error:', e);
    res.status(500).json({ ok: false });
  }
});

router.post('/shoots/:slug/photos/:id/delete', requireAuth, async (req, res) => {
  var { slug, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9-]+$/.test(id)) return res.redirect('/admin/shoots');
  if (!shoots.getShoot(slug)) return res.redirect('/admin/shoots');
  try {
    await deleteShootPhotoFiles(slug, id);
    await shoots.removePhoto(slug, id);
  } catch (e) {
    console.error('[shoots] delete photo error:', e);
  }
  res.redirect('/admin/shoots/' + slug + '/edit#photos');
});

router.post('/shoots/:slug/delete', requireAuth, async (req, res) => {
  var { slug } = req.params;
  if (!/^[a-z0-9-]+$/.test(slug)) return res.redirect('/admin/shoots');
  var shoot = shoots.getShoot(slug);
  if (!shoot) return res.redirect('/admin/shoots');
  try {
    await Promise.all(
      shoot.photos.map(function(photo) {
        return Promise.all([
          bucket.file('shoots/' + slug + '/' + photo.id + '-400.webp').delete().catch(function() {}),
          bucket.file('shoots/' + slug + '/' + photo.id + '-800.webp').delete().catch(function() {}),
          bucket.file('shoots/' + slug + '/' + photo.id + '-2400.webp').delete().catch(function() {}),
        ]);
      })
    );
    await shoots.deleteShoot(slug);
  } catch (e) {
    console.error('[shoots] delete shoot error:', e);
  }
  res.redirect('/admin/shoots');
});

// Where each tag is used: { slug: { photos: <series photos with it>, shoots: [<shoot slugs>] } }
function tagUsage() {
  var usage = {};
  function slot(t) { return usage[t] || (usage[t] = { photos: 0, shoots: [] }); }
  Object.values(getData()).forEach(function(country) {
    Object.values(country.series).forEach(function(series) {
      series.photos.forEach(function(p) { (p.tags || []).forEach(function(t) { slot(t).photos++; }); });
    });
  });
  var sd = shoots.getData();
  Object.keys(sd).forEach(function(s) { (sd[s].tags || []).forEach(function(t) { slot(t).shoots.push(s); }); });
  return usage;
}

var TAG_TYPE_LABELS = { person: 'человек', location: 'локация', misc: 'разное' };

router.get('/tags', requireAuth, (req, res) => {
  var tags = getTags();
  var usage = tagUsage();
  var rows = Object.keys(tags).map(function(slug) {
    var u = usage[slug] || { photos: 0, shoots: [] };
    return { slug: slug, label: tags[slug].label, label_en: tags[slug].label_en, type: tags[slug].type || 'misc', desc: tags[slug].desc, photos: u.photos, shoots: u.shoots.length };
  }).sort(function(a, b) { return a.label.localeCompare(b.label, 'ru'); });
  res.render('photo/admin/tags', { rows: rows, typeLabels: TAG_TYPE_LABELS, title: 'Теги — AERO Admin' });
});

router.get('/tags/:slug', requireAuth, (req, res) => {
  var tags = getTags();
  var slug = req.params.slug;
  if (!tags[slug]) return res.redirect('/admin/tags');
  var u = tagUsage()[slug] || { photos: 0, shoots: [] };
  var sd = shoots.getData();
  res.render('photo/admin/tag-edit', {
    title: tags[slug].label + ' — Теги — AERO Admin',
    slug: slug,
    tag: tags[slug],
    typeLabels: TAG_TYPE_LABELS,
    photoCount: u.photos,
    tagShoots: u.shoots.map(function(s) { return { slug: s, label: sd[s].label, public: !!sd[s].public, photoCount: sd[s].photos.length }; }),
    linkedPeople: Object.values(photoPeople.getPeopleData()).filter(function(p) { return p.tagKey === slug; }),
    saved: !!req.query.saved,
    error: req.query.error || null,
  });
});

var TAG_TYPES = ['person', 'location', 'misc'];

// Create a tag on the fly from the tag picker (views/photo/admin/_tag-picker.pug): label only, type misc;
// the rest is filled in on /admin/tags/:slug. A tag already named like that is returned instead of a twin.
router.post('/tags/quick', requireAuth, express.json(), (req, res) => {
  var label = String((req.body && req.body.label) || '').trim().replace(/\s+/g, ' ');
  if (!label || label.length > 80) return res.status(400).json({ ok: false, error: 'пустое или слишком длинное название' });
  var tags = getTags();
  function norm(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').trim(); }
  var same = Object.keys(tags).find(function(s) { return norm(tags[s].label) === norm(label) || norm(tags[s].label_en) === norm(label); });
  function out(slug, created) {
    var t = tags[slug];
    var u = tagUsage()[slug] || { photos: 0, shoots: [] };
    res.json({ ok: true, created: created, tag: { slug: slug, label: t.label, label_en: t.label_en || '', type: t.type || 'misc', uses: u.photos + u.shoots.length } });
  }
  if (same) return out(same, false);
  var slug = uniqueId(slugify(label) || 'tag-' + Date.now().toString(36), Object.keys(tags));
  tags[slug] = { label, label_en: '', type: 'misc', desc: '', desc_en: '', createdAt: new Date().toISOString().slice(0, 10) };
  saveTags(tags);
  out(slug, true);
});

router.post('/tags', requireAuth, (req, res) => {
  var { slug, label, desc, label_en, desc_en } = req.body;
  var type = TAG_TYPES.includes(req.body.type) ? req.body.type : 'misc';
  if (!slug || !label) return res.redirect('/admin/tags');
  var clean = slug.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '');
  if (!clean) return res.redirect('/admin/tags');
  var tags = getTags();
  if (!tags[clean]) {
    tags[clean] = { label, label_en: (label_en || '').trim(), type, desc: (desc || '').trim(), desc_en: (desc_en || '').trim(), createdAt: new Date().toISOString().slice(0, 10) };
    saveTags(tags);
  }
  res.redirect('/admin/tags/' + clean);
});

router.post('/tags/:slug/edit', requireAuth, (req, res) => {
  var { slug } = req.params;
  var tags = getTags();
  if (!tags[slug]) return res.redirect('/admin/tags');
  var { label, desc, label_en, desc_en } = req.body;
  var type = TAG_TYPES.includes(req.body.type) ? req.body.type : 'misc';
  if (!label || !label.trim()) return res.redirect('/admin/tags/' + slug);
  tags[slug] = Object.assign({}, tags[slug], {
    label: label.trim(),
    label_en: (label_en || '').trim(),
    type,
    desc: (desc || '').trim(),
    desc_en: (desc_en || '').trim(),
  });
  saveTags(tags);
  res.redirect('/admin/tags/' + slug + '?saved=1');
});

router.post('/tags/:slug/delete', requireAuth, (req, res) => {
  var { slug } = req.params;
  var u = tagUsage()[slug];
  if (u && (u.photos || u.shoots.length)) return res.redirect('/admin/tags/' + slug + '?error=inuse');
  var tags = getTags();
  delete tags[slug];
  saveTags(tags);
  res.redirect('/admin/tags');
});

async function listUploadedImages() {
  var base = `https://storage.googleapis.com/${process.env.PHOTO_BUCKET}`;
  var [files] = await bucket.getFiles({ prefix: 'images/' });
  return files
    .filter(f => f.name.endsWith('-400.webp'))
    .map(f => {
      var stem = f.name.replace(/-400\.webp$/, '');
      var name = stem.replace(/^images\//, '');
      return {
        name,
        thumb: `${base}/${f.name}`,
        sm:  `${base}/${stem}-400.webp`,
        md:  `${base}/${stem}-800.webp`,
        lg:  `${base}/${stem}-2400.webp`,
      };
    })
    .reverse();
}

router.get('/images', requireAuth, async (req, res) => {
  try {
    var images = await listUploadedImages();
    res.render('photo/admin/images', {
      title: 'Изображения — AERO Admin',
      images,
      uploaded: req.query.uploaded || null,
      error: req.query.error || null,
    });
  } catch (err) {
    console.error('Images list error:', err);
    res.render('photo/admin/images', { title: 'Изображения — AERO Admin', images: [], uploaded: null, error: err.message });
  }
});

router.post('/images/upload', requireAuth, upload.single('image'), async (req, res) => {
  if (!req.file) return res.redirect('/admin/images?error=' + encodeURIComponent('Файл не выбран'));
  try {
    var rawName = req.body.name ? req.body.name.trim() : '';
    var basePart = rawName
      ? slugify(rawName)
      : slugify(path.basename(req.file.originalname, path.extname(req.file.originalname))) || 'image';
    var baseName = basePart + '-' + Date.now();

    var [buf400, buf800, buf2400] = await Promise.all([
      sharp(req.file.buffer).resize({ width: 400, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
      sharp(req.file.buffer).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 85 }).toBuffer(),
      sharp(req.file.buffer).resize({ width: 2400, withoutEnlargement: true }).webp({ quality: 90 }).toBuffer(),
    ]);

    var p400  = `images/${baseName}-400.webp`;
    var p800  = `images/${baseName}-800.webp`;
    var p2400 = `images/${baseName}-2400.webp`;

    await Promise.all([
      bucket.file(p400).save(buf400, storageCache.saveOptions('image/webp')).then(() => bucket.file(p400).makePublic()),
      bucket.file(p800).save(buf800, storageCache.saveOptions('image/webp')).then(() => bucket.file(p800).makePublic()),
      bucket.file(p2400).save(buf2400, storageCache.saveOptions('image/webp')).then(() => bucket.file(p2400).makePublic()),
    ]);

    res.redirect('/admin/images?uploaded=' + encodeURIComponent(baseName));
  } catch (err) {
    console.error('Image upload error:', err);
    res.redirect('/admin/images?error=' + encodeURIComponent(err.message));
  }
});

router.get('/:country/:series/edit', requireAuth, async (req, res) => {
  var { country, series: seriesKey } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey)) return res.redirect('/admin/series');
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey]) return res.redirect('/admin/series');
  var series = data[country].series[seriesKey];
  var [viewStats, heatAll] = await Promise.all([
    photoStats.getStatsByType('photo').catch(function() { return {}; }),
    getHeatCached().catch(function() { return null; }),
  ]);
  var photoViews = {};
  (series.photos || []).forEach(function(p) { photoViews[p.id] = viewStats[country + '/' + seriesKey + '/' + p.id] || 0; });
  res.render('photo/admin/series-edit', {
    title: `${series.label} — AERO Admin`,
    countryKey: country,
    countryLabel: data[country].label,
    seriesKey,
    series,
    photoViews,
    heat: heatAll ? shootHeat.of(heatAll.series, country + '/' + seriesKey) : null,
  });
});

router.post('/:country/:series/edit', requireAuth, (req, res) => {
  var { country, series: seriesKey } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey)) return res.redirect('/admin/series');
  var { label, label_en, desc, desc_en } = req.body;
  if (!label || !label.trim()) return res.redirect(`/admin/${country}/${seriesKey}/edit`);
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey]) return res.redirect('/admin/series');
  data[country].series[seriesKey].label = label.trim();
  if (label_en && label_en.trim()) { data[country].series[seriesKey].label_en = label_en.trim(); } else { delete data[country].series[seriesKey].label_en; }
  if (desc && desc.trim()) { data[country].series[seriesKey].desc = desc.trim(); } else { delete data[country].series[seriesKey].desc; }
  if (desc_en && desc_en.trim()) { data[country].series[seriesKey].desc_en = desc_en.trim(); } else { delete data[country].series[seriesKey].desc_en; }
  var mapLatRaw = parseFloat(req.body.mapLat);
  var mapLngRaw = parseFloat(req.body.mapLng);
  if (!isNaN(mapLatRaw) && !isNaN(mapLngRaw) && Math.abs(mapLatRaw) <= 90 && Math.abs(mapLngRaw) <= 180) {
    data[country].series[seriesKey].mapCenter = { lat: mapLatRaw, lng: mapLngRaw };
  } else {
    delete data[country].series[seriesKey].mapCenter;
  }
  saveData(data);
  res.redirect(`/admin/${country}/${seriesKey}/edit`);
});

router.post('/:country/:series/archive', requireAuth, (req, res) => {
  var { country, series: seriesKey } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey)) return res.redirect('/admin/series');
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey]) return res.redirect('/admin/series');
  data[country].series[seriesKey].archived = !data[country].series[seriesKey].archived;
  saveData(data);
  res.redirect(`/admin/${country}/${seriesKey}/edit`);
});

router.post('/:country/:series/delete', requireAuth, async (req, res) => {
  var { country, series: seriesKey } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey)) return res.redirect('/admin/series');
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey]) return res.redirect('/admin/series');
  try {
    var photos = data[country].series[seriesKey].photos;
    await Promise.all(photos.map(function(p) {
      return Promise.all([
        bucket.file(`${country}/${seriesKey}/${p.id}-400.webp`).delete().catch(function() {}),
        bucket.file(`${country}/${seriesKey}/${p.id}-800.webp`).delete().catch(function() {}),
        bucket.file(`${country}/${seriesKey}/${p.id}-2400.webp`).delete().catch(function() {}),
      ]);
    }));
    if (data[country].seriesOrder) {
      data[country].seriesOrder = data[country].seriesOrder.filter(function(k) { return k !== seriesKey; });
    }
    delete data[country].series[seriesKey];
    saveData(data);
    res.redirect('/admin/series');
  } catch (err) {
    console.error('Series delete error:', err);
    res.status(500).send('Ошибка при удалении серии: ' + err.message);
  }
});

router.post('/:country/:series/reorder-photos', requireAuth, express.json(), (req, res) => {
  var { country, series: seriesKey } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey)) {
    return res.status(400).json({ ok: false });
  }
  var { order } = req.body;
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey] || !Array.isArray(order)) {
    return res.status(400).json({ ok: false });
  }
  var photos = data[country].series[seriesKey].photos;
  var photoMap = {};
  photos.forEach(function(p) { photoMap[p.id] = p; });
  var validIds = photos.map(function(p) { return p.id; });
  if (!order.every(function(id) { return validIds.includes(id); })) {
    return res.status(400).json({ ok: false });
  }
  if (order.length !== photos.length) {
    return res.status(400).json({ ok: false });
  }
  if (new Set(order).size !== order.length) {
    return res.status(400).json({ ok: false });
  }
  data[country].series[seriesKey].photos = order.map(function(id) { return photoMap[id]; });
  saveData(data);
  res.json({ ok: true });
});

router.get('/:country/:series/:id/edit', requireAuth, async (req, res) => {
  var { country, series: seriesKey, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey) || !/^[a-z0-9-]+$/.test(id)) {
    return res.redirect('/admin/series');
  }
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey]) return res.redirect('/admin/series');
  var photo = data[country].series[seriesKey].photos.find(function(p) { return p.id === id; });
  if (!photo) return res.redirect('/admin/series');
  var viewStats = await photoStats.getStatsByType('photo').catch(function() { return {}; });
  var viewId = country + '/' + seriesKey + '/' + id;
  var fstats = await frameStats('photo', viewId, viewId, country + '_' + seriesKey + '_' + id, viewStats[viewId]);
  res.render('photo/admin/photo-edit', {
    frameStats: fstats,
    statsUrl: '/admin/stats/entity?type=photo&id=' + encodeURIComponent(viewId),
    title: `${photo.title} — AERO Admin`,
    countryKey: country,
    seriesKey,
    countryLabel: data[country].label,
    seriesLabel: data[country].series[seriesKey].label,
    photo,
    photoViews: viewStats[country + '/' + seriesKey + '/' + id] || 0,
    seriesMapCenter: data[country].series[seriesKey].mapCenter || null,
    tags: getTags(),
    tagUsage: tagUsage(),
    colorFamilies: COLOR_FAMILIES,
    photoColors: getPhotoColorFamilies(photo),
  });
});

router.post('/:country/:series/:id/edit', requireAuth, upload.single('photo'), async (req, res) => {
  var { country, series: seriesKey, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey) || !/^[a-z0-9-]+$/.test(id)) {
    return res.redirect('/admin/series');
  }
  var { title, date, desc, title_en, desc_en } = req.body;
  var seoDesc = (req.body.seo_desc || '').trim();
  var seoKeywords = (req.body.seo_keywords || '').trim();
  var seoDescEn = (req.body.seo_desc_en || '').trim();
  var seoKeywordsEn = (req.body.seo_keywords_en || '').trim();
  var photoType = ['copter', 'camera', 'mobile'].includes(req.body.type) ? req.body.type : 'copter';
  var isPanorama = !!req.body.panorama;
  if (!title || !title.trim()) return res.redirect(`/admin/${country}/${seriesKey}/${id}/edit`);
  var instagramUrl = req.body.instagram ? req.body.instagram.trim() : '';
  if (instagramUrl && !instagramUrl.startsWith('https://')) instagramUrl = '';
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey]) return res.redirect('/admin/series');
  var photos = data[country].series[seriesKey].photos;
  var idx = photos.findIndex(function(p) { return p.id === id; });
  if (idx === -1) return res.redirect('/admin/series');
  var photo = photos[idx];
  var knownTags = getTags();
  var rawTags = req.body.tags ? (Array.isArray(req.body.tags) ? req.body.tags : [req.body.tags]) : [];
  var tags = rawTags.filter(function(s) { return knownTags[s]; });
  var latRaw = parseFloat(req.body.lat);
  var lngRaw = parseFloat(req.body.lng);
  var altEditRaw = parseFloat(req.body.altitude);
  photo.title = title.trim();
  photo.date = date ? date.trim() : '';
  photo.desc = desc ? desc.trim() : '';
  if (title_en && title_en.trim()) { photo.title_en = title_en.trim(); } else { delete photo.title_en; }
  if (desc_en && desc_en.trim()) { photo.desc_en = desc_en.trim(); } else { delete photo.desc_en; }
  if (instagramUrl) { photo.instagram = instagramUrl; } else { delete photo.instagram; }
  var needsTranslation = !photo.title_en || (photo.desc && !photo.desc_en);
  if (!isNaN(latRaw) && !isNaN(lngRaw) && Math.abs(latRaw) <= 90 && Math.abs(lngRaw) <= 180) {
    photo.coords = { lat: latRaw, lng: lngRaw };
  } else {
    delete photo.coords;
  }
  if (!isNaN(altEditRaw) && altEditRaw >= 0) { photo.altitude = Math.round(altEditRaw); } else { delete photo.altitude; }
  if (tags.length) { photo.tags = tags; } else { delete photo.tags; }
  if (seoDesc) { photo.seo_desc = seoDesc; } else { delete photo.seo_desc; }
  if (seoKeywords) { photo.seo_keywords = seoKeywords; } else { delete photo.seo_keywords; }
  if (seoDescEn) { photo.seo_desc_en = seoDescEn; } else { delete photo.seo_desc_en; }
  if (seoKeywordsEn) { photo.seo_keywords_en = seoKeywordsEn; } else { delete photo.seo_keywords_en; }
  photo.type = photoType;
  if (isPanorama) { photo.panorama = true; } else { delete photo.panorama; }
  var variantLabel = (req.body.variantLabel || '').trim();
  var variantLabelEn = (req.body.variantLabel_en || '').trim();
  if (variantLabel) { photo.variantLabel = variantLabel; } else { delete photo.variantLabel; }
  if (variantLabelEn) { photo.variantLabel_en = variantLabelEn; } else { delete photo.variantLabel_en; }
  try {
    if (req.file) {
      var [buf400, buf800, buf2400, colorFamilies, imgMeta] = await Promise.all([
        sharp(req.file.buffer).resize({ width: 400, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
        sharp(req.file.buffer).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 85 }).toBuffer(),
        sharp(req.file.buffer).resize({ width: 2400, withoutEnlargement: true }).webp({ quality: 90 }).toBuffer(),
        extractColorFamilies(req.file.buffer),
        sharp(req.file.buffer).metadata(),
      ]);
      var path400 = `${country}/${seriesKey}/${id}-400.webp`;
      var path800 = `${country}/${seriesKey}/${id}-800.webp`;
      var path2400 = `${country}/${seriesKey}/${id}-2400.webp`;
      var pathPano = `${country}/${seriesKey}/${id}-orig.webp`;
      await Promise.all([
        bucket.file(path400).save(buf400, storageCache.saveOptions('image/webp')).then(() => bucket.file(path400).makePublic()),
        bucket.file(path800).save(buf800, storageCache.saveOptions('image/webp')).then(() => bucket.file(path800).makePublic()),
        bucket.file(path2400).save(buf2400, storageCache.saveOptions('image/webp')).then(() => bucket.file(path2400).makePublic()),
        isPanorama ? savePanoAsset(req.file.buffer, pathPano) : Promise.resolve(),
      ]);
      // Same paths as before, overwritten: ?v= makes browsers drop their (year-long) cached copy.
      var base = `https://storage.googleapis.com/${process.env.PHOTO_BUCKET}`;
      var v = Date.now().toString(36);
      photo.urls = {
        thumb: storageCache.versioned(`${base}/${path400}`, v),
        preview: storageCache.versioned(`${base}/${path800}`, v),
        full: storageCache.versioned(`${base}/${path2400}`, v),
      };
      if (isPanorama) photo.urls.pano = storageCache.versioned(`${base}/${pathPano}`, v);
      photo.width = imgMeta.width;
      photo.height = imgMeta.height;
      if (colorFamilies.length) photo.colorFamilies = colorFamilies;
    } else {
      var rawColors = req.body.colorFamilies ? (Array.isArray(req.body.colorFamilies) ? req.body.colorFamilies : [req.body.colorFamilies]) : [];
      var manualColors = rawColors.filter(function(c) { return COLOR_FAMILIES[c]; });
      if (manualColors.length) { photo.colorFamilies = manualColors; } else { delete photo.colorFamilies; }
    }
    if (needsTranslation) {
      try {
        var { translateTitleDesc } = require('../lib/photo-seo');
        var translated = await translateTitleDesc({
          title: !photo.title_en ? photo.title : null,
          desc: (photo.desc && !photo.desc_en) ? photo.desc : null,
        });
        if (translated.title) photo.title_en = translated.title;
        if (translated.desc) photo.desc_en = translated.desc;
      } catch (e) {
        console.error('[photo-edit] auto-translate error:', e.message);
      }
    }
    saveData(data);
    res.redirect(`/admin/${country}/${seriesKey}/edit#photos`);
  } catch (err) {
    console.error('Photo edit error:', err);
    res.status(500).send('Ошибка при замене фото: ' + err.message);
  }
});

// ── TG notifier test ─────────────────────────────────────────────────────────

router.post('/test-tg', requireAuth, async (req, res) => {
  var data = getData();
  var countryKey = Object.keys(data)[0];
  var country = data[countryKey];
  var seriesKey = Object.keys(country.series)[0];
  var photo = country.series[seriesKey].photos[0];
  if (!photo) return res.json({ error: 'no photos found' });
  tgNotifier.queue(photo, countryKey, seriesKey);
  res.json({ queued: photo.title });
});

router.post('/test-tg-now', requireAuth, async (req, res) => {
  await tgNotifier.flush();
  res.json({ ok: true });
});

// ── Copyright hits ────────────────────────────────────────────────────────────

router.get('/copyright', requireAuth, async (req, res) => {
  var onlyNew = req.query.filter !== 'all';
  try {
    var hits = await copyright.getHits({ onlyNew });
    var total = hits.length;
    // group by photo
    var byPhoto = {};
    hits.forEach(function(h) {
      var key = h.countryKey + '/' + h.seriesKey + '/' + h.photoId;
      if (!byPhoto[key]) byPhoto[key] = { photoTitle: h.photoTitle, countryKey: h.countryKey, seriesKey: h.seriesKey, photoId: h.photoId, imageUrl: h.imageUrl, hits: [] };
      byPhoto[key].hits.push(h);
    });
    // within a photo: exact before partial, pages before bare image files
    function hitRank(h) {
      return (h.partial ? 2 : 0) + (h.matchType === 'page' ? 0 : 1);
    }
    Object.values(byPhoto).forEach(function(g) {
      g.hits.sort(function(a, b) { return hitRank(a) - hitRank(b); });
    });
    res.render('photo/admin/copyright', {
      title: 'Использования — AERO Admin',
      groups: Object.values(byPhoto),
      total,
      onlyNew,
      error: null,
    });
  } catch (err) {
    res.render('photo/admin/copyright', { title: 'Использования — AERO Admin', groups: [], total: 0, onlyNew, error: err.message });
  }
});

router.post('/copyright/run', requireAuth, (req, res) => {
  var started = copyrightCheck.run(fb, getData(), process.env.PHOTO_ENV || 'dev', shoots.getData());
  res.json({ ok: true, started });
});

router.get('/copyright/run/status', requireAuth, (req, res) => {
  res.json(copyrightCheck.getState());
});

router.post('/copyright/clear-photo', requireAuth, express.urlencoded({ extended: false }), async (req, res) => {
  var photoId = (req.body.photoId || '').trim();
  var countryKey = (req.body.countryKey || '').trim();
  var seriesKey = (req.body.seriesKey || '').trim();
  if (photoId) {
    try { await copyright.clearPhoto(photoId, countryKey, seriesKey); } catch (e) { console.error(e.message); }
  }
  res.redirect(req.headers.referer || '/admin/copyright');
});

router.post('/copyright/clear-all', requireAuth, async (req, res) => {
  try { await copyright.clearAll(); } catch (e) { console.error('[copyright clear-all]', e.message); }
  res.redirect('/admin/copyright');
});

router.post('/copyright/:id/dismiss', requireAuth, async (req, res) => {
  try { await copyright.dismissHit(req.params.id); } catch (e) { console.error(e.message); }
  res.redirect(req.headers.referer || '/admin/copyright');
});

router.post('/copyright/:id/undismiss', requireAuth, async (req, res) => {
  try { await copyright.undismissHit(req.params.id); } catch (e) { console.error(e.message); }
  res.redirect(req.headers.referer || '/admin/copyright');
});

router.post('/copyright/:id/delete', requireAuth, async (req, res) => {
  try { await copyright.deleteHit(req.params.id); } catch (e) { console.error(e.message); }
  res.redirect(req.headers.referer || '/admin/copyright');
});

// ── Variants (copies of a frame: colour / b&w, …) ───────────────────────────

router.post('/:country/:series/:id/variant/add', requireAuth, upload.single('photo'), async (req, res) => {
  var { country, series: seriesKey, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey) || !/^[a-z0-9-]+$/.test(id)) {
    return res.redirect('/admin/series');
  }
  var editUrl = `/admin/${country}/${seriesKey}/${id}/edit`;
  var label = (req.body.label || '').trim();
  var labelEn = (req.body.label_en || '').trim();
  if (!req.file || !label) return res.redirect(editUrl);
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey]) return res.redirect('/admin/series');
  var photo = data[country].series[seriesKey].photos.find(function(p) { return p.id === id; });
  if (!photo) return res.redirect('/admin/series');
  try {
    var [buf400, buf800, buf2400, imgMeta] = await Promise.all([
      sharp(req.file.buffer).resize({ width: 400, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
      sharp(req.file.buffer).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 85 }).toBuffer(),
      sharp(req.file.buffer).resize({ width: 2400, withoutEnlargement: true }).webp({ quality: 90 }).toBuffer(),
      sharp(req.file.buffer).metadata(),
    ]);
    var vid = Date.now().toString(36);
    var vp = photoVariants.storagePaths(country, seriesKey, id, vid);
    await Promise.all([[vp.p400, buf400], [vp.p800, buf800], [vp.p2400, buf2400]].map(function(pair) {
      return bucket.file(pair[0]).save(pair[1], storageCache.saveOptions('image/webp')).then(() => bucket.file(pair[0]).makePublic());
    }));
    var base = `https://storage.googleapis.com/${process.env.PHOTO_BUCKET}`;
    var variant = {
      id: vid,
      label,
      urls: {
        thumb: storageCache.versioned(`${base}/${vp.p400}`, vid),
        preview: storageCache.versioned(`${base}/${vp.p800}`, vid),
        full: storageCache.versioned(`${base}/${vp.p2400}`, vid),
      },
      width: imgMeta.width,
      height: imgMeta.height,
    };
    if (labelEn) variant.label_en = labelEn;
    // re-read: the upload took a while, keep any edit made meanwhile
    var d2 = getData();
    var p2 = d2[country] && d2[country].series[seriesKey] && d2[country].series[seriesKey].photos.find(function(p) { return p.id === id; });
    if (!p2) return res.redirect('/admin/series');
    if (!p2.variants) p2.variants = [];
    p2.variants.push(variant);
    saveData(d2);
    res.redirect(editUrl);
  } catch (err) {
    console.error('Variant upload error:', err);
    res.status(500).send('Ошибка при загрузке копии: ' + err.message);
  }
});

router.post('/:country/:series/:id/variant/:vid/delete', requireAuth, async (req, res) => {
  var { country, series: seriesKey, id, vid } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey) || !/^[a-z0-9-]+$/.test(id) || !/^[a-z0-9]+$/.test(vid)) {
    return res.redirect('/admin/series');
  }
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey]) return res.redirect('/admin/series');
  var photo = data[country].series[seriesKey].photos.find(function(p) { return p.id === id; });
  if (photo && photo.variants && photo.variants.some(function(v) { return v.id === vid; })) {
    photo.variants = photo.variants.filter(function(v) { return v.id !== vid; });
    if (!photo.variants.length) delete photo.variants;
    saveData(data);
    var vp = photoVariants.storagePaths(country, seriesKey, id, vid);
    await Promise.all([vp.p400, vp.p800, vp.p2400].map(function(p) { return bucket.file(p).delete().catch(() => {}); }));
  }
  res.redirect(`/admin/${country}/${seriesKey}/${id}/edit`);
});

// ── Annotations ──────────────────────────────────────────────────────────────

router.post('/:country/:series/:id/annotation/add', requireAuth, express.json(), (req, res) => {
  var { country, series: seriesKey, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey) || !/^[a-z0-9-]+$/.test(id)) {
    return res.status(400).json({ ok: false, error: 'invalid params' });
  }
  var x = parseFloat(req.body.x);
  var y = parseFloat(req.body.y);
  var text = (req.body.text || '').trim();
  var text_en = (req.body.text_en || '').trim();
  if (!text || isNaN(x) || isNaN(y) || x < 0 || x > 100 || y < 0 || y > 100) {
    return res.status(400).json({ ok: false, error: 'invalid data' });
  }
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey]) return res.status(404).json({ ok: false });
  var photo = data[country].series[seriesKey].photos.find(function(p) { return p.id === id; });
  if (!photo) return res.status(404).json({ ok: false });
  var annot = { id: Date.now().toString(), x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, text, createdAt: new Date().toISOString().slice(0, 10) };
  if (text_en) annot.text_en = text_en;
  if (!photo.annotations) photo.annotations = [];
  photo.annotations.push(annot);
  saveData(data);
  res.json({ ok: true, annotation: annot });
});

router.post('/:country/:series/:id/annotation/:annotId/move', requireAuth, express.json(), (req, res) => {
  var { country, series: seriesKey, id, annotId } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey) || !/^[a-z0-9-]+$/.test(id)) {
    return res.status(400).json({ ok: false });
  }
  var x = parseFloat(req.body.x);
  var y = parseFloat(req.body.y);
  if (isNaN(x) || isNaN(y) || x < 0 || x > 100 || y < 0 || y > 100) {
    return res.status(400).json({ ok: false, error: 'invalid coords' });
  }
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey]) return res.status(404).json({ ok: false });
  var photo = data[country].series[seriesKey].photos.find(function(p) { return p.id === id; });
  if (!photo || !photo.annotations) return res.status(404).json({ ok: false });
  var annot = photo.annotations.find(function(a) { return a.id === annotId; });
  if (!annot) return res.status(404).json({ ok: false });
  annot.x = Math.round(x * 100) / 100;
  annot.y = Math.round(y * 100) / 100;
  saveData(data);
  res.json({ ok: true });
});

router.post('/:country/:series/:id/annotation/:annotId/delete', requireAuth, (req, res) => {
  var { country, series: seriesKey, id, annotId } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey) || !/^[a-z0-9-]+$/.test(id)) {
    return res.redirect('/admin/series');
  }
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey]) return res.redirect('/admin/series');
  var photo = data[country].series[seriesKey].photos.find(function(p) { return p.id === id; });
  if (photo && photo.annotations) {
    photo.annotations = photo.annotations.filter(function(a) { return a.id !== annotId; });
    if (!photo.annotations.length) delete photo.annotations;
    saveData(data);
  }
  res.redirect('/admin/' + country + '/' + seriesKey + '/' + id + '/edit');
});

// POST /admin/:country/:series/:id/generate-seo — AI SEO generation for single photo
router.post('/:country/:series/:id/generate-seo', requireAuth, express.json(), async (req, res) => {
  var { country, series: seriesKey, id } = req.params;
  if (!/^[a-z0-9-]+$/.test(country) || !/^[a-z0-9-]+$/.test(seriesKey) || !/^[a-z0-9-]+$/.test(id)) {
    return res.status(400).json({ error: 'Invalid params' });
  }
  var data = getData();
  if (!data[country] || !data[country].series[seriesKey]) return res.status(404).json({ error: 'Not found' });
  var photo = data[country].series[seriesKey].photos.find(function(p) { return p.id === id; });
  if (!photo) return res.status(404).json({ error: 'Not found' });

  try {
    var { generatePhotoSeo } = require('../lib/photo-seo');
    var result = await generatePhotoSeo(photo, {
      countryLabel: data[country].label,
      seriesLabel: data[country].series[seriesKey].label,
      allTags: getTags(),
    });
    photo.seo_desc = result.desc;
    photo.seo_keywords = result.keywords;
    photo.seo_desc_en = result.descEn;
    photo.seo_keywords_en = result.keywordsEn;
    if (result.title !== undefined) { photo.seo_title = result.title; photo.seo_title_en = result.titleEn; }
    saveData(data);
    res.json({ ok: true, desc: photo.seo_desc, keywords: photo.seo_keywords, descEn: photo.seo_desc_en, keywordsEn: photo.seo_keywords_en, title: photo.seo_title, titleEn: photo.seo_title_en });
  } catch (err) {
    console.error('[generate-seo]', err.message);
    res.status(500).json({ error: err.message });
  }
});

async function checkAdminToken(req) {
  var tokenId = req.signedCookies && req.signedCookies.photoAdminToken;
  if (!tokenId) return false;
  try {
    var doc = await adminTokens.doc(tokenId).get();
    return doc.exists;
  } catch (e) {
    return false;
  }
}

module.exports = router;
module.exports.checkAdminToken = checkAdminToken;
module.exports.indexNowSubmit = indexNowSubmit;
module.exports.bucket = bucket;
module.exports.fb = fb;
