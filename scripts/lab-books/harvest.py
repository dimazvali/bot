# usage: harvest.py  -> raw.jsonl : one line per (catalogue record), authors not yet matched
import sys; sys.path.insert(0,'..')
from common import *
import unicodedata, xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor as T
q=urllib.parse.quote
SKIP='Vladimir Mayakovsky|Boris Akunin|Anastas Mikoyan|Nikolai Marr|Vakhtang Kikabidze|Eno Raud|Alexander Khatisian|Andrey Piontkovsky|Dilara Aliyeva|Vera Svyagintseva|Stephen F. Jones|Dickran Kouymjian|Georgiy Daneliya|Sârhej Zakonnikaŭ'.split('|')
W=json.load(open('wd2.json',encoding='utf8'))
A=[a for a in W['authors'] if a['n'].get('en') not in SKIP and (a['gnd'] or a['lc'] or a['bnf'] or a['viaf'])]
def asc(s):
    s=s.replace('ż','z').replace('ż','z').replace('ı','i').replace('ł','l').replace('ø','o')
    s=unicodedata.normalize('NFD',s); s=''.join(c for c in s if not unicodedata.combining(c) and unicodedata.category(c) not in('Lm','Sk'))
    return re.sub(r"[`'’‘ʻʿʾ]",'',s)
def latin(s): return not re.search(r'[^\x00-\x7f]',asc(s))
def nodate(s): return re.sub(r'\s+',' ',re.sub(r'\(.*?\)|,?\s*(active|approximately|ca\.|fl\.|\d).*$','',s)).strip(' ,.')
def qnames(a):
    """distinct 'Surname Given' latin spellings, deduped by surname"""
    out={}
    for v in ([a['lname']] if a['lname'] else [])+([a['gname']] if a['gname'] else [])+[v for v in a['var'] if ',' in v]+[' '.join([n.split()[-1]+',']+n.split()[:-1]) for n in [a['n'].get('en','')] if ' ' in n]:
        v=nodate(v)
        if not latin(v): continue
        p=asc(v).split(','); s=p[0].strip(); g=(p[1].split() if len(p)>1 else [''])
        g=g[0] if g else ''
        if len(s)<4 or g.endswith('.') or len(g)==1: continue
        out.setdefault((s.lower(),g.lower()),(s,g))
    # collapse to max 7
    return list(out.values())[:8]
X={'m':'http://www.loc.gov/MARC21/slim'}
def marc(root,src):
    for r in root.iter('{http://www.loc.gov/MARC21/slim}record'): yield marc1(r,src)
def marc1(r,src):
    N='{http://www.loc.gov/MARC21/slim}'
    cf={c.get('tag'):c.text or '' for c in r.findall(N+'controlfield')}
    df=[(d.get('tag'),[(s.get('code'),s.text or '') for s in d.findall(N+'subfield')]) for d in r.findall(N+'datafield')]
    return norm(cf,df,src)
def norm(cf,df,src):
    au=[];pl=[];pub=[];yr='';tit='';ot='';lang=[];ol=[];tr=False;ed='';note=''
    f8=cf.get('008','')
    for t,s in df:
        d=dict(reversed(s))
        if t in('100','700'):
            rel=' '.join(v for k,v in s if k in'4e').lower()
            if t=='700' and 't' in d: continue
            if t=='100' or 'aut' in rel or 'verf' in rel: au.append([d.get('a','')+(' '+d['b'] if 'b' in d else '')+(' '+d['c'] if 'c' in d else ''),d.get('d',''),[v for k,v in s if k=='0'],t=='100'])
            elif not rel: au.append([d.get('a',''),d.get('d',''),[v for k,v in s if k=='0'],False])
        elif t in('260','264'):
            pl+=[v for k,v in s if k=='a']; pub+=[v for k,v in s if k=='b']; yr=yr or d.get('c','')
        elif t=='245': tit=' '.join(v for k,v in s if k in'anp'); sub=d.get('b',''); tit+=(' : '+sub if sub else ''); note=d.get('c','')
        elif t=='240' : ot=d.get('a','')
        elif t=='041': lang+=[v for k,v in s if k=='a']; ol+=[v for k,v in s if k=='h']
    return dict(src=src,id=cf.get('001',''),au=au,title=tit,resp=note,ot=ot,lang=lang or [f8[35:38]],ol=ol,year=(f8[7:11] if re.match(r'\d{4}',f8[7:11]) else yr),pl=pl,pub=pub,cc=f8[15:18].strip(),typ=r_type(cf))
