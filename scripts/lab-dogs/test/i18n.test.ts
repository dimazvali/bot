// The three languages: the same keys and placeholders, the same number of lines, no Russian left in the others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DICTS, KIT } from '../src/i18n';
import { LINES } from '../src/flavor';
import type { Level } from '../src/data';
import rustaveliJson from '../../../public/lab/dogs/rustaveli/design/rustaveli.json';
import lisiJson from '../../../public/lab/dogs/lisi/design/lisi.json';
const rustaveliLevel = rustaveliJson as unknown as Level, lisiLevel = lisiJson as unknown as Level;

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();

test('every language has every text, with the same placeholders', () => {
  const ru = DICTS.ru as Record<string, string | string[]>;
  for (const lang of ['en', 'ka'] as const) {
    const d = DICTS[lang] as Record<string, string | string[]>;
    assert.deepEqual(Object.keys(d).sort(), Object.keys(ru).sort(), lang);
    for (const [k, v] of Object.entries(ru)) {
      if (Array.isArray(v)) assert.equal((d[k] as string[]).length, v.length, `${lang}.${k}`);
      else assert.equal(vars(d[k] as string), vars(v), `${lang}.${k}`);
    }
    assert.ok(!/[а-яё]/i.test(JSON.stringify(d) + JSON.stringify(KIT[lang]) + JSON.stringify(LINES[lang])), `no Cyrillic in ${lang}`);
  }
});

test('the finds have as many lines in every language, so a save shows the same one', () => {
  for (const lang of ['en', 'ka'] as const)
    for (const k of ['food', 'friend', 'news'] as const) assert.equal(LINES[lang][k].length, LINES.ru[k].length, `${lang}.${k}`);
});

test('kit texts: every dog, action, ending and landmark', () => {
  for (const lang of ['en', 'ka'] as const) {
    const k = KIT[lang];
    assert.deepEqual(Object.keys(k.dogs).sort(), ['bublik', 'gela', 'nana']);
    assert.deepEqual(Object.keys(k.actions).sort(), ['bark', 'help', 'run', 'sniff', 'walk']);
    for (const m of ['sololaki', 'lisi', 'rustaveli'] as const)
      assert.deepEqual(Object.keys(k.ui[m]).sort(), ['capture', 'end_turn', 'escape', 'goal', 'locked', 'restart', 'select', 'timeout']);
    // every landmark of both city levels has a name in this language
    for (const lv of [rustaveliLevel, lisiLevel]) for (const l of lv.landmarks ?? []) assert.ok(k.landmarks[l.id], lang + ' ' + l.id);
  }
});
