// /lab/harvest/ — a static page (public/lab/harvest/index.html) whose <head> is served in the
// visitor's language: ?lang=ru|en|ka, else Accept-Language, else Russian (pickLang from lab-streets-page).
// The page translates its own interface on the client; this only sets <html lang>, title, description,
// canonical/hreflang and og tags, the block between <!--META--> and <!--/META-->.
var pickLang = require('./lab-streets-page').pickLang;

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/harvest/';
var SITE = 'https://dimazvali.com';
var META = {
    ru: {
        title: 'Что растим, кого разводим — сельское хозяйство Грузии на карте',
        desc: 'Поля и стада Грузии по регионам, 2018–2025: виноград, фундук, пшеница, картофель, коровы, овцы и пчёлы на живой карте. И что растёт, что падает и чего не хватает — по данным Геостата.',
        ogTitle: 'Что растим, кого разводим',
        ogDesc: 'Сельское хозяйство Грузии за восемь лет на одной карте: каждая гроздь — тысяча тонн, каждая овца — две тысячи овец.',
    },
    en: {
        title: 'More grapes, fewer cows — the farming of Georgia on a map',
        desc: 'What Georgia grows and keeps, region by region, 2018–2025: grapes, hazelnuts, wheat, potatoes, cattle, sheep and bees on a living map. Plus what is growing, what is shrinking and what runs short, from Geostat data.',
        ogTitle: 'More grapes, fewer cows',
        ogDesc: 'Eight years of Georgian farming on one map: every bunch is a thousand tonnes, every sheep is two thousand sheep.',
    },
    ka: {
        title: 'მეტი ყურძენი, ნაკლები ძროხა — საქართველოს სოფლის მეურნეობა რუკაზე',
        desc: 'რა მოჰყავს და ვის უვლის საქართველო რეგიონების მიხედვით, 2018–2025: ყურძენი, თხილი, ხორბალი, კარტოფილი, ძროხა, ცხვარი და ფუტკარი ცოცხალ რუკაზე. რა იზრდება, რა მცირდება და რა არ ჰყოფნის — საქსტატის მონაცემებით.',
        ogTitle: 'მეტი ყურძენი, ნაკლები ძროხა',
        ogDesc: 'საქართველოს სოფლის მეურნეობის რვა წელი ერთ რუკაზე: ყოველი მტევანი ათასი ტონაა, ყოველი ცხვარი — ორი ათასი.',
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
        '<meta property="og:image" content="' + SITE + '/lab/thumbs/harvest.webp">',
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