def r_type(cf): return ''
def sru(base,query,src,step=100,mx=3000,extra='&recordSchema=marcxml',ver='1.1'):
    i=1;out=[]
    while True:
        s=get(f'{base}?version={ver}&operation=searchRetrieve&maximumRecords={step}&startRecord={i}{extra}&query={q(query)}')
        if not s: break
        m=re.search(r'numberOfRecords>(\d+)',s)
        if not m: break
        try: root=ET.fromstring(s)
        except Exception as e: print('xml',src,query,e); break
        out.append(root); i+=step
        if i>int(m[1]) or i>mx: break
    return out
K='https://sru.k10plus.de/opac-de-627'
def k10(a):
    r=[]
    for g in a['gnd'][:2]: r+=[x for root in sru(K,'pica.nid='+g,'k10') for x in marc(root,'k10')]
    if not a['gnd']:
        for s,g in qnames(a)[:4]: r+=[x for root in sru(K,f'pica.per="{s}, {g}"','k10',mx=300) for x in marc(root,'k10')]
    return r
def loc(a):
    r=[]; n=qnames(a)[:2]
    for s,g in n: r+=[x for root in sru('http://lx2.loc.gov:210/lcdb',f'bath.personalName="{s}, {g}"' if g else f'bath.personalName="{s}"','loc',mx=500) for x in marc(root,'loc')]
    return r
def L(x): return x if isinstance(x,list) else [] if x is None else [x]
def txt(x): return x.get('#text','') if isinstance(x,dict) else (x or '')
def harv(a):
    if not a['lname']: return []
    r=[];st=0
    while True:
        s=get('https://api.lib.harvard.edu/v2/items.json?limit=100&start=%d&name=%s'%(st,q(nodate(a['lname']))))
        if not s: break
        d=json.loads(s); it=(d.get('items') or {})
        for m in L(it.get('mods')) if it else []:
            au=[];first=True
            for n in L(m.get('name')):
                rel=[txt(t) for ro in L(n.get('role')) for t in L(ro.get('roleTerm'))]
                if n.get('@type')!='personal' or rel and not any(t in('creator','author','aut') for t in rel): continue
                np=L(n.get('namePart')); au.append([' '.join(txt(p) for p in np if not(isinstance(p,dict) and p.get('@type')=='date')),' '.join(txt(p) for p in np if isinstance(p,dict) and p.get('@type')=='date'),[],first]); first=False
            oi=L(m.get('originInfo')); pl=[txt(t) for o in oi for p in L(o.get('place')) for t in L(p.get('placeTerm')) if not(isinstance(t,dict) and t.get('@authority')=='marccountry')]
            cc=[txt(t) for o in oi for p in L(o.get('place')) for t in L(p.get('placeTerm')) if isinstance(t,dict) and t.get('@type')=='code']
            yr=[txt(y) for o in oi for y in L(o.get('dateIssued'))]
            ti=L(m.get('titleInfo')); t0=ti[0] if ti else {}
            if m.get('typeOfResource') not in('text',) and 'text' not in [txt(z) for z in L(m.get('typeOfResource'))]: continue
            ri=m.get('recordInfo') or {}; ri=L(ri)[0] if ri else {}
            r.append(dict(src='harv',id=txt(L(ri.get('recordIdentifier'))[0]) if ri.get('recordIdentifier') else '',au=au,title=str(t0.get('title',''))+(' : '+str(t0['subTitle']) if t0.get('subTitle') else ''),resp=' '.join(txt(n) for n in L(m.get('note')) if isinstance(n,dict) and 'respons' in n.get('@type','')),ot=' '.join(str(t.get('title')) for t in ti[1:] if t.get('@type')=='uniform'),lang=[txt(t) for l in L(m.get('language')) for t in L(l.get('languageTerm')) if t.get('@type')=='code'],ol=[],year=yr[0] if yr else '',pl=pl,pub=[],cc=cc[0] if cc else ''))
        st+=100
        if st>=min(1500,d['pagination']['numFound']): break
    return r
