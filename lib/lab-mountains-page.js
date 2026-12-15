// /lab/mountains/ — a static page (public/lab/mountains/index.html) whose <head> is served in the
// visitor's language: ?lang=ru|en|ka, else Accept-Language, else Russian (pickLang from lab-streets-page).
// The page translates its own interface on the client; this only sets <html lang>, title, description,
// canonical/hreflang and og tags, the block between <!--META--> and <!--/META-->.
var pickLang = require('./lab-streets-page').pickLang;

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/mountains/';
var SITE = 'https://dimazvali.com';
var META = {
    ru: {
        title: 'Горы Грузии — виды, нарисованные по рельефу',
        desc: 'Самые знаменитые горные виды Грузии — Казбек от Гергети, Ушба с Корульди, Шхара из Ушгули, Чаухи, Тетнульди — нарисованные по настоящему рельефу, и игра: угадайте, откуда открывается вид.',
        ogTitle: 'Горы Грузии',
        ogDesc: 'Знаменитые горные виды Грузии, нарисованные по настоящему рельефу, и игра «Где это?».',
    },
    en: {
        title: 'Mountains of Georgia — famous views drawn from the terrain',
        desc: 'The most famous mountain views of Georgia — Kazbek from Gergeti, Ushba from Koruldi, Shkhara from Ushguli, Chaukhi, Tetnuldi — drawn from the real terrain, plus a game: guess where the view is from.',
        ogTitle: 'Mountains of Georgia',
        ogDesc: "Georgia's famous mountain views drawn from the real terrain, and a “Where is it?” game.",
    },
    ka: {
        title: 'საქართველოს მთები — ცნობილი ხედები, რელიეფით დახატული',
        desc: 'საქართველოს ყველაზე ცნობილი მთის ხედები — ყაზბეგი გერგეტიდან, უშბა კორულდიდან, შხარა უშგულიდან, ჭაუხი, თეთნულდი — ნამდვილი რელიეფით დახატული, და თამაში: გამოიცანით, საიდან იშლება ხედი.',
        ogTitle: 'საქართველოს მთები',
        ogDesc: 'საქართველოს ცნობილი მთის ხედები, ნამდვილი რელიეფით დახატული, და თამაში „სად არის?“.',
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
        '<meta property="og:image" content="' + SITE + '/lab/thumbs/mountains.webp">',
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
