// /lab/720000/ — a static page (public/lab/720000/index.html) whose <head> is served in the visitor's
// language, the same scheme as lib/lab-snow-page.js. The page holds all three texts and shows one.
var pickLang = require('./lab-streets-page').pickLang;

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/720000/';
var SITE = 'https://dimazvali.com';
var META = {
    ru: {
        title: 'Каждые 3 минуты 21 секунду',
        desc: 'Каждые 3 минуты 21 секунду на войне в Украине погибал один российский военный. Холм, где каждая точка — человек, и одна могила в реальном времени.',
    },
    en: {
        title: 'Every 3 minutes 21 seconds',
        desc: 'Every 3 minutes 21 seconds one Russian soldier was killed in the war in Ukraine. A hill where every dot is a person, and one grave in real time.',
    },
    ka: {
        title: 'ყოველ 3 წუთსა და 21 წამში',
        desc: 'ყოველ 3 წუთსა და 21 წამში უკრაინის ომში ერთი რუსი სამხედრო იღუპებოდა. ბორცვი, სადაც ყოველი წერტილი ადამიანია, და ერთი საფლავი რეალურ დროში.',
    },
};

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
// the Russian version is the bare address, as in /sitemap.xml
function url(lang) { return SITE + PATH + (lang && lang !== 'ru' ? '?lang=' + lang : ''); }

function render(html, lang) {
    var m = META[lang];
    var head = [
        '<meta name="robots" content="noindex">',   // not listed in the lab yet
        '<title>' + esc(m.title) + '</title>',
        '<meta name="description" content="' + esc(m.desc) + '">',
        '<meta property="og:title" content="' + esc(m.title) + '">',
        '<meta property="og:description" content="' + esc(m.desc) + '">',
        '<meta property="og:type" content="website">',
        '<meta property="og:image" content="' + SITE + PATH + 'og.png">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta property="og:url" content="' + esc(url(lang)) + '">',
        '<meta property="og:locale" content="' + { ru: 'ru_RU', en: 'en_US', ka: 'ka_GE' }[lang] + '">',
        '<link rel="canonical" href="' + esc(url(lang)) + '">',
    ].concat(LANGS.map(function (l) { return '<link rel="alternate" hreflang="' + l + '" href="' + esc(url(l)) + '">'; }))
        .concat(['<link rel="alternate" hreflang="x-default" href="' + esc(url()) + '">']);
    return html
        .replace(/<html lang="[^"]*">/, '<html lang="' + lang + '">')
        .replace(/<!--META-->[\s\S]*?<!--\/META-->/, head.join('\n'));
}

function lang(req) {
    return pickLang(req.query, function (l) { return req.acceptsLanguages(l); }, !!req.get('accept-language'), LANGS);
}

module.exports = { LANGS: LANGS, PATH: PATH, render: render, lang: lang, url: url };
