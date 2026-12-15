// /lab/toponyms/ — a static page (public/lab/toponyms/index.html) whose <head> is served in the visitor's
// language: ?lang=ru|en|ka, else Accept-Language, else Russian (pickLang from lab-streets-page).
// A word page (?w=<slug>, the slug from the word's English gloss) gets its own title and description:
// how many places hide the word, with a few names and their literal translations. The page translates
// itself on the client; this sets <html lang>, title, description, canonical/hreflang and og tags, the block
// between <!--META--> and <!--/META-->.
var pickLang = require('./lab-streets-page').pickLang;

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/toponyms/';
var SITE = 'https://dimazvali.com';
var META = {
    ru: {
        title: 'Что в имени — грузинские топонимы',
        desc: 'Игра про грузинские названия: выпадает слово — волк, сыр, бурка, девять, — а на карте загораются сёла, горы, реки и перевалы Грузии, в названиях которых оно спрятано.',
        ogTitle: 'Что в имени',
        ogDesc: 'Где в Грузии живут волк, сыр и бурка: слова, спрятанные в названиях сёл, гор и рек.',
    },
    en: {
        title: "What's in a name — Georgian place names",
        desc: 'A game about Georgian place names: draw a word — wolf, cheese, felt cloak, nine — and the map lights up the villages, peaks, rivers and passes of Georgia that hide it in their names.',
        ogTitle: "What's in a name",
        ogDesc: 'Where in Georgia the wolf, the cheese and the felt cloak live: words hidden in the names of villages, peaks and rivers.',
    },
    ka: {
        title: 'რა არის სახელში — ქართული ტოპონიმები',
        desc: 'თამაში ქართულ გეოგრაფიულ სახელებზე: ამოგივარდებათ სიტყვა — მგელი, ყველი, ნაბადი, ცხრა — და რუკაზე აინთება საქართველოს სოფლები, მთები, მდინარეები და უღელტეხილები, რომელთა სახელშიც ის იმალება.',
        ogTitle: 'რა არის სახელში',
        ogDesc: 'სად ცხოვრობენ საქართველოში მგელი, ყველი და ნაბადი: სიტყვები სოფლების, მთებისა და მდინარეების სახელებში.',
    },
};
var NAME = { ru: 'Что в имени', en: "What's in a name", ka: 'რა არის სახელში' };

// the same transliteration as the page
var TR = {
    en: { ა: 'a', ბ: 'b', გ: 'g', დ: 'd', ე: 'e', ვ: 'v', ზ: 'z', თ: 't', ი: 'i', კ: 'k', ლ: 'l', მ: 'm', ნ: 'n', ო: 'o', პ: 'p', ჟ: 'zh', რ: 'r', ს: 's', ტ: 't', უ: 'u', ფ: 'p', ქ: 'k', ღ: 'gh', ყ: 'q', შ: 'sh', ჩ: 'ch', ც: 'ts', ძ: 'dz', წ: 'ts', ჭ: 'ch', ხ: 'kh', ჯ: 'j', ჰ: 'h' },
    ru: { ა: 'а', ბ: 'б', გ: 'г', დ: 'д', ე: 'е', ვ: 'в', ზ: 'з', თ: 'т', ი: 'и', კ: 'к', ლ: 'л', მ: 'м', ნ: 'н', ო: 'о', პ: 'п', ჟ: 'ж', რ: 'р', ს: 'с', ტ: 'т', უ: 'у', ფ: 'п', ქ: 'к', ღ: 'г', ყ: 'к', შ: 'ш', ჩ: 'ч', ც: 'ц', ძ: 'дз', წ: 'ц', ჭ: 'ч', ხ: 'х', ჯ: 'дж', ჰ: 'х' },
};
function translit(s, lang) {
    var m = TR[lang];
    return s.split(/(\s+|-)/).map(function (w) {
        var out = Array.from(w).map(function (ch) { return m[ch] != null ? m[ch] : ch; }).join('');
        return out.charAt(0).toUpperCase() + out.slice(1);
    }).join('');
}
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function plural(n, f) { var a = n % 10, b = n % 100; return f[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? 1 : 2]; }
// the word's slug in ?w=, as the page makes it
function slug(e) { return e.en.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z]+/g, '-').replace(/^-|-$/g, ''); }

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function url(lang, w) {
    var q = [];
    if (w) q.push('w=' + w);
    if (lang && lang !== 'ru') q.push('lang=' + lang);   // the Russian version is the address without lang, as in /sitemap.xml
    return SITE + PATH + (q.length ? '?' + q.join('&') : '');
}

