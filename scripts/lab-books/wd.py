import urllib.request,urllib.parse,json,time
UA={'User-Agent':'lit-map/0.1 (research script)','Accept':'application/sparql-results+json'}
def q(s):
    for i in range(4):
        try: return json.load(urllib.request.urlopen(urllib.request.Request('https://query.wikidata.org/sparql?query='+urllib.parse.quote(s),headers=UA),timeout=90))['results']['bindings']
        except Exception as e: print('retry',e); time.sleep(8)
    return []
occ='wd:Q36180 wd:Q49757 wd:Q6625963 wd:Q214917 wd:Q4853732 wd:Q11774202 wd:Q487596 wd:Q12144794 wd:Q15949613 wd:Q18844224 wd:Q28389 wd:Q864380'
ids={}
def srch(query):
    off=0; r=[]
    while True:
        u='https://www.wikidata.org/w/api.php?'+urllib.parse.urlencode(dict(action='query',list='search',srsearch=query,srlimit=500,sroffset=off,format='json',srprop='',srinfo=''))
        for i in range(8):
            try: d=json.load(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60)); break
            except Exception as e: print('s',e); time.sleep(10)
        r+=[x['title'] for x in d['query']['search']]
        if 'continue' not in d: return r
        off=d['continue']['sroffset']; time.sleep(1)
occq='|'.join('P106='+o[3:] for o in occ.split())
for name,c in dict(geo='P27=Q230',lang='P1412=Q8108',nat='P6886=Q8108',nat2='P103=Q8108',eth='P172=Q33244',kgd='P27=Q154667',dem='P27=Q130229',ssr='P27=Q130280').items():
    r=srch(f'haswbstatement:{c} haswbstatement:{occq}'); print(name,len(r)); time.sleep(1)
    for x in r: ids.setdefault(x,[]).append(name)
print(len(ids))
L=list(ids); ents={}
def ge(b,props):
    u='https://www.wikidata.org/w/api.php?'+urllib.parse.urlencode(dict(action='wbgetentities',ids='|'.join(b),props=props,languages='en|ru|ka|de|fr',format='json'))
    for i in range(5):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60))['entities']
        except Exception as e: print('r',e); time.sleep(20)
    return {}
for i in range(0,len(L),50): ents.update(ge(L[i:i+50],'labels|aliases|claims|sitelinks|descriptions')); time.sleep(1.5)
def cl(e,p): return [s['mainsnak']['datavalue']['value'] for s in e.get('claims',{}).get(p,[]) if 'datavalue' in s['mainsnak'] and s['rank']!='deprecated']
pl={v['id'] for e in ents.values() for v in cl(e,'P19')}
P=list(pl); pe={}
for i in range(0,len(P),50): pe.update(ge(P[i:i+50],'labels|claims')); time.sleep(1.5)
places={k:dict(n={l:v['value'] for l,v in e.get('labels',{}).items()},c=[(v['latitude'],v['longitude']) for v in cl(e,'P625')][:1],country=[v['id'] for v in cl(e,'P17')]) for k,e in pe.items()}
out=[]
for k,e in ents.items():
    if 'claims' not in e: continue
    t=lambda p:[v['time'][:5] for v in cl(e,p)][:1]
    out.append(dict(q=k,why=ids.get(k),n={l:v['value'] for l,v in e['labels'].items()},al={l:[a['value'] for a in v] for l,v in e.get('aliases',{}).items()},desc={l:v['value'] for l,v in e.get('descriptions',{}).items()},b=t('P569'),d=t('P570'),pl=[v['id'] for v in cl(e,'P19')],viaf=cl(e,'P214'),gnd=cl(e,'P227'),bnf=cl(e,'P268'),lc=cl(e,'P244'),img=cl(e,'P18')[:1],occ=[v['id'] for v in cl(e,'P106')],nat=[v['id'] for v in cl(e,'P27')],sl=len(e.get('sitelinks',{})),wp={s[:2]:e['sitelinks'][s]['title'] for s in('enwiki','ruwiki','kawiki') if s in e.get('sitelinks',{})}))
json.dump(dict(authors=out,places=places),open('wd.json','w',encoding='utf8'),ensure_ascii=False)
print(len(out))
for k in ['pl','viaf','gnd','bnf','lc','img','d']: print(k,sum(bool(x[k]) for x in out))
out.sort(key=lambda x:-x['sl'])
print(' | '.join(f"{x['n'].get('en')} {x['sl']} {'' if x['pl'] else 'NOPL'}{'' if x['gnd'] else ' nognd'}" for x in out[:260]))