MX='{info:lc/xmlns/marcxchange-v2}'
def bnf(a):
    r=[]
    for s,g in qnames(a):
        for root in sru('https://catalogue.bnf.fr/api/SRU',f'bib.author all "{s} {g}"'.replace(' "','"'),'bnf',mx=400,extra='',ver='1.2'):
            for rec in root.iter():
                if not rec.tag.endswith('}record') or 'marcxchange' not in rec.tag: continue
                df=[(d.get('tag'),[(x.get('code'),x.text or '') for x in d]) for d in rec if d.tag.endswith('datafield')]
                au=[];pl=[];pub=[];yr='';tit='';lang=[];ol=[];ot='';resp='';idd=''
                for c in rec:
                    if c.get('tag')=='003': idd=(c.text or '').split('/')[-1]
                for t,sf in df:
                    d=dict(reversed(sf))
                    if t in('700','701','702'):
                        if d.get('4') in('070',None): au.append([d.get('a','')+', '+d.get('b',''),d.get('f',''),[d.get('3','')],t=='700'])
                    elif t in('210','214','219'): pl+=[v for k,v in sf if k=='a']; pub+=[v for k,v in sf if k=='c']; yr=yr or d.get('d','')
                    elif t=='200': tit=d.get('a','')+(' : '+d['e'] if 'e' in d else ''); resp=d.get('f','')
                    elif t=='101': lang+=[v for k,v in sf if k=='a']; ol+=[v for k,v in sf if k=='c']
                    elif t in('500','454'): ot=ot or d.get('a',d.get('t',''))
                r.append(dict(src='bnf',id=idd,au=au,title=tit,resp=resp,ot=ot,lang=lang,ol=ol,year=yr,pl=pl,pub=pub,cc=''))
    return r
def pol(a):
    r=[]
    for s,g in qnames(a):
        s_=get('https://data.bn.org.pl/api/institutions/bibs.json?limit=100&author='+q(f'{s} {g}'))
        for b in json.loads(s_)['bibs'] if s_ else []:
            m=b['marc']['fields']; cf={};df=[]
            for f in m:
                for t,v in f.items():
                    if isinstance(v,str): cf[t]=v
                    else: df.append((t,[(k,x) for z in v['subfields'] for k,x in z.items()]))
            z=norm(cf,df,'pol'); z['id']=str(b['id']); z['kind']=b['kind']; r.append(z)
    return r
def sbn(a):
    r=[]
    for s,g in qnames(a)[:5]:
        x=get('https://opac.sbn.it/opacmobilegw/search.json?rows=100&start=0&any='+q(f'{s} {g}'))
        try: d=json.loads(x)
        except Exception: continue
        for b in d.get('briefRecords',[]):
            p=b.get('pubblicazione') or ''; c=p.split(' : ')[0]
            r.append(dict(src='sbn',id=b['codiceIdentificativo'],au=[[b.get('autorePrincipale') or '','',[],True]],title=b.get('titolo') or '',resp='',ot='',lang=[],ol=[],year=p,pl=[c],pub=[p],cc='',kind=b.get('tipo')))
    return r
