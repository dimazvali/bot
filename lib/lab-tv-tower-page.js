// /lab/tv-tower/ — a static page (public/lab/tv-tower/index.html) in Russian that translates itself on the
// client. /lab/tv-tower/?lang=en is in the sitemap as a page of its own, so it is served with an English
// <head>: without this its canonical points to the Russian address and the English page is never indexed.
var SITE = 'https://dimazvali.com';
var PATH = '/lab/tv-tower/';
var EN = {
    title: 'The Tbilisi TV tower taken apart',
    desc: 'An interactive exploded view of the Tbilisi TV tower on Mtatsminda (1972, 274.5 m): trunk, raking legs, cable stays, control room, antenna mast, antennas and lighting — what every part is for and how it is built.',
    ogDesc: '274.5 metres of steel on Mtatsminda: take the tower apart into its trunk, legs, cables and mast, and switch on the night lighting.',
};

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

function renderEn(html) {
    function swap(re, value) {
        if (!re.test(html)) throw new Error('lab-tv-tower page: ' + re + ' not found');
        html = html.replace(re, function () { return value; });
    }
    var self = SITE + PATH + '?lang=en';
    swap(/<html lang="ru">/, '<html lang="en">');
    swap(/<title>[^<]*<\/title>/, '<title>' + esc(EN.title) + '</title>');
    swap(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + esc(EN.desc) + '">');
    swap(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="' + esc(EN.title) + '">');
    swap(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="' + esc(EN.ogDesc) + '">');
    swap(/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="' + self + '">');
    swap(/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="' + self + '">');
    return html;
}

module.exports = { PATH: PATH, renderEn: renderEn };
