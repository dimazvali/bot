'use strict';
// Photos of done chores on home.dimazvali.com: the cat with food, the watered ficus. Kept as WebP in
// Firestore (homePhotos/{id}, one picture and its thumbnail per document) and served by /photo/…
// only to people of the same calendar. The occurrence lists them as photos: [{ id, uid, at }].
var crypto = require('crypto');
var sharp = require('sharp');
var data = require('./home-data');

var _db = null;
function init(db) { _db = db; }
function files() { return _db.collection('homePhotos'); }

var THUMB = 240;
var ROOM = 950000; // a Firestore document holds at most 1 MiB
// tried one after another until the picture fits
var STEPS = [{ side: 1600, quality: 80 }, { side: 1280, quality: 72 }, { side: 960, quality: 65 }];

function inputError(message) {
  var e = new Error(message);
  e.input = true;
  return e;
}

// buffer: any picture sharp can read → { image, thumb }
async function encode(buffer) {
  var src;
  try { src = await sharp(buffer, { limitInputPixels: 60e6 }).rotate().toBuffer(); } catch (e) {
    throw inputError('Фото не загрузилось. Попробуйте другое.');
  }
  var thumb = await sharp(src).resize(THUMB, THUMB, { fit: 'cover' }).webp({ quality: 70 }).toBuffer();
  for (var s of STEPS) {
    var image = await sharp(src).resize(s.side, s.side, { fit: 'inside', withoutEnlargement: true }).webp({ quality: s.quality }).toBuffer();
    if (image.length + thumb.length <= ROOM) return { image: image, thumb: thumb };
  }
  throw inputError('Фото не загрузилось. Попробуйте другое.');
}

// The picture is saved first and listed on the chore second: if listing fails (the chore is gone,
// it is too early, six photos already), the picture goes away again.
async function add(occ, uid, buffer, tz, now) {
  if ((occ.photos || []).length >= data.LIMITS.photos) throw inputError('У дела уже 6 фото, это максимум.');
  var pic = await encode(buffer);
  var id = crypto.randomBytes(10).toString('hex');
  await files().doc(id).set({ calendarId: occ.calendarId, occId: occ.id, uid: uid, image: pic.image, thumb: pic.thumb, createdAt: now || Date.now() });
  try { return await data.attachPhoto(occ.id, { id: id, uid: uid }, tz, now); } catch (e) {
    await files().doc(id).delete();
    throw e;
  }
}

// Whoever added the photo, or the owner of the calendar.
async function remove(occ, photoId, uid, role) {
  var p = (occ.photos || []).find(function(x) { return x.id === photoId; });
  if (!p) throw inputError('Этого фото больше нет.');
  if (p.uid !== uid && role !== 'owner') throw inputError('Удалить фото может тот, кто его добавил, или автор календаря.');
  await data.detachPhoto(occ.id, photoId);
  await files().doc(photoId).delete();
}

// → { calendarId, image, thumb } | null
async function read(id) {
  if (!/^[a-f0-9]{20}$/.test(String(id))) return null;
  var doc = await files().doc(id).get();
  return doc.exists ? doc.data() : null;
}

// For Telegram, which takes JPEG for sure. → [Buffer], pictures that are gone are skipped
async function jpegs(ids) {
  var out = [];
  for (var id of ids) {
    var f = await read(id);
    if (f) out.push(await sharp(f.image).jpeg({ quality: 85 }).toBuffer());
  }
  return out;
}

module.exports = { init: init, add: add, remove: remove, read: read, jpegs: jpegs };
