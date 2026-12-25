'use strict';
var test = require('node:test');
var assert = require('node:assert');
var C = require('../lib/lab-dogs-corners');

// just enough of Firestore: documents, a collection scan; reads counts the scans, fail breaks the next one
function fakeDb() {
  var data = new Map();
  var db = { data: data, scans: 0, fail: false };
  function ref(coll, id) {
    var k = coll + '/' + id;
    return {
      id: id,
      get: async function () { var v = data.get(k); return { id: id, exists: !!v, data: function () { return v; } }; },
      set: async function (v) { data.set(k, JSON.parse(JSON.stringify(v))); },
      delete: async function () { data.delete(k); },
    };
  }
  db.collection = function (coll) {
    return {
      doc: function (id) { return ref(coll, id); },
      get: async function () {
        db.scans++;
        if (db.fail) { db.fail = false; throw new Error('unavailable'); }
        var docs = [];
        data.forEach(function (v, k) { if (k.indexOf(coll + '/') === 0) docs.push({ id: k.slice(coll.length + 1), data: function () { return v; } }); });
        return { docs: docs };
      },
    };
  };
  return db;
}

test('introduce once, then leave marks under that name', async function () {
  var t = 1000, db = fakeDb(), s = C.create({ db: db, now: function () { return t; } });
  assert.deepStrictEqual(await s.hello({ name: ' ' }), { error: 'name' });
  var me = await s.hello({ name: '  Рыжий   с Вардисубани ' });
  assert.strictEqual(me.name, 'Рыжий с Вардисубани');
  assert.ok(me.token.length >= 20);
  assert.ok(!JSON.stringify([...db.data]).includes(me.token), 'only a hash of the token is stored');

  var r = await s.post({ token: me.token, corner: 'r-120-40', text: 'У Оперы опять сосиски', name: 'Кто-то другой' });
  assert.ok(r.ok);
  assert.strictEqual(r.mark.name, 'Рыжий с Вардисубани', 'the name comes from the introduction, not the request');
  t += 1;
  await s.post({ token: me.token, corner: 'r-120-40', text: 'Проверено' });
  var l = await s.list('r-120-40');
  assert.deepStrictEqual(l.marks.map(function (m) { return m.text; }), ['У Оперы опять сосиски', 'Проверено']);
  assert.ok(!('author' in l.marks[0]), 'the author hash stays on the server');
  assert.deepStrictEqual((await s.list('r-1-1')).marks, []);
  assert.deepStrictEqual((await s.counts()).counts, { 'r-120-40': 2 }, 'boards with marks, for the signs over trees');
});

test('bad corners, tokens, empty texts and links are refused', async function () {
  var s = C.create({ db: fakeDb() });
  var me = await s.hello({ name: 'Бадри' });
  assert.deepStrictEqual(await s.post({ token: me.token, corner: 'r-999-1', text: 'x y' }), { error: 'corner' });
  // Lisi has its own boards, inside its smaller map
  assert.ok((await s.post({ token: me.token, corner: 'l-60-50', text: 'У ворот приюта' })).ok);
  assert.deepStrictEqual(await s.post({ token: me.token, corner: 'l-500-50', text: 'x y' }), { error: 'corner' });
  assert.deepStrictEqual(await s.post({ token: me.token, corner: 'x-1-1', text: 'x y' }), { error: 'corner' });
  assert.deepStrictEqual(await s.post({ token: me.token, corner: '../x', text: 'x y' }), { error: 'corner' });
  assert.deepStrictEqual(await s.post({ token: 'nope-nope-nope-nope', corner: 'r-1-1', text: 'привет' }), { error: 'token' });
  assert.deepStrictEqual(await s.post({ token: me.token, corner: 'r-1-1', text: ' ' }), { error: 'empty' });
  for (var spam of ['заходи на https://x.y', 'пиши в t.me/foo', 'casino.com', 'мой @handle'])
    assert.deepStrictEqual(await s.post({ token: me.token, corner: 'r-1-1', text: spam }), { error: 'link' }, spam);
  assert.deepStrictEqual(await s.hello({ name: 'www.spam' }), { error: 'link' });
  var long = await s.post({ token: me.token, corner: 'r-1-1', text: 'а'.repeat(500) + '<b>' });
  assert.strictEqual(Array.from(long.mark.text).length, C.TEXT_MAX);
  assert.ok(!/[<>]/.test(long.mark.text));
});

test('every mark is shown, served from memory, and comes back from Firestore after a restart', async function () {
  var t = 0, db = fakeDb(), s = C.create({ db: db, now: function () { return t; } });
  var me = await s.hello({ name: 'Гела' });
  for (var i = 0; i < 205; i++) { t = i; await s.post({ token: me.token, corner: 'r-5-5', text: 'метка ' + i }); }
  t = 300;
  var other = await s.post({ token: me.token, corner: 'r-6-6', text: 'другой угол' });
  assert.strictEqual((await s.list('r-5-5')).marks.length, 205, 'no limit');
  await s.list('r-5-5'); await s.list('r-6-6');
  assert.strictEqual(db.scans, 1, 'Firestore is read once; the rest comes from memory');

  var again = C.create({ db: db }); // the app restarted
  var l = await again.list('r-5-5');
  assert.strictEqual(l.marks.length, 205);
  assert.strictEqual(l.marks[0].text, 'метка 0', 'oldest first');
  var all = await again.recent();
  assert.strictEqual(all.length, 206);
  assert.strictEqual(all[0].text, 'другой угол', 'the admin sees the newest first');
  var post = await again.post({ token: me.token, corner: 'r-6-6', text: 'после перезапуска' });
  assert.strictEqual(post.mark.name, 'Гела', 'the author is found in Firestore too');

  await again.remove('r-6-6', other.mark.id);
  assert.deepStrictEqual((await again.list('r-6-6')).marks.map(function (m) { return m.text; }), ['после перезапуска']);
  assert.strictEqual((await C.create({ db: db }).list('r-6-6')).marks.length, 1, 'deleted in Firestore as well');
});

test('if Firestore is down at the first request, the next one loads it', async function () {
  var db = fakeDb(), s = C.create({ db: db });
  var me = await s.hello({ name: 'Нана' });
  await s.post({ token: me.token, corner: 'r-1-1', text: 'раз' });
  var fresh = C.create({ db: db });
  db.fail = true;
  await assert.rejects(fresh.list('r-1-1'));
  assert.strictEqual((await fresh.list('r-1-1')).marks.length, 1);
});
