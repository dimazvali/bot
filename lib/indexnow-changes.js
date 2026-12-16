// Which public pages did a change touch? Pure functions for IndexNow (lib/indexnow.js).
var MAIN = 'https://dimazvali.com';
var IT = 'https://it.dimazvali.com';

// [file pattern, prefix of the sitemap URLs it affects, exact: only that address and its ?… versions]
var LAB_HEADS = { tiflis: 'tiflis-1913', ktm5: 'ktm-5', mountains: 'mountains', toponyms: 'toponyms', streets: 'streets', 'tv-tower': 'tv-tower', harvest: 'harvest' };
var RULES = [
  [/^views\/dimazvali\/home\.pug$/, function() { return [MAIN + '/', true]; }],
  [/^public\/lab\/index\.html$/, function() { return [MAIN + '/lab/', true]; }],
  [/^public\/lab\/([^/]+)\/./, function(m) { return [MAIN + '/lab/' + m[1] + '/', false]; }],
  [/^lib\/lab-([a-z0-9-]+)-page\.js$/, function(m) { return LAB_HEADS[m[1]] && [MAIN + '/lab/' + LAB_HEADS[m[1]] + '/', false]; }],
  [/^views\/it\/home\.pug$/, function() { return [IT + '/', true]; }],
  [/^(views\/it\/cv\.pug|lib\/it-cv-quest-en\.json)$/, function() { return [IT + '/cv', true]; }],
  [/^(views\/it\/blackout\.pug|lib\/it-blackout-i18n\.js|public\/javascripts\/it\/blackout\.js)$/, function() { return [IT + '/blackout', true]; }],
];

// files changed by a deploy + every URL of the sitemaps → the URLs to submit. Only sitemap URLs come out, so a
// project hidden from the sitemap stays hidden.
function changedUrls(files, sitemapUrls) {
  var targets = [];
  files.forEach(function(f) {
    RULES.forEach(function(rule) {
      var m = rule[0].exec(f);
      var t = m && rule[1](m);
      if (t) targets.push(t);
    });
  });
  return sitemapUrls.filter(function(u) {
    return targets.some(function(t) { return t[1] ? u.split('?')[0] === t[0] : u.indexOf(t[0]) === 0; });
  });
}

// an it.dimazvali.com project before and after a save (null: absent) → its pages and the list on the home page.
// The same rule as the sitemap in routes/it.js; a page that has gone is submitted too, so that it gets dropped.
function projectUrls(before, after) {
  var slugs = [before, after].filter(function(p) { return p && p.published && p.full && p.slug; }).map(function(p) { return p.slug; });
  var listed = (before && before.published) || (after && after.published);
  return Array.from(new Set(slugs)).map(function(s) { return IT + '/' + s; }).concat(listed ? [IT + '/'] : []);
}

function sitemapLocs(xml) {
  return Array.from(new Set((xml.match(/<loc>[^<]+<\/loc>/g) || []).map(function(s) { return s.slice(5, -6).replace(/&amp;/g, '&'); })));
}

module.exports = { changedUrls: changedUrls, projectUrls: projectUrls, sitemapLocs: sitemapLocs };