def libris(a):
    r=[]
    for s,g in qnames(a):
        x=get('https://libris.kb.se/xsearch?format=json&n=200&query='+q(f'förf:({s} {g})'))
        try: d=json.loads(x)['xsearch']
        except Exception: continue
        for b in d['list']:
            if b.get('type') not in('book','text','E-book'): continue
            cr=b.get('creator'); cr=cr if isinstance(cr,list) else [cr or '']; p=b.get('publisher') or ''; p=p if isinstance(p,list) else [p]
            t=b.get('title'); t=t[0] if isinstance(t,list) else t or ''
            dt=b.get('date') or ''; dt=dt[0] if isinstance(dt,list) else dt
            l=b.get('language') or []; l=l if isinstance(l,list) else [l]
            r.append(dict(src='libris',id=b['identifier'],au=[[c,'',[],i==0] for i,c in enumerate(cr)],title=t,resp='',ot='',lang=l,ol=[],year=dt,pl=[z.split(' : ')[0] for z in p if ' : ' in z],pub=p,cc=''))
    return r
def nb(a):
    r=[]
    for s,g in qnames(a):
        x=get('https://api.nb.no/catalog/v1/items?size=50&q='+q(f'namecreators:"{s}, {g}"'))
        try: d=json.loads(x).get('_embedded',{}).get('items',[])
        except Exception: continue
        for b in d:
            m=b['metadata']
            if 'bøker' not in m.get('mediaTypes',[]): continue
            r.append(dict(src='nb',id=b['id'],au=[[c,'',[],i==0] for i,c in enumerate(m.get('creators',[]))],title=m.get('title',''),resp='',ot='',lang=[l['code'] for l in m.get('languages',[])],ol=[],year=m.get('originInfo',{}).get('issued',''),pl=[m.get('geographic',{}).get('city','')],pub=[m.get('originInfo',{}).get('publisher','')],cc=''))
    return r
def est():
    r=[]; keys={asc(s).lower() for a in A for s,_ in qnames(a)}
    keys|={k.replace('ch','ts') for k in keys}
    import zipfile
    for f in('eestikeelne','muukeelne'):
        z=zipfile.ZipFile(f'erb_{f}.zip')
        for _,el in ET.iterparse(z.open(z.namelist()[0])):
            if el.tag=='{http://www.loc.gov/MARC21/slim}record':
                x=marc1(el,'est'); el.clear()
                if 'geo' in x['ol'] or 'geo' in x['lang'] or any(asc(u[0]).split(',')[0].lower() in keys or re.search(r'(dze|dse|[sš]vili|iani|uri|eli|ava|ia|ua),',u[0]) for u in x['au']) : r.append(x)
    return r
def bulk():
    return [x for qq in('pica.osp=geo','pica.spr=geo') for root in sru(K,qq,'k10',mx=20000) for x in marc(root,'k10')]
def job(n,f,w):
    t=time.time()
    with T(w) as p: rr=[]; 
    out=[]
    with T(w) as p:
        for a,r in zip(A,p.map(lambda a:safe(f,a),A)): out+=r
    print(n,len(out),round(time.time()-t),flush=True); return out
def safe(f,a):
    try: return f(a)
    except Exception as e: print('!',f.__name__,a['n'].get('en'),repr(e)[:100],flush=True); return []
if __name__=='__main__':
    jobs=dict(k10=(k10,4),loc=(loc,3),harv=(harv,3),bnf=(bnf,4),pol=(pol,4),sbn=(sbn,4),libris=(libris,4),nb=(nb,4))
    print(len(A),'authors')
    with T(10) as p:
        fs=[p.submit(job,n,f,w) for n,(f,w) in jobs.items()]+[p.submit(est),p.submit(bulk)]
        allr=[x for f in fs for x in f.result()]
    seen=set()
    with open('raw.jsonl','w',encoding='utf8') as o:
        for x in allr:
            k=(x['src'],x['id'])
            if k in seen: continue
            seen.add(k); o.write(json.dumps(x,ensure_ascii=False)+'\n')
    print('unique',len(seen))
