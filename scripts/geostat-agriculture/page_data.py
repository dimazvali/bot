# Build public/lab/harvest/data.json from agri.db; region shapes come from the wine map.
# pip install shapely
# Usage: python -X utf8 scripts/geostat-agriculture/page_data.py   (from anywhere)
import json, os, sqlite3
from shapely import Polygon, LineString, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
HERE = os.path.dirname(os.path.abspath(__file__)); LAB = os.path.join(HERE, '../../public/lab')
c = sqlite3.connect(os.path.join(HERE, 'agri.db')); Y = list(range(2018, 2026))
ISO = {'Adjara AR': 'AJ', 'Guria': 'GU', 'Imereti': 'IM', 'Kakheti': 'KA', 'Kvemo Kartli': 'KK', 'Mtskheta-Mtianeti': 'MM',
       'Racha-Lechkhumi and Kvemo Svaneti': 'RL', 'Samegrelo-Zemo Svaneti': 'SZ', 'Samtskhe-Javakheti': 'SJ', 'Shida Kartli': 'SK', 'Tbilisi': 'TB',
       'Georgia': 'GE', 'The remaining regions': 'other', 'Other regions': 'other'}

def rows(title, **kw):
    q = 'select label,year,value from latest where title=?'; a = [title]
    for k, v in kw.items(): q += f' and {k}=?'; a.append(v)
    d = {}
    for l, y, v in c.execute(q, a):
        s = d.setdefault(l, {}); assert y not in s or s[y] == v, (title, kw, l, y); s[y] = v
    return {l: [s.get(y) for y in Y] for l, s in d.items()}
def one(title, label, **kw):
    s = rows(title, label=label, **kw)[label]; assert any(v is not None for v in s), (title, label); return s

yl = lambda crop: f'Production and average yield of {crop} by regions'
PRODUCTS = [  # id, unit, title, filters, how much one glyph stands for (desktop, phone)
    ('grapes', 't', 'Production of grapes by regions', {}, 1, 4), ('hazelnut', 't', 'Production of hazelnut by regions', {}, .2, .8),
    ('maize', 't', yl('maize'), {'grp': 'Production of maize (ths. tons)'}, .5, 2), ('wheat', 't', yl('wheat'), {'grp': 'Production of wheat (ths. tons)'}, .5, 2),
    ('potato', 't', yl('potato'), {'grp': 'Production of potato (ths. tons)'}, .5, 2), ('tomato', 't', 'Production of cucumber and tomato by regions', {'grp': 'Tomato'}, .2, 1),
    ('apple', 't', 'Production of apple by regions', {}, .2, 1), ('tangerine', 't', 'Production of citrus species by regions', {'section': 'Tangerine'}, .5, 2),
    ('cattle', 'h', 'Number of bovine animals by regions', {}, 2, 10), ('pigs', 'h', 'Number of pigs by regions', {}, .5, 2),
    ('sheep', 'h', 'Number of sheep by regions', {}, 2, 10), ('bees', 'b', 'Number of beehives by regions', {}, .5, 2)]
products = []
for pid, unit, title, kw, g, gs in PRODUCTS:
    r = {ISO[l]: s for l, s in rows(title, **kw).items()}
    assert all(None not in s for s in r.values()), pid
    for i in range(8): assert abs(sum(s[i] for k, s in r.items() if k != 'GE') - r['GE'][i]) < .7, (pid, Y[i])
    products.append(dict(id=pid, unit=unit, glyph=[g, gs], s=r))

A, F, P, N = 'Production of annual crops', 'Production of fruit by species', 'Animal production', 'Number of livestock'
MOVERS = [('berries', F, 'Berries'), ('hazelnut', F, 'Hazelnut'), ('pork', P, 'Pork'), ('wheat', A, 'Wheat, total'), ('peach', F, 'Peach, nectarine'), ('grapes', F, 'Grapes'),
    ('poultrymeat', P, 'Poultry meat'), ('beef', P, 'Beef'), ('apple', F, 'Apple'), ('maize', A, 'Maize'), ('eggs', P, 'Egg (mill. pieces)'), ('milk', P, 'Milk (mill. litres)'),
    ('potato', A, 'Potato'), ('tomato', A, 'Tomato'), ('cattle', N, 'Bovine animals'), ('pigs', N, 'Pigs'), ('sheep', N, 'Sheep'), ('tangerine', F, 'Tangerine'),
    ('cucumber', A, 'Cucumber'), ('cabbage', A, 'Cabbage, floral cabbage and broccoli'), ('bees', N, 'Beehives, ths. hives'), ('beans', A, 'Haricot beans'),
    ('watermelon', A, 'Watermelon'), ('sunflower', A, 'Sunflower')]
