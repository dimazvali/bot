'use strict';
// Link preview of an invitation: the name and the dates of the calendar on a ready background
// (public/images/home/og-invite-*.png, drawn by scripts/home/og.js). sharp sets the text with Pango from
// the bundled fonts, so nothing depends on the fonts of the server.
var crypto = require('crypto');
var path = require('path');
var sharp = require('sharp');

var FONT = path.join(__dirname, '../assets/fonts/home/Onest.ttf');
var GEORGIAN = path.join(__dirname, '../assets/fonts/blackout/NotoSansGeorgian.ttf');
var WIDTH = 540;
var TOP = 150; // below the logo
var BOTTOM = 570;
var GAP = 32;

function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

async function run(text, weight, size, color, spacing, lineHeight) {
  var r = await sharp({ text: {
    text: '<span foreground="' + color + '" letter_spacing="' + Math.round(spacing * size * 1024) + '" line_height="' + lineHeight + '">' + esc(text) + '</span>',
    font: 'Onest ' + weight + ' ' + size, fontfile: FONT, rgba: true, dpi: 72, width: WIDTH, wrap: 'word-char',
  } }).png().toBuffer({ resolveWithObject: true });
  return { input: r.data, width: r.info.width, height: r.info.height };
}

// A font file becomes available for fallback once it has been used: Onest has no Georgian letters.
var _georgian = null;
function georgian() {
  _georgian = _georgian || sharp({ text: { text: 'ა', font: 'Noto Sans Georgian 20', fontfile: GEORGIAN } }).png().toBuffer().catch(function() {});
  return _georgian;
}

// cal: { name, period } → JPEG
async function render(cal, lang) {
  await georgian();
  // no colour font is bundled: an emoji would turn into an empty box
  var name = cal.name.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}‍️]/gu, '').replace(/\s+/g, ' ').trim();
  // without «г.» even the longest period fits one line
  var period = await run(cal.period.replace(/\s?г\./g, ''), 'Medium', 30, '#515e86', 0, 1.2);
  var title = null;
  if (name) {
    for (var size of [72, 62, 52, 44, 36]) {
      title = await run(name, 'SemiBold', size, '#1d2b50', -.04, .92);
      if (title.height + GAP + period.height <= BOTTOM - TOP) break;
    }
  }
  var height = (title ? title.height + GAP : 0) + period.height;
  var top = Math.round(TOP + (BOTTOM - TOP - height) / 2);
  var layers = [{ input: period.input, left: 60, top: top + height - period.height }];
  if (title) layers.push({ input: title.input, left: 60, top: top });
  return sharp(path.join(__dirname, '../public/images/home/og-invite-' + lang + '.png')).composite(layers)
    .jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer();
}

// Part of the address: messengers keep a preview for long, a renamed calendar needs a new one.
function version(cal, lang) { return crypto.createHash('sha256').update([cal.name, cal.period, lang].join('\n')).digest('hex').slice(0, 10); }

var cache = new Map();
function image(cal, lang) {
  var key = version(cal, lang);
  if (!cache.has(key)) {
    if (cache.size >= 50) cache.delete(cache.keys().next().value);
    var made = render(cal, lang);
    cache.set(key, made);
    made.catch(function() { cache.delete(key); });
  }
  return cache.get(key);
}

module.exports = { image: image, version: version };
