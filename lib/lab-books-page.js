// /lab/books/ — a static page (public/lab/books/index.html) whose <head> is served in the
// visitor's language: ?lang=ru|en|ka, else Accept-Language, else Russian (pickLang from lab-streets-page).
// The page translates its own interface on the client; this only sets <html lang>, title, description,
// canonical/hreflang and og tags, the block between <!--META--> and <!--/META-->.
var pickLang = require('./lab-streets-page').pickLang;

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/books/';
var SITE = 'https://dimazvali.com';
var META = {
    ru: {
        title: 'Куда улетели книги — грузинские писатели на карте мира',
        desc: '341 грузинский писатель на карте по месту рождения и лучи к 144 городам, где выходили их книги: от Руставели до Нино Харатишвили. 4815 изданий со ссылками на библиотечные каталоги.',
        ogTitle: 'Куда улетели книги',
        ogDesc: 'Грузинские писатели стоят на карте там, где родились. Лучи ведут в города, где выходили их книги.',
    },
    en: {
        title: 'Where the books flew — Georgian writers on a world map',
        desc: '341 Georgian writers placed where they were born, with rays to the 144 cities that published their books, from Rustaveli to Nino Haratischwili. 4,815 editions linked to library catalogues.',
        ogTitle: 'Where the books flew',
        ogDesc: 'Georgian writers stand on the map where they were born. The rays lead to the cities that published their books.',
    },
    ka: {
        title: 'სად გაფრინდნენ წიგნები — ქართველი მწერლები მსოფლიო რუკაზე',
        desc: '341 ქართველი მწერალი რუკაზე დაბადების ადგილის მიხედვით და სხივები 144 ქალაქისკენ, სადაც მათი წიგნები გამოიცა: რუსთაველიდან ნინო ხარატიშვილამდე. 4815 გამოცემა საბიბლიოთეკო კატალოგების ბმულებით.',
        ogTitle: 'სად გაფრინდნენ წიგნები',
        ogDesc: 'ქართველი მწერლები რუკაზე იქ დგანან, სადაც დაიბადნენ. სხივები მიდის ქალაქებისკენ, სადაც მათი წიგნები გამოიცა.',
    },
};

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
// the Russian version is the bare address, as in /sitemap.xml
function url(lang) { return SITE + PATH + (lang && lang !== 'ru' ? '?lang=' + lang : ''); }

function render(html, lang) {
    var m = META[lang];
    var head = [
        '<title>' + esc(m.title) + '</title>',
        '<meta name="description" content="' + esc(m.desc) + '">',
        '<meta property="og:title" content="' + esc(m.ogTitle) + '">',
        '<meta property="og:description" content="' + esc(m.ogDesc) + '">',
        '<meta property="og:type" content="website">',
        '<meta property="og:image" content="' + SITE + '/lab/thumbs/books.webp">',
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
