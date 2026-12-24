// /lab/snowflake/ — a static page (public/lab/snowflake/index.html) whose <head> is served in the
// visitor's language: ?lang=ru|en|ka, else Accept-Language, else Russian (pickLang from lab-streets-page).
// The page translates its own interface on the client; this only sets <html lang>, title, description,
// canonical/hreflang and og tags, the block between <!--META--> and <!--/META-->.
var pickLang = require('./lab-streets-page').pickLang;

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/snowflake/';
var SITE = 'https://dimazvali.com';
var META = {
    ru: {
        title: 'Вырасти снежинку — в облаках над любой точкой Земли или в своей погоде',
        desc: 'Снежинка растёт по модели Гравнера–Гриффита в настоящем профиле атмосферы над выбранным местом: родится в облаке, упадёт сквозь слои и долетит снегом, растает в дождь или испарится. Или своя погода: наклон телефона — температура, дыхание в микрофон — влага, тряска — ветер.',
        ogTitle: 'Вырасти снежинку',
        ogDesc: 'Снежинка из настоящих облаков над любой точкой Земли — или из вашего дыхания и наклона телефона.',
    },
    en: {
        title: 'Grow a snowflake — in the clouds over any place on Earth, or in your own weather',
        desc: 'A snowflake grows by the Gravner–Griffeath model in the real atmosphere over the place you pick: born in a cloud, it falls through the layers and lands as snow, melts into rain or sublimates. Or your own weather: tilt the phone for temperature, breathe into the microphone for moisture, shake it for wind.',
        ogTitle: 'Grow a snowflake',
        ogDesc: 'A snowflake from the real clouds over any place on Earth, or from your breath and the tilt of your phone.',
    },
    ka: {
        title: 'გაზარდე ფიფქი — ღრუბლებში დედამიწის ნებისმიერი ადგილის თავზე ან შენს ამინდში',
        desc: 'ფიფქი გრავნერ–გრიფიტის მოდელით იზრდება ნამდვილ ატმოსფეროში არჩეული ადგილის თავზე: ღრუბელში იბადება, ფენებში ვარდება და თოვლად ჩამოდის, წვიმად დნება ან ორთქლდება. ან შენი ამინდი: ტელეფონის დახრა — ტემპერატურა, სუნთქვა მიკროფონში — ტენი, შენჯღრევა — ქარი.',
        ogTitle: 'გაზარდე ფიფქი',
        ogDesc: 'ფიფქი ნამდვილი ღრუბლებიდან დედამიწის ნებისმიერი ადგილის თავზე — ან შენი სუნთქვიდან და ტელეფონის დახრიდან.',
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
        '<meta property="og:image" content="' + SITE + '/lab/thumbs/snowflake.webp">',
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
