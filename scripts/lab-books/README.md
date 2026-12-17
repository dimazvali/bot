# /lab/books: how the data was made

Output: `public/lab/books/data.json` (writers, cities, editions) and `geo.json` (land outlines).
Python 3, standard library only. Run from a working folder inside this one; answers are cached in `work/cache`,
and `final.py` reads LoC control numbers and Wikipedia extracts from that cache, so keep it between steps.

```
mkdir -p work/cache && cd work && export PYTHONUTF8=1
python ../wd.py                 # writers and birthplaces from Wikidata -> wd.json
python ../names.py              # name spellings from GND and LoC authority files -> wd2.json
python ../harvest.py            # nine catalogues -> raw.jsonl (long: thousands of requests)
python ../extra.py              # writers the search missed -> adds to wd2.json, raw_x.jsonl
cat raw.jsonl raw_x.jsonl > raw_all.jsonl
python ../match.py raw_all.jsonl   # record -> writer, rejects namesakes -> matched.jsonl
python ../build1.py             # place of publication -> city -> r2.json, cities.json
python ../final.py ../../../public/lab/books/data.json
python ../geo_build.py . ../../../public/lab/toponyms/data.json ../../../public/lab/books/geo.json
```

Put into `work/` by hand first:
- `erb_eestikeelne.zip`, `erb_muukeelne.zip`: the Estonian National Bibliography dumps (MARCXML);
- `land-50m.json`, `land-10m.json`: from the npm package `world-atlas`.

Manual decisions live in the code: `excl.py` (people who are not Georgian-language writers), `build1.py`
(spellings of cities), `final.py` (names, birthplaces, titles). After a rebuild check the unrecognised places
that `build1.py` prints, and update the counts in `lib/lab-books-page.js` (a test compares them with the data).

Not used: the Russian State Library (robots.txt forbids searching), the National Library of Russia and the
National Library of Georgia. So Georgian and Soviet editions are under-represented.
