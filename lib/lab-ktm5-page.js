// /lab/ktm-5/ — a static page (public/lab/ktm-5/index.html) whose <head> is served in the visitor's
// language: ?lang=ru|en|ka, else Accept-Language, else Russian (pickLang from lab-streets-page).
// The page translates its interface and parts catalogue on the client (i18n/<lang>.js); this only sets
// <html lang>, title, description, canonical/hreflang and og tags, the block between <!--META--> and <!--/META-->.
var pickLang = require('./lab-streets-page').pickLang;

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/ktm-5/';
var SITE = 'https://dimazvali.com';
var META = {
    ru: {
        title: 'КТМ-5 в разобранном виде — трамвай 71-605',
        desc: 'Интерактивная взрыв-схема трамвая 71-605 (КТМ-5М3) по заводскому техническому описанию 1986 года: зачем нужен и как устроен каждый агрегат — кузов, тележки, тяговые двигатели, карданы, редукторы, тормоза, токоприёмник.',
        ogTitle: 'КТМ-5 в разобранном виде',
        ogDesc: 'Трамвай 71-605 по заводским чертежам: разберите вагон до колёсных пар и узнайте, зачем нужна каждая деталь.',
    },
    en: {
        title: 'KTM-5 taken apart — the 71-605 tram',
        desc: 'An interactive exploded view of the 71-605 (KTM-5M3) tram, built from the 1986 factory technical description: what every unit is for and how it works — body, bogies, traction motors, cardan shafts, gearboxes, brakes, pantograph. The car ran in Tbilisi from 1986 to 2006.',
        ogTitle: 'KTM-5 taken apart',
        ogDesc: 'The 71-605 tram from its factory drawings: take the car apart down to the wheelsets and see what every part is for.',
    },
    ka: {
        title: 'KTM-5 დაშლილი სახით — ტრამვაი 71-605',
        desc: 'ტრამვაი 71-605-ის (KTM-5M3) ინტერაქტიური დაშლილი სქემა 1986 წლის ქარხნული ტექნიკური აღწერილობის მიხედვით: რისთვის არის საჭირო და როგორ არის მოწყობილი ყოველი აგრეგატი — ძარა, ურიკები, წევის ძრავები, კარდნები, რედუქტორები, მუხრუჭები, დენის მიმღები. ვაგონი თბილისში 1986–2006 წლებში დადიოდა.',
        ogTitle: 'KTM-5 დაშლილი სახით',
        ogDesc: 'ტრამვაი 71-605 ქარხნული ნახაზების მიხედვით: დაშალეთ ვაგონი თვლის წყვილებამდე და გაიგეთ, რისთვის არის საჭირო ყოველი დეტალი.',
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
