// /lab/snow/ — a static page (public/lab/snow/index.html) whose <head> is served in the
// visitor's language: ?lang=ru|en|ka, else Accept-Language, else Russian (pickLang from lab-streets-page).
// The page translates its own interface on the client; this only sets <html lang>, title, description,
// canonical/hreflang and og tags, the block between <!--META--> and <!--/META-->.
var pickLang = require('./lab-streets-page').pickLang;

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/snow/';
var SITE = 'https://dimazvali.com';
var META = {
    ru: {
        title: 'Снежинка с письмом — новогоднее пожелание, вырезанное из бумаги',
        desc: 'Напишите новогоднее пожелание, и оно станет прорезями в бумажной снежинке. Отправьте её сложенной: получатель развернёт лист и прочитает. Текст читается даже с картинки.',
        ogTitle: 'Снежинка с письмом',
        ogDesc: 'Бумажная снежинка, в которой вырезано пожелание. Разверните и прочитайте или вырежьте свою.',
    },
    en: {
        title: 'A letter in a snowflake — a New Year wish cut out of paper',
        desc: 'Write a New Year wish and it becomes the cuts in a paper snowflake. Send it folded: your friend unfolds the sheet and reads it. The text can be read even from a picture.',
        ogTitle: 'A letter in a snowflake',
        ogDesc: 'A paper snowflake with a wish cut into it. Unfold it and read, or cut your own.',
    },
    ka: {
        title: 'წერილი ფიფქში — ქაღალდისგან ამოჭრილი საახალწლო სურვილი',
        desc: 'დაწერეთ საახალწლო სურვილი და ის ქაღალდის ფიფქის ჭრილებად იქცევა. გაგზავნეთ დაკეცილი: მიმღები გაშლის და წაიკითხავს. ტექსტი სურათიდანაც იკითხება.',
        ogTitle: 'წერილი ფიფქში',
        ogDesc: 'ქაღალდის ფიფქი, რომელშიც სურვილია ამოჭრილი. გაშალეთ და წაიკითხეთ ან ამოჭერით თქვენი.',
    },
};

// A link someone sent: /lab/snow/?s=paper|beams|letter[&l=en|ka]#<the greeting>. The greeting stays after
// the # and never gets here; s and l only dress the preview in the messenger (l: the sender's language,
// a crawler has none of its own). What the page shows is decided by the code after the #.
var SENT = {
    ru: { snow: 'Вам прислали снежинку', letter: 'Вам прислали букву ღ', desc: 'Внутри пожелание. Откройте, чтобы прочитать.' },
    en: { snow: 'Someone sent you a snowflake', letter: 'Someone sent you the letter ღ', desc: 'There is a wish inside. Open it to read.' },
    ka: { snow: 'ფიფქი გამოგიგზავნეს', letter: 'ასო ღ გამოგიგზავნეს', desc: 'შიგნით სურვილია. გახსენით და წაიკითხეთ.' },
};
var STYLES = ['paper', 'beams', 'letter'];

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
// the Russian version is the bare address, as in /sitemap.xml
function url(lang) { return SITE + PATH + (lang && lang !== 'ru' ? '?lang=' + lang : ''); }

function render(html, lang, query) {
    var m = META[lang], style = query && STYLES.indexOf(query.s) >= 0 ? query.s : null;
    var sent = style && SENT[LANGS.indexOf(query.l) >= 0 ? query.l : lang];
    var head = [
        '<title>' + esc(m.title) + '</title>',
        '<meta name="description" content="' + esc(m.desc) + '">',
        '<meta property="og:title" content="' + esc(sent ? sent[style === 'letter' ? 'letter' : 'snow'] : m.ogTitle) + '">',
        '<meta property="og:description" content="' + esc(sent ? sent.desc : m.ogDesc) + '">',
        '<meta property="og:type" content="website">',
        '<meta property="og:image" content="' + SITE + '/lab/snow/og-' + (style || 'paper') + '.jpg">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta property="og:url" content="' + esc(style ? SITE + PATH + '?s=' + style + (LANGS.indexOf(query.l) >= 0 ? '&l=' + query.l : '') : url(lang)) + '">',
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
