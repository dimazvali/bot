// /lab/prospect/ — a static page (public/lab/prospect/index.html) whose <head> is served in the
// visitor's language: ?lang=ru|en|ka, else Accept-Language, else Russian (pickLang from lab-streets-page).
// The page translates its own interface on the client; this only sets <html lang>, title, description,
// canonical/hreflang and og tags, the block between <!--META--> and <!--/META-->.
var pickLang = require('./lab-streets-page').pickLang;

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/prospect/';
var SITE = 'https://dimazvali.com';
var META = {
    ru: {
        title: 'Разведка недр — морской бой под землёй, на рудах Грузии',
        desc: 'Трёхмерный морской бой в виде геологоразведки: найдите в толще марганец Чиатуры, медь Маднеули, уголь Ткибули, золото Сакдриси и мышьяк Лухуми. Пласты лежат горизонтально, жилы уходят вглубь. Игра с компьютером или с другом по ссылке.',
        ogTitle: 'Разведка недр',
        ogDesc: 'Морской бой под землёй: найдите все залежи — от чиатурского марганца до золота Сакдриси.',
    },
    en: {
        title: 'Prospecting — battleship underground, on the ores of Georgia',
        desc: 'Three-dimensional battleship as a mineral survey: find Chiatura manganese, Madneuli copper, Tkibuli coal, Sakdrisi gold and Lukhumi arsenic in a block of rock. Seams lie flat, veins go down. Play the computer or a friend by link.',
        ogTitle: 'Prospecting',
        ogDesc: 'Battleship underground: find every deposit, from Chiatura manganese to Sakdrisi gold.',
    },
    ka: {
        title: 'წიაღის ძიება — საზღვაო ბრძოლა მიწის ქვეშ, საქართველოს მადნებზე',
        desc: 'სამგანზომილებიანი საზღვაო ბრძოლა გეოლოგიური ძიების სახით: იპოვეთ ქანში ჭიათურის მარგანეცი, მადნეულის სპილენძი, ტყიბულის ქვანახშირი, საყდრისის ოქრო და ლუხუმის დარიშხანი. ფენები ჰორიზონტალურად წევს, ძარღვები სიღრმეში მიდის. ითამაშეთ კომპიუტერთან ან მეგობართან ბმულით.',
        ogTitle: 'წიაღის ძიება',
        ogDesc: 'საზღვაო ბრძოლა მიწის ქვეშ: იპოვეთ ყველა საბადო, ჭიათურის მარგანეციდან საყდრისის ოქრომდე.',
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
        '<meta property="og:image" content="' + SITE + '/lab/thumbs/prospect.webp">',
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
