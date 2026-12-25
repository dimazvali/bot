// /lab/dogs/ — Bark & Order, a static page (public/lab/dogs/index.html, the game built from scripts/lab-dogs)
// whose <head> is served in the visitor's language: ?lang=ru|en|ka, else Accept-Language, else English
// (pickLang from lab-streets-page; English, not Russian, when there is no Accept-Language: link previews and crawlers). The game translates its own interface on the client; this only sets
// <html lang>, title, description, canonical/hreflang and og tags, the block between <!--META--> and <!--/META-->.
var pickLang = require('./lab-streets-page').pickLang;

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/dogs/';
var SITE = 'https://dimazvali.com';
var META = {
    ru: {
        title: 'Bark & Order — выведи стаю: двор в Сололаки и проспект Руставели',
        desc: 'Пошаговая тактика в Тбилиси: за десять ходов выведи трёх собак из двора мимо двух патрульных, доведи их от озера Лиси до приюта, а потом пройди весь проспект Руставели в тумане войны.',
        ogTitle: 'Bark & Order — выведи стаю',
        ogDesc: 'Три собаки, двор в Сололаки, дорога в приют у озера Лиси и весь проспект Руставели в тумане войны. Пошаговая тактика.',
    },
    en: {
        title: 'Bark & Order — get the pack out: a Sololaki courtyard and Rustaveli Avenue',
        desc: 'Turn-based tactics in Tbilisi: in ten turns, get three dogs out of a courtyard past two patrol officers, lead them from Lisi Lake to the shelter, then cross the whole of Rustaveli Avenue in the fog of war.',
        ogTitle: 'Bark & Order — get the pack out',
        ogDesc: 'Three dogs, a Sololaki courtyard, the road to the shelter by Lisi Lake and the whole of Rustaveli Avenue in the fog of war. Turn-based tactics.',
    },
    ka: {
        title: 'Bark & Order — გაიყვანე ხროვა: სოლოლაკის ეზო და რუსთაველის გამზირი',
        desc: 'ნაბიჯ-ნაბიჯ ტაქტიკა თბილისში: ათ სვლაში გაიყვანე სამი ძაღლი ეზოდან ორი პატრულის გვერდით, მიიყვანე ისინი ლისის ტბიდან თავშესაფრამდე, შემდეგ კი გაიარე მთელი რუსთაველის გამზირი ომის ნისლში.',
        ogTitle: 'Bark & Order — გაიყვანე ხროვა',
        ogDesc: 'სამი ძაღლი, სოლოლაკის ეზო, გზა თავშესაფრისკენ ლისის ტბასთან და მთელი რუსთაველის გამზირი ომის ნისლში. ნაბიჯ-ნაბიჯ ტაქტიკა.',
    },
};

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
// the English version is the bare address (x-default), as in /sitemap.xml
function url(lang) { return SITE + PATH + (lang && lang !== 'en' ? '?lang=' + lang : ''); }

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
    if (!req.query.lang && !req.get('accept-language')) return 'en';
    return pickLang(req.query, function (l) { return req.acceptsLanguages(l); }, !!req.get('accept-language'), LANGS);
}

module.exports = { LANGS: LANGS, PATH: PATH, render: render, lang: lang, url: url };
