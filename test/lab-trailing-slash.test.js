'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

// routes/dimazvali.js needs Firebase to load, so the redirect is lifted out of its source and run on its own
const src = fs.readFileSync(path.join(__dirname, '../routes/dimazvali.js'), 'utf8');

test('/lab/<page> redirects to /lab/<page>/ and keeps the query; files and the slashed page pass', async () => {
  const m = /router\.get\(\/\^\\\/lab[\s\S]*?\r?\n\}\);/.exec(src);
  assert.ok(m, 'redirect route not found');
  assert.ok(m.index < src.indexOf("router.get(['/lab/tiflis-1913/'"), 'must come before the page routes');
  const router = express.Router();
  new Function('router', m[0])(router);
  const app = express();
  app.use(router);
  app.use((req, res) => res.send('page'));
  const server = app.listen(0);
  try {
    const get = (p) => fetch('http://127.0.0.1:' + server.address().port + p, { redirect: 'manual' });
    let r = await get('/lab/harvest');
    assert.equal(r.status, 301);
    assert.equal(r.headers.get('location'), '/lab/harvest/');
    r = await get('/lab/tiflis-1913?lang=en&w=%E1%83%A6');
    assert.equal(r.headers.get('location'), '/lab/tiflis-1913/?lang=en&w=%E1%83%A6');
    for (const p of ['/lab/harvest/', '/lab/harvest/app.js', '/lab/more.js', '/lab/']) assert.equal((await get(p)).status, 200, p);
  } finally { server.close(); }
});
