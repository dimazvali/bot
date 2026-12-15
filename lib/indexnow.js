// IndexNow (Bing, Yandex, Seznam, Naver…) — https://www.bing.com/indexnow/getstarted
// Used by photo.dimazvali.com, it.dimazvali.com (both from their admins) and dimazvali.com (after a deploy,
// scripts/indexnow-deploy.js). The key file lives at public/<KEY>.txt (its content is the key itself) and
// express.static serves it on every host; routes/photo.js also answers /<KEY>.txt in case the key is
// overridden via env INDEX_NOW_KEY.
var axios = require('axios');

var KEY = process.env.INDEX_NOW_KEY || 'e3b71bc392c742bb9c4d9b9981874cf7';
var HOST = 'photo.dimazvali.com';
var BASE = 'https://' + HOST;
var MAX_BATCH = 10000; // protocol limit per request

// '/shoot/x' or 'https://photo.dimazvali.com/shoot/x' → both the RU and the /en/ URL (the site is bilingual)
function withEn(urls) {
  var out = [];
  (Array.isArray(urls) ? urls : [urls]).forEach(function(u) {
    var path = String(u).replace(BASE, '') || '/';
    out.push(BASE + path);
    if (!/^\/en(\/|$)/.test(path)) out.push(BASE + '/en' + path);
  });
  return Array.from(new Set(out));
}

// Absolute URLs → request bodies: one host per request, as the protocol demands, MAX_BATCH URLs at most
function bodies(urls) {
  var byHost = new Map();
  new Set(urls).forEach(function(u) {
    var host = new URL(u).host;
    if (!byHost.has(host)) byHost.set(host, []);
    byHost.get(host).push(u);
  });
  var out = [];
  byHost.forEach(function(list, host) {
    for (var i = 0; i < list.length; i += MAX_BATCH) {
      out.push({ host: host, key: KEY, keyLocation: 'https://' + host + '/' + KEY + '.txt', urlList: list.slice(i, i + MAX_BATCH) });
    }
  });
  return out;
}

// photo.dimazvali.com by default: paths or URLs, each with its /en/ twin. opts.raw: absolute URLs of any of
// our hosts, sent as they are. Fire-and-forget; the promise resolves to the HTTP statuses, never rejects.
function submit(urls, opts) {
  var list = (opts && opts.raw) ? urls : withEn(urls);
  return Promise.all(bodies(list).map(function(body) {
    return axios.post('https://api.indexnow.org/indexnow', body,
      { timeout: 15000, headers: { 'Content-Type': 'application/json; charset=utf-8' } })
      .then(function(r) { return r.status; })
      .catch(function(e) {
        var status = e.response ? e.response.status : 0;
        console.error('[indexnow]', status || '', e.message);
        return status;
      });
  }));
}

module.exports = { KEY: KEY, HOST: HOST, submit: submit, withEn: withEn, bodies: bodies };
