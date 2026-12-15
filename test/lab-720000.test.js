const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../public/lab/720000/model');
const page = require('../lib/lab-720000-page');

test('one grave takes 3:21', () => {
    assert.strictEqual(M.CYCLE, 201);
    assert.strictEqual(M.DAYS, (Date.UTC(2026, 8, 30) - Date.UTC(2022, 1, 24)) / 864e5);
    assert.ok(M.T.pan < M.T.end && M.T.end === M.CYCLE);
});

test('the count goes on from the estimate at the same pace', () => {
    assert.strictEqual(M.total(Date.UTC(2026, 8, 30)), 720000);
    assert.strictEqual(M.total(Date.UTC(2020, 0, 1)), 720000);          // a wrong clock
    assert.strictEqual(M.total(Date.UTC(2026, 8, 30) + 201.5e3), 720001);
    assert.strictEqual(M.total(Date.UTC(2026, 11, 15)), Math.floor(720000 * (1679 + 76) / 1679));
    assert.ok(Math.abs(M.TOTAL - M.total(Date.now())) < 2);
});

test('every grain dug out of the pit lies on the heap, and nothing hangs in the air', () => {
    const g = M.grave(5), n = M.PIT_W * M.PIT_D, seen = new Map();
    g.clods.forEach((c, i) => c.forEach(([x, y]) => seen.set(x + ',' + y, i)));
    assert.strictEqual(seen.size, n);
    assert.strictEqual(g.landed[M.CLODS], n);
    for (let x = 0; x < M.PIT_W; x++) for (let y = 1; y < M.PIT_D; y++) assert.ok(seen.get(x + ',' + y) >= seen.get(x + ',' + (y - 1)));
    const onHeap = new Set(g.heap.map(String));
    assert.strictEqual(onHeap.size, n);
    g.heap.forEach(([x, h]) => assert.ok(!h || onHeap.has(x + ',' + (h - 1))));
});

test('the field takes as long as one grave and never has more than 6000 crosses in the air', () => {
    assert.ok(Math.abs(M.when(M.TOTAL) - 201) < .01);
    for (let t = 0; t < 201; t++) { const n = M.count(t); assert.ok(M.count(t + M.fall(n + 1)) - n < 6000); }
});

test('the count only grows, starts with one and ends with all', () => {
    let last = 0;
    for (let t = 0; t < M.FIELD_END + 1; t += .05) { const n = M.count(t); assert.ok(n >= last); last = n; }
    assert.strictEqual(M.count(3), 0);
    assert.strictEqual(M.count(M.when(1)), 1);
    assert.strictEqual(last, M.TOTAL);
});

test('every cross has a pixel of its own, and they pile up into a hill', () => {
    // the last three are too small to hold the whole hill: it keeps its shape and goes above the edge
    [[1920, 1080, 1], [1440, 900, 1], [1170, 2532, 1], [3840, 2160, 1], [1000, 600], [800, 500], [640, 400]].forEach(([cols, rows, fits]) => {
        const order = M.order(cols, rows), tall = new Int32Array(cols);
        assert.strictEqual(order.length, M.TOTAL);
        order.forEach((cell, i) => { if (Math.floor(cell / cols) !== tall[cell % cols]++) assert.fail('cell ' + i + ' hangs in the air'); });
        assert.strictEqual(order[0], cols >> 1);
        const top = Math.max(...tall), mid = tall[cols >> 1], about = cols + 'x' + rows + ': ' + [tall[0], mid, top];
        assert.ok(mid > top * .95 && tall[0] < mid * .8 && tall[cols - 1] < mid * .8, about);
        if (fits) assert.ok(top < rows * .84, about);
    });
});

test('no cross is in the air before the page looks for it', () => {
    for (let n = 2; n < M.TOTAL; n += 1 + (n >> 4)) {
        assert.ok(M.fall(n) <= M.fall(n - 1) && M.height(n, 640, 7) <= M.height(n - 1, 640, 7));
        assert.ok(M.when(n) > M.when(n - 1));
    }
});

test('down follows the device, also when the page has turned with it', () => {
    const near = (g, x, y) => assert.ok(Math.hypot(g.x - x, g.y - y) < 1e-9, JSON.stringify(g));
    near(M.down(90, 0, 0), 0, 1);      // upright
    near(M.down(0, 90, 0), 1, 0);      // on its right side, the page has not turned
    near(M.down(0, -90, 0), -1, 0);
    near(M.down(0, -90, 90), 0, 1);    // on its left side, the page has turned
    near(M.down(0, 90, 270), 0, 1);
    near(M.down(-90, 0, 0), 0, -1);    // upside down
    near(M.down(-90, 0, 180), 0, 1);
});

test('the earth holds until it is tilted enough', () => {
    const at = (deg) => M.lean(Math.sin(deg * Math.PI / 180), Math.cos(deg * Math.PI / 180));
    [0, 8, -8].forEach((d) => { assert.strictEqual(at(d).k, 0); assert.strictEqual(at(d).p, 0); });
    assert.deepStrictEqual([at(20).k, at(20).next], [0, 1]);
    assert.deepStrictEqual([at(-20).k, at(-20).next], [0, 7]);
    assert.deepStrictEqual([at(90).k, at(180).k, at(-90).k], [2, 4, 6]);
    assert.ok(Math.abs(at(22.4).p - .5) < .01 && Math.abs(at(22.6).p - .5) < .01);
});

test('a page that turns leaves the grains where they were in the room', () => {
    const bits = new Uint8Array(6); bits[0] = 1;                      // 2 wide, 3 high, the upper left one
    assert.strictEqual(M.turned(bits, 2, 3, 90, 3, 2).indexOf(1), 3);  // counterclockwise: now the lower left
    assert.strictEqual(M.turned(bits, 2, 3, 180, 2, 3).indexOf(1), 5);
    assert.strictEqual(M.turned(bits, 2, 3, 270, 3, 2).indexOf(1), 2);
});

test("the head is served in the visitor's language", () => {
    const html = fs.readFileSync(path.join(__dirname, '../public/lab/720000/index.html'), 'utf8');
    const en = page.render(html, 'en');
    assert.match(en, /<html lang="en">/);
    assert.match(en, /canonical" href="https:\/\/dimazvali\.com\/lab\/720000\/\?lang=en"/);
    assert.doesNotMatch(en, /<!--META-->/);
});
