import sys; sys.path.insert(0,'..')
from harvest import A as _A, SKIP, asc, nodate
from common import *
import collections, os
W=json.load(open('wd2.json',encoding='utf8'))
ALL=[a for a in W['authors'] if a['n'].get('en') not in SKIP]
KA=dict(zip('აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ',['a','b','g','d','e','v','z','t','i','k','l','m','n','o','p','zh','r','s','t','u','p','k','g','k','sh','ch','ts','dz','ts','ch','kh','j','h']))
CY=dict(zip('абвгдежзийклмнопрстуфхцчшщъыьэюя',['a','b','v','g','d','e','zh','z','i','i','k','l','m','n','o','p','r','s','t','u','f','kh','ts','ch','sh','sch','','i','','e','yu','ya']))
def tr(s):
    s=s.lower(); s=''.join(KA.get(c,CY.get(c,c)) for c in s)
    for a,b in [('č̣','ch'),('c̣','ts'),('č','ch'),('š','sh'),('ž','zh'),('ż','dz'),('ż','dz'),('ǰ','j'),('ǰ','j'),('ǯ','j'),('ġ','g'),('γ','g'),('ḡ','g'),('ł','l'),('ı','i')]: s=s.replace(a,b)
    return s
def fold(s):
    s=asc(tr(s)).lower(); s=re.sub(r'[^a-z ]','',s)
    for a,b in [('tsch','Q'),('tch','Q'),('tsh','Q'),('tzsch','Q'),('sch','Q'),('sh','Q'),('ch','Q'),('kh','Q'),('gh','g'),('x','Q'),('dzh','Z'),('dsch','Z'),('dj','Z'),('dz','Z'),('ds','Z'),('dc','Z'),('zh','Z'),('ts','S'),('tz','S'),('cz','Q'),('ou','u'),('oe','u'),('ph','p'),('th','t'),('w','v'),('y','i'),('rz','Z'),('q','k'),('h',''),('ck','k')]: s=s.replace(a,b)
    s=s.replace('c','S').replace('s','S').replace('z','Z').replace('j','Z').replace('Z','S').replace('Q','S').replace('f','p')
    s=re.sub(r'i+','i',s); s=re.sub(r'(.)\1+',r'\1',s); s=re.sub(r'(?<=[aeou])i(?=[aeou])','',s)
    return s.strip()
# index
idx=collections.defaultdict(set); gid={}; full=collections.defaultdict(set)
G=collections.defaultdict(set)
for i,a in enumerate(ALL):
    for g in a['gnd']: gid['(DE-588)'+g]=i
    for b in a['bnf']: gid['bnf'+b[:8]]=i
    vs=set(a['var'])
    for l in('en','ru','ka','de','fr'):
        for n in [a['n'].get(l)]+(a['al'].get(l,[]) if l in('en','ru','ka') else []):
            if not n: continue
            n=re.sub(r'\(.*?\)','',n).strip().split(',')[0] if ',' in n else n; p=n.split()
            if len(p)>1: vs.add(p[-1]+', '+' '.join(p[:-1]))
            elif p: vs.add(n)
    for v in vs:
        v=nodate(v); p=v.split(',')
        s=fold(p[0]); g=fold(p[1]).split() if len(p)>1 else []
        if len(s)<3: continue
        if g: idx[s].add(i); G[i,s].add(g[0])
        elif ' ' in v or '-' in v or len(v)>6: full[s].add(i)
by=lambda a:int(a['b'][0][1:5]) if a['b'] and a['b'][0][1:5].isdigit() and a['b'][0][0]=='+' else None
def ymatch(a,d):
    m=re.search(r'\b(1[0-9]{3}|20\d\d)\b',d or ''); b=by(a)
    return None if not m or not b else abs(int(m[1])-b)<=2
def match(u):
    n,d,ids,_=u
    for x in ids:
        if x in gid: return gid[x]
        if re.fullmatch(r'\d{8}',x) and 'bnf'+x in gid: return gid['bnf'+x]
    d=d or (re.search(r'(\d{4})',n) or [''])[0]
    n=re.sub(r'\(([^)]*)\)',lambda m:'' ,n); n=nodate(n)
    p=n.split(','); s=fold(p[0]); g=fold(p[1]).split() if len(p)>1 else []
    if not g:
        q=s.split()
        c=[i for i in full.get(s,())]
        if not c and len(q)>=2:
            r=match([ ' '.join(n.split()[1:])+', '+n.split()[0],d,[],True]); 
            return r
        return c[0] if len(c)==1 and ymatch(ALL[c[0]],d) is not False else None
    c=[]
    for i in idx.get(s,()):
        y=ymatch(ALL[i],d)
        if y is False: continue
        a=ALL[i]; rg=[x[8:] for x in ids if x.startswith('(DE-588)')]
        if rg and a['gnd'] and not set(rg)&set(a['gnd']) and not y: continue
        if not y and not(a['gnd'] or a['lc'] or a['bnf'] or a['viaf']): continue
        gs=G[i,s]; g0=g[0]
        ok=3 if g0 in gs else 2 if any(len(g0)>2 and len(x)>2 and x[:3]==g0[:3] for x in gs) else 1 if len(g0)==1 and any(x[0]==g0 for x in gs) else 0
        if ok==1 and y: ok=2.5
        if ok: c.append((ok,i))
    if not c: return None
    c.sort(reverse=True)
    if len(c)>1 and c[0][0]==c[1][0]: return None
    if c[0][0]==1:
        # bare initial: only if unambiguous
        return c[0][1] if len(c)==1 else None
    return c[0][1]
if __name__=='__main__':
    f=sys.argv[1]; R=[json.loads(l) for l in open(f,encoding='utf8')]
    cnt=collections.Counter(); un=collections.Counter(); out=[]
    for r in R:
        if r.get('kind') in('Musica registrata','Musica a stampa','Film'): continue
        prim=[u for u in r['au'] if u[3]] 
        # the writer must be the main author, or co-author when the record has no main entry (anthologies)
        ms=[]
        for u in (prim or r['au']):
            m=match(u)
            if m is None: un[u[0]+' '+(u[1] or '')]+=('geo' in r['ol'])*50+1 if ('geo' in r['ol'] or 'geo' in r['lang']) else 0
            elif m not in ms: ms.append(m)
        for m in ms[:12]: cnt[m]+=1
        if ms: r['m']=[ALL[m]['q'] for m in ms]; out.append(r)
    with open('matched.jsonl','w',encoding='utf8') as o:
        for r in out: o.write(json.dumps(r,ensure_ascii=False)+'\n')
    print(len(R),'matched',len(out),'authors',len(cnt), collections.Counter(r['src'] for r in out))
    print(' | '.join(f"{ALL[i]['n'].get('en') or ALL[i]['n'].get('ka')} {by(ALL[i])} {c}{'' if ALL[i]['pl'] else ' NOPL'}" for i,c in cnt.most_common(420)))
    print('\nUNMATCHED', ' | '.join(f'{n} {c}' for n,c in un.most_common(130)))