SELF = [('potato', 'potato'), ('eggs', 'eggs'), ('maize', 'maize'), ('beef', 'beef'), ('milk', 'milk and milk products'), ('pork', 'pork'), ('vegetables', 'vegetables'),
    ('poultrymeat', 'poultry meat'), ('wheat', 'wheat')]
own = [v for v in rows('Distribution of agricultural holdings by regions and purpose of agricultural production', grp='Primarily own consumption (<=10% sold)', label='Georgia')['Georgia']]
story = dict(
    pork=one(P, 'Pork'), porkFarm=one('Shares of family holdings and agricultural enterprises in animal production', 'Pork', section='Share of agricultural enterprises'),
    cows=one(N, 'Dairy cows and buffaloes'), milk=one(P, 'Dairy cow and buffalo milk'), perCow=one('Average yield of dairy cows and buffaloes by regions', 'Georgia'),
    days=one('Amount of worked man-days in agricultural holdings by gender and regions', 'Georgia', sex='Total'), own=own,
    old=one('Distribution of agricultural holdings by age and gender of holder', '≥60', sex='Total'), gdp=one('Structure of GDP', 'Agriculture, forestry and fishing'))
story['gdp'][0] = story['gdp'][1] = None  # 2018-2019 were never restated after the 2023 revision: not comparable

geo = json.load(open(os.path.join(LAB, 'wine/data.json'), encoding='utf8'))
# The regions are slabs that rise one by one, so they must not overlap: the occupied parts are cut out of them.
def poly(rings): return Polygon(rings[0], rings[1:]).buffer(0)
def rings(g):
    out = []
    for p in getattr(g, 'geoms', [g]):
        if p.geom_type != 'Polygon' or p.area < .002: continue
        p = orient(p, 1)  # outer rings counter-clockwise, holes clockwise: app.js tells the front walls by this
        out += [[[round(x, 3), round(y, 3)] for x, y in r.coords[:-1]] for r in (p.exterior, *p.interiors)]
    return out
land = {r['iso'][3:]: poly(r['rings']) for r in geo['regions']}
occ = [poly(o['rings']) for o in geo['occupied']]; ab = land.pop('AB')
occ = [unary_union([o, ab]) if o.intersects(ab) and o.intersection(ab).area > ab.area / 2 else o for o in occ]
gone = unary_union(occ); land = {k: g.difference(gone) for k, g in land.items()}
blocks = {**land, **{f'O{i}': o for i, o in enumerate(occ)}}
# Drawing order, north to south: along many meridians, who stands right behind whom
behind = {k: {} for k in blocks}
for i in range(1, 1400):
    x = 39.9 + i * .005; cuts = []
    for k, g in blocks.items():
        s = g.intersection(LineString([(x, 40), (x, 45)]))
        cuts += [(q.bounds[1], k) for q in getattr(s, 'geoms', [s]) if q.length > .01]
    cuts.sort(reverse=True)
    for (_, a), (_, b) in zip(cuts, cuts[1:]):
        if a != b: behind[a][b] = behind[a].get(b, 0) + 1
order = []; left = set(blocks)
while left:  # take the block with the least standing behind it
    k = min(sorted(left), key=lambda b: sum(max(0, behind[a].get(b, 0) - behind[b].get(a, 0)) for a in left))
    cost = sum(max(0, behind[a].get(k, 0) - behind[k].get(a, 0)) for a in left)
    if cost: print('drawn too early:', k, cost)
    order.append(k); left.remove(k)
print('order', order)
out = dict(years=Y, products=products, movers=[dict(id=i, s=one(t, l)) for i, t, l in MOVERS],
    self=[dict(id=i, s=one(f'Balance sheet for {b}', 'Self-sufficiency ratio, %')) for i, b in SELF], story=story,
    regions={k: rings(g) for k, g in land.items()}, occupied=[rings(o) for o in occ], order=order)
f = os.path.join(LAB, 'harvest/data.json')
json.dump(out, open(f, 'w', encoding='utf8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
print(os.path.getsize(f), 'bytes'); print(story); print([(m['id'], m['s'][0], m['s'][-1]) for m in out['self']])
