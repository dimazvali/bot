// The "A letter in a snowflake" (dimazvali.com/lab/snow/) tile in the photo feeds: which of the three looks
// to show and where. In season only, 1 December – 14 January by Tbilisi time. Markup: +snowCard in views/photo-v2/mixins.pug.
var KINDS = ['paper', 'beams', 'letter'];
var SLOT = 8; // after the Instagram tile (4), before the subscription one (13)

function inSeason(now) {
    var d = new Date((now || Date.now()) + 4 * 3600 * 1000), m = d.getUTCMonth(), day = d.getUTCDate();
    return m === 11 || (m === 0 && day <= 14);
}

// → { kind, at } — put the tile before the photo number `at`; null = no tile
function pick(count, now, random) {
    if (!inSeason(now) || count <= SLOT) return null;
    return { kind: KINDS[Math.floor((random || Math.random)() * KINDS.length)], at: SLOT };
}

module.exports = { KINDS: KINDS, SLOT: SLOT, inSeason: inSeason, pick: pick };
