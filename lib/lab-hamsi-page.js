// /lab/hamsi/ — a static page (public/lab/hamsi/index.html) whose <head> is served in the
// visitor's language: ?lang=ru|en|ka, else Accept-Language, else Russian (pickLang from lab-streets-page).
// The page translates its own interface on the client; this only sets <html lang>, title, description,
// canonical/hreflang and og tags, the block between <!--META--> and <!--/META-->.
var pickLang = require('./lab-streets-page').pickLang;

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/hamsi/';
var SITE = 'https://dimazvali.com';
var META = {
    ru: {
        title: 'Хамса идёт — морской бой с рыбой, в Чёрном море у Батуми',
        desc: 'Трёхмерный морской бой про рыбалку: кораблик забрасывает сеть на нужную глубину, а вы ищете косяки хамсы, ставриды, шпрота, пеламиды и барабульки. У каждой рыбы своя глубина, ниже 150 метров — мёртвая сероводородная вода. Игра с компьютером или с другом по ссылке.',
        ogTitle: 'Хамса идёт',
        ogDesc: 'Морской бой с рыбой: забросьте сеть и выловите все косяки, от хамсы до калкана.',
    },
    en: {
        title: 'The anchovy run — battleship with fish, in the Black Sea off Batumi',
        desc: 'Three-dimensional battleship about fishing: a little boat drops its net to the right depth while you hunt for schools of anchovy, horse mackerel, sprat, bonito and red mullet. Every fish keeps to its depth, and below 150 metres the water is dead with hydrogen sulphide. Play the computer or a friend by link.',
        ogTitle: 'The anchovy run',
        ogDesc: 'Battleship with fish: cast the net and catch every school, from anchovy to turbot.',
    },
    ka: {
        title: 'ქაფშია მოდის — საზღვაო ბრძოლა თევზით, შავ ზღვაში ბათუმთან',
        desc: 'სამგანზომილებიანი საზღვაო ბრძოლა თევზაობაზე: გემი ბადეს საჭირო სიღრმეზე უშვებს, თქვენ კი ქაფშიის, სტავრიდის, შპროტის, პელამიდისა და ბარაბულკას გუნდებს ეძებთ. ყველა თევზს თავისი სიღრმე აქვს, 150 მეტრს ქვემოთ კი წყალი გოგირდწყალბადით მკვდარია. ითამაშეთ კომპიუტერთან ან მეგობართან ბმულით.',
        ogTitle: 'ქაფშია მოდის',
        ogDesc: 'საზღვაო ბრძოლა თევზით: ჩაუშვით ბადე და დაიჭირეთ ყველა გუნდი, ქაფშიიდან კალკანამდე.',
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
        '<meta property="og:image" content="' + SITE + '/lab/thumbs/hamsi.webp">',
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
