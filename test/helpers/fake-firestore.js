'use strict';
var crypto = require('crypto');

// Minimal Firestore stand-in: enough of the surface that lib/tbilisi-events-users.js
// uses. Data is per-collection plain objects. Supports one where('field','==',value)
// followed by an optional limit(n). Also supports a bare collection .get() (all docs)
// and .orderBy(field[,dir]).get() / .orderBy(field[,dir]).limit(n).get() (dir 'asc'
// default, or 'desc'); like firebase-admin, orderBy omits docs missing the field.
// data() returns a SHALLOW copy of the stored doc (nested objects are shared) —
// fine for current use; do not rely on it for deep mutation.
// update() also applies firebase-admin FieldValue.increment(n) sentinels
// (detected by a numeric `operand` + an *Increment* constructor name).
module.exports = function makeFakeDb() {
  var store = {}; // { collectionName: { docId: data } }
  var txQueue = Promise.resolve();

  function coll(name) {
    if (!store[name]) store[name] = {};
    return store[name];
  }

  function docApi(name, id) {
    return {
      id: id,
      get: async function() {
        var data = coll(name)[id];
        return { exists: !!data, id: id, data: function() { return data ? Object.assign({}, data) : undefined; } };
      },
      set: async function(data) { coll(name)[id] = Object.assign({}, data); },
      update: async function(patch) {
        if (!coll(name)[id]) throw new Error('update on missing doc ' + name + '/' + id);
        var current = coll(name)[id];
        var next = Object.assign({}, current);
        Object.keys(patch).forEach(function(k) {
          var v = patch[k];
          if (v != null && typeof v === 'object' && typeof v.operand === 'number'
              && v.constructor && /Increment/.test(v.constructor.name)) {
            next[k] = (typeof current[k] === 'number' ? current[k] : 0) + v.operand;
          } else {
            next[k] = v;
          }
        });
        coll(name)[id] = next;
      },
      delete: async function() { delete coll(name)[id]; },
    };
  }

  function queryApi(name, field, value, lim, op) {
    return {
      limit: function(n) { return queryApi(name, field, value, n, op); },
      get: async function() {
        var c = coll(name);
        var ids = Object.keys(c).filter(function(k) {
          var v = c[k][field];
          // like Firestore, a range filter only matches values of the same type
          return op === '<=' ? (typeof v === typeof value && v !== null && v <= value) : v === value;
        });
        if (typeof lim === 'number') ids = ids.slice(0, lim);
        var docs = ids.map(function(k) {
          return { id: k, exists: true, data: function() { return Object.assign({}, c[k]); }, ref: docApi(name, k) };
        });
        return { empty: docs.length === 0, docs: docs, size: docs.length };
      },
    };
  }

  return {
    // writes are queued and applied on commit; enough for set/update/delete
    batch: function() {
      var ops = [];
      return {
        set: function(ref, data) { ops.push(function() { return ref.set(data); }); },
        update: function(ref, patch) { ops.push(function() { return ref.update(patch); }); },
        delete: function(ref) { ops.push(function() { return ref.delete(); }); },
        commit: async function() { for (var i = 0; i < ops.length; i++) await ops[i](); },
      };
    },
    // transactions run strictly one after another, which is what isolation looks like from outside
    runTransaction: function(fn) {
      var run = txQueue.then(async function() {
        var writes = [];
        var result = await fn({
          get: function(ref) { return ref.get(); },
          set: function(ref, data) { writes.push(function() { return ref.set(data); }); },
          update: function(ref, patch) { writes.push(function() { return ref.update(patch); }); },
          delete: function(ref) { writes.push(function() { return ref.delete(); }); },
        });
        for (var i = 0; i < writes.length; i++) await writes[i]();
        return result;
      });
      txQueue = run.catch(function() {});
      return run;
    },
    collection: function(name) {
      return {
        doc: function(id) { return docApi(name, id); },
        add: async function(data) {
          var id = crypto.randomBytes(10).toString('hex');
          coll(name)[id] = Object.assign({}, data);
          return docApi(name, id);
        },
        where: function(field, op, value) {
          if (op !== '==' && op !== '<=') throw new Error('fake firestore only supports == and <=');
          return queryApi(name, field, value, undefined, op);
        },
        get: async function() {
          var c = coll(name);
          var docs = Object.keys(c).map(function(k) {
            return { id: k, exists: true, data: function() { return Object.assign({}, c[k]); }, ref: docApi(name, k) };
          });
          return { empty: docs.length === 0, docs: docs, size: docs.length };
        },
        orderBy: function(field, dir) {
          return {
            limit: function(n) { return { get: doGet.bind(null, n) }; },
            get: doGet.bind(null, null),
          };
          async function doGet(lim) {
            var c = coll(name);
            var keys = Object.keys(c).filter(function(k) { return c[k][field] !== undefined && c[k][field] !== null; });
            keys.sort(function(a, b) {
              var av = c[a][field], bv = c[b][field];
              var cmp = av < bv ? -1 : (av > bv ? 1 : 0);
              return dir === 'desc' ? -cmp : cmp;
            });
            if (typeof lim === 'number') keys = keys.slice(0, lim);
            var docs = keys.map(function(k) {
              return { id: k, exists: true, data: function() { return Object.assign({}, c[k]); }, ref: docApi(name, k) };
            });
            return { empty: docs.length === 0, docs: docs, size: docs.length };
          }
        },
      };
    },
    _store: store,
  };
};