// title and description of one word page
function wordMeta(data, e, lang) {
    var places = e.hits.map(function (i) { return data.places[i]; });
    var seen = {}, uniq = places.filter(function (p) { return !seen[p[0]] && (seen[p[0]] = 1); });
    // names with a translation first, then the rest, three in all
    var ex = uniq.filter(function (p) { return p[6]; }).concat(uniq.filter(function (p) { return !p[6]; })).slice(0, 3);
    var n = e.hits.length;
    if (lang === 'ka') {
        return {
            title: e.ka + ' ქართულ გეოგრაფიულ სახელებში — ' + NAME.ka,
            desc: n + ' ადგილი საქართველოში, რომლის სახელშიც „' + e.ka + '“ იმალება: ' + ex.map(function (p) { return p[0]; }).join(', ') + ' — და სხვები რუკაზე.',
            ogTitle: e.ka + ' — ' + NAME.ka,
        };
    }
    var word = lang === 'ru' ? e.ru : e.en;
    var names = ex.map(function (p) {
        var g = p[6] ? (lang === 'ru' ? ' «' + p[6][0] + '»' : ' “' + p[6][1] + '”') : '';
        return translit(p[0], lang) + g;
    }).join(', ');
    if (lang === 'ru') {
        return {
            title: cap(word) + ' в грузинских названиях — ' + NAME.ru,
            desc: n + ' ' + plural(n, ['место', 'места', 'мест']) + ' в Грузии, в названии которых спрятано слово «' + word + '» (' + e.ka + '): ' + names + ' — и остальные на карте.',
            ogTitle: cap(word) + ' — ' + NAME.ru,
        };
    }
    return {
        title: cap(word) + ' in Georgian place names — ' + NAME.en,
        desc: n + (n === 1 ? ' place' : ' places') + ' in Georgia whose names hide the word “' + word + '” (' + e.ka + '): ' + names + ' — and the rest on the map.',
        ogTitle: cap(word) + ' — ' + NAME.en,
    };
}

function create(data) {
    var bySlug = new Map(data.deck.map(function (e) { return [slug(e), e]; }));

    // w: the ?w= slug or null; an unknown slug gives the page's own head
    function render(html, lang, w) {
        var e = w ? bySlug.get(w) : null;
        var key = e ? slug(e) : null;
        var m = Object.assign({}, META[lang], e ? wordMeta(data, e, lang) : {});
        if (e) m.ogDesc = m.desc;
        var head = [
            '<title>' + esc(m.title) + '</title>',
            '<meta name="description" content="' + esc(m.desc) + '">',
            '<meta property="og:title" content="' + esc(m.ogTitle) + '">',
            '<meta property="og:description" content="' + esc(m.ogDesc) + '">',
            '<meta property="og:type" content="website">',
            '<meta property="og:url" content="' + esc(url(lang, key)) + '">',
            '<meta property="og:locale" content="' + { ru: 'ru_RU', en: 'en_US', ka: 'ka_GE' }[lang] + '">',
            '<link rel="canonical" href="' + esc(url(lang, key)) + '">',
        ].concat(LANGS.map(function (l) { return '<link rel="alternate" hreflang="' + l + '" href="' + esc(url(l, key)) + '">'; }))
            .concat(['<link rel="alternate" hreflang="x-default" href="' + esc(url(null, key)) + '">']);
        return html
            .replace(/<html lang="[^"]*">/, '<html lang="' + lang + '">')
            .replace(/<!--META-->[\s\S]*?<!--\/META-->/, head.join('\n'));
    }

    // for /sitemap.xml, already XML-escaped
    function sitemapPaths() {
        var out = [PATH, PATH + '?lang=en', PATH + '?lang=ka'];
        bySlug.forEach(function (e, w) {
            LANGS.forEach(function (l) { out.push(esc(url(l, w).slice(SITE.length))); });
        });
        return out;
    }

    return { render: render, sitemapPaths: sitemapPaths };
}

function lang(req) {
    return pickLang(req.query, function (l) { return req.acceptsLanguages(l); }, !!req.get('accept-language'), LANGS);
}

module.exports = { LANGS: LANGS, PATH: PATH, create: create, lang: lang, url: url, slug: slug };
