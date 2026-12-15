// Tells IndexNow (Bing, Yandex) which pages of dimazvali.com and it.dimazvali.com a deploy has changed.
// Run by .github/workflows/deploy.yml: node scripts/indexnow-deploy.js <old commit> [<new commit>] [--dry]
// All pages, by hand:                  node scripts/indexnow-deploy.js --all [--dry]
// Never fails the deploy: problems are only printed.
require('dotenv').config();
var axios = require('axios');
var execFileSync = require('child_process').execFileSync;
var indexnow = require('../lib/indexnow');
var changes = require('../lib/indexnow-changes');

var SITEMAPS = ['https://dimazvali.com/sitemap.xml', 'https://dimazvali.com/lab/streets/sitemap.xml',
  'https://dimazvali.com/lab/streets/spb/sitemap.xml', 'https://dimazvali.com/lab/streets/spb/1914/sitemap.xml',
  'https://it.dimazvali.com/sitemap.xml'];

function wait(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }
// the server has just been restarted: give it up to a minute
async function load(url) {
  for (var i = 0; ; i++) {
    try { return (await axios.get(url, { timeout: 10000 })).data; }
    catch (e) { if (i >= 12) throw e; await wait(5000); }
  }
}

(async function() {
  var args = process.argv.slice(2).filter(function(a) { return a.indexOf('--') !== 0; });
  var all = process.argv.includes('--all');
  var files = null;
  if (!all) {
    if (!args[0]) throw new Error('usage: indexnow-deploy.js <old commit> [<new commit>] | --all');
    files = execFileSync('git', ['diff', '--name-only', args[0], args[1] || 'HEAD'], { encoding: 'utf8' }).split('\n').filter(Boolean);
    if (!files.length) return console.log('[indexnow] no changed files');
  }
  var urls = [];
  for (var s of SITEMAPS) urls = urls.concat(changes.sitemapLocs(await load(s)));
  urls = Array.from(new Set(urls));
  if (!all) urls = changes.changedUrls(files, urls);
  console.log('[indexnow] pages:', urls.length);
  console.log(urls.slice(0, 20).join('\n'));
  if (!urls.length || process.argv.includes('--dry')) return;
  console.log('[indexnow] statuses:', (await indexnow.submit(urls, { raw: true })).join(', '), '(200/202 = ok)');
})().catch(function(e) { console.error('[indexnow]', e.message); });
