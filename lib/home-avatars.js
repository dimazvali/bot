'use strict';
// Profile pictures of home.dimazvali.com. Kept as small WebP files in Firestore (homeAvatars/{uid}) and
// served by /avatar/…, so that nobody's browser asks Google or Telegram for them.
// `avatar` of a user: undefined = never looked for, null = nothing found, false = removed by the person,
// otherwise the version that is part of the address.
var axios = require('axios');
var crypto = require('crypto');
var sharp = require('sharp');
var users = require('./home-users');
var bot = require('./home-bot');

var _db = null;
function init(db) { _db = db; }
function files() { return _db.collection('homeAvatars'); }

var SIZE = 256;
var TONES = 5; // .tone-0 … .tone-4 in style.css

// buffer: any picture sharp can read; throws when it cannot
async function save(uid, buffer) {
  var webp = await sharp(buffer, { limitInputPixels: 50e6 }).rotate().resize(SIZE, SIZE, { fit: 'cover' }).webp({ quality: 82 }).toBuffer();
  var version = crypto.createHash('sha256').update(webp).digest('hex').slice(0, 12);
  await files().doc(uid).set({ image: webp, version: version });
  await users.setAvatar(uid, version);
  return version;
}

async function remove(uid) {
  await users.setAvatar(uid, false);
  await files().doc(uid).delete();
}

// → Buffer | null. An old version in the address finds nothing.
async function read(uid, version) {
  if (!/^[A-Za-z0-9]+$/.test(uid)) return null;
  var doc = await files().doc(uid).get();
  var file = doc.exists ? doc.data() : null;
  return file && file.version === version ? file.image : null;
}

async function download(url) {
  var r = await axios.get(url, { responseType: 'arraybuffer', timeout: 10000, maxContentLength: 5e6 });
  return Buffer.from(r.data);
}

// Looks for a picture in the linked accounts. Not awaited by the pages and never throws.
// again: also when nothing was found before (another account has just been linked)
var looking = {};
async function find(user, again) {
  if (user.avatar !== undefined && !(again && user.avatar === null)) return;
  if (looking[user.id]) return;
  looking[user.id] = true;
  try {
    var image = null;
    // Google gives 96 pixels unless asked for more
    if (user.picture) image = await download(user.picture.replace(/=s\d+-c$/, '=s' + SIZE + '-c')).catch(function() { return null; });
    if (!image && user.tgUserId) image = await bot.profilePhoto(user.tgUserId);
    if (image) await save(user.id, image);
    else await users.setAvatar(user.id, null);
  } catch (e) { console.error('[home-avatars]', e.message); }
  delete looking[user.id];
}

// What a page needs to draw a person: the picture, or a letter on a colour that stays with them.
function view(user) {
  var sum = 0;
  for (var i = 0; i < user.id.length; i++) sum += user.id.charCodeAt(i);
  return {
    url: user.avatar ? '/avatar/' + user.id + '/' + user.avatar : null,
    letter: (Array.from(user.name || '')[0] || '?').toUpperCase(),
    tone: sum % TONES,
  };
}

module.exports = { init: init, save: save, remove: remove, read: read, find: find, view: view };
