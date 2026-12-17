# add authors that the Wikidata search misses; output wd2.json updated, then harvest them into raw_x.jsonl
import sys; sys.path.insert(0,'..')
from common import *
IDS='Q12866753 Q105940 Q7295699 Q89481335 Q12866195 Q133265241 Q61137164 Q12867106 Q130356548 Q134501554 Q107750456 Q104512241 Q85429801 Q3648794 Q134778140 Q14916670'.split()
W=json.load(open('wd2.json',encoding='utf8')); have={a['q'] for a in W['authors']}
def cl(e,p): return [s['mainsnak']['datavalue']['value'] for s in e.get('claims',{}).get(p,[]) if 'datavalue' in s['mainsnak'] and s['rank']!='deprecated']
def ge(b,props): return json.loads(get('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&languages=en|ru|ka|de|fr&ids='+'|'.join(b)+'&props='+props,delay=1))['entities']
new=[]
for k,e in ge(IDS,'labels|aliases|claims|sitelinks|descriptions').items():
    if k in have: print('have',k); continue
    t=lambda p:[v['time'][:5] for v in cl(e,p)][:1]
    a=dict(q=k,why=['extra'],n={l:v['value'] for l,v in e['labels'].items()},al={l:[a['value'] for a in v] for l,v in e.get('aliases',{}).items()},desc={l:v['value'] for l,v in e.get('descriptions',{}).items()},b=t('P569'),d=t('P570'),pl=[v['id'] for v in cl(e,'P19')],viaf=cl(e,'P214'),gnd=cl(e,'P227'),bnf=cl(e,'P268'),lc=cl(e,'P244'),img=cl(e,'P18')[:1],occ=[v['id'] for v in cl(e,'P106')],nat=[v['id'] for v in cl(e,'P27')],sl=len(e.get('sitelinks',{})),wp={s[:2]:e['sitelinks'][s]['title'] for s in('enwiki','ruwiki','kawiki') if s in e.get('sitelinks',{})})
    v=set(); a['gname']=a['lname']=None
    for g in a['gnd'][:2]:
        s=get(f'https://lobid.org/gnd/{g}.json')
        if s: d=json.loads(s); a['gname']=d.get('preferredName'); v.add(a['gname']); v|=set(d.get('variantName',[]))
    for l in a['lc'][:2]:
        s=get(f'https://id.loc.gov/authorities/names/{l}.json')
        for n in json.loads(s) if s else []:
            me=n.get('@id','').endswith(l)
            for p,x in n.items():
                if p.endswith('authoritativeLabel') and me: a['lname']=x[0]['@value']
                if p.endswith('variantLabel') or (p.endswith('authoritativeLabel') and me): v|={y['@value'] for y in x}
    v.discard(None); a['var']=sorted(v); new.append(a); print(a['n'],a['b'],a['pl'],a['gnd'],a['lname'])
pl=[p for a in new for p in a['pl'] if p not in W['places']]
if pl:
    for k,e in ge(sorted(set(pl)),'labels|claims').items(): W['places'][k]=dict(n={l:v['value'] for l,v in e.get('labels',{}).items()},c=[(v['latitude'],v['longitude']) for v in cl(e,'P625')][:1],country=[v['id'] for v in cl(e,'P17')])
W['authors']+=new; json.dump(W,open('wd2.json','w',encoding='utf8'),ensure_ascii=False)
import harvest as H
X=[a for a in W['authors'] if a['why']==['extra']]
n=0; seen=set()
with open('raw_x.jsonl','w',encoding='utf8') as o:
    for f in(H.k10,H.harv,H.bnf,H.pol,H.sbn,H.libris,H.nb,H.loc):
        for a in X:
            for x in H.safe(f,a):
                if (x['src'],x['id']) in seen: continue
                seen.add((x['src'],x['id'])); o.write(json.dumps(x,ensure_ascii=False)+'\n'); n+=1
print(n)
