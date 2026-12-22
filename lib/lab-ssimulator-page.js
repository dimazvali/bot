// /lab/ssimulator/ — a static page (public/lab/ssimulator/index.html) whose <head> is served in the
// visitor's language: ?lang=ru|en|ka, else Accept-Language, else Russian (pickLang from lab-streets-page).
// The page translates its own interface on the client; this only sets <html lang>, title, description,
// canonical/hreflang and og tags, the block between <!--META--> and <!--/META-->.
var pickLang = require('./lab-streets-page').pickLang;

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/ssimulator/';
var SITE = 'https://dimazvali.com';
var META = {
    ru: {
        title: 'Ссимулятор — попади в писсуар, будучи очень пьяным',
        desc: 'Пиксельная игра для телефона: вы управляете очень пьяным человеком, который пытается попасть в писсуар. Он качается, икает и шатается, а вы целитесь наклоном телефона. Три уровня: пара бокалов, супра, тамада.',
        ogTitle: 'Ссимулятор',
        ogDesc: 'Очень пьяный человек, писсуар и ваш телефон вместо прицела.',
    },
    en: {
        title: 'Pissimulator — hit the urinal while very drunk',
        desc: 'A pixel-art phone game: you steer a very drunk man trying to hit the urinal. He sways, hiccups and stumbles, and you aim by tilting the phone. Three levels: a couple of glasses, supra, tamada.',
        ogTitle: 'Pissimulator',
        ogDesc: 'A very drunk man, a urinal, and your phone for a sight.',
    },
    ka: {
        title: 'ფსიმულატორი — მოარტყით პისუარს ძალიან მთვრალმა',
        desc: 'პიქსელური თამაში ტელეფონისთვის: მართავთ ძალიან მთვრალ კაცს, რომელიც პისუარს ცდილობს მოარტყას. ის ქანაობს, სლოკინებს და ტორტმანებს, თქვენ კი ტელეფონის დახრით უმიზნებთ. სამი დონე: ორი ჭიქა, სუფრა, თამადა.',
        ogTitle: 'ფსიმულატორი',
        ogDesc: 'ძალიან მთვრალი კაცი, პისუარი და თქვენი ტელეფონი სამიზნედ.',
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
        '<meta property="og:image" content="' + SITE + '/lab/thumbs/ssimulator.webp">',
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
