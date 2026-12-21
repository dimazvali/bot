// The "A letter in a snowflake" (dimazvali.com/lab/snow/) tile in the photo feeds: which of the three looks
// to show and where. In season only, 1 December – 14 January by Tbilisi time. Markup: +snowCard in views/photo-v2/mixins.pug.
var KINDS = ['paper', 'beams', 'letter'];
// shoots with a look of their own: paw prints next to the march for the street dogs
var BY_SHOOT = { 'stray-dogs-march': 'paws' };
var SLOT = 8; // after the Instagram tile (4), before the subscription one (13)

function inSeason(now) {
    var d = new Date((now || Date.now()) + 4 * 3600 * 1000), m = d.getUTCMonth(), day = d.getUTCDate();
    return m === 11 || (m === 0 && day <= 14);
}

// → { kind, at } — put the tile before the photo number `at`; null = no tile
function pick(count, now, random, shoot) {
    if (!inSeason(now) || count <= SLOT) return null;
    if (Object.hasOwn(BY_SHOOT, shoot || '')) return { kind: BY_SHOOT[shoot], at: SLOT };
    return { kind: KINDS[Math.floor((random || Math.random)() * KINDS.length)], at: SLOT };
}

module.exports = { KINDS: KINDS, BY_SHOOT: BY_SHOOT, SLOT: SLOT, inSeason: inSeason, pick: pick };
