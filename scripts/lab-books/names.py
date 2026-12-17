import sys; sys.path.insert(0,'..')
from common import *
from concurrent.futures import ThreadPoolExecutor as T
W=json.load(open('wd.json',encoding='utf8'))
def one(a):
    v=set()
    a['gname']=a['lname']=None
    for g in a['gnd'][:2]:
        s=get(f'https://lobid.org/gnd/{g}.json')
        if s:
            d=json.loads(s); a['gname']=d.get('preferredName'); v.add(a['gname']); v|=set(d.get('variantName',[]))
    for l in a['lc'][:2]:
        s=get(f'https://id.loc.gov/authorities/names/{l}.json')
        if s:
            for n in json.loads(s):
                for p,x in n.items():
                    if p.endswith('authoritativeLabel') and n.get('@id','').endswith(l): a['lname']=x[0]['@value']
                    if p.endswith('variantLabel') or (p.endswith('authoritativeLabel') and n.get('@id','').endswith(l)): v|={y['@value'] for y in x}
    v.discard(None); a['var']=sorted(v); return a
with T(4) as t: A=list(t.map(one,W['authors']))
json.dump(W,open('wd2.json','w',encoding='utf8'),ensure_ascii=False)
print(sum(bool(a['gname']) for a in A),sum(bool(a['lname']) for a in A))
for a in A:
    if a['sl']>38 or 'Dumbadze' in a['n'].get('en',''): print(a['n'].get('en'),a['lname'],a['gname'],a['var'][:14])
