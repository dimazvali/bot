import sys; sys.path.insert(0,'..')
from common import *; from excl import EXCL; from places import ex; import collections, unicodedata, glob
from build1 import city
W=json.load(open('wd2.json',encoding='utf8')); N={a['q']:a for a in W['authors']}; CI=json.load(open('cities.json',encoding='utf8'))
# birthplaces Wikidata lacks; read off the Georgian Wikipedia articles, coordinates from OSM
P={'sviri':['Свири','Sviri','სვირი',42.11,42.967],'bug':['Бугеули','Bugeuli','ბუგეული',42.541,43.062],'mul':['Мулахи','Mulakhi','მულახი',43.052,42.809],'ets':['Эцери','Etseri','ეწერი',42.092,42.389],'kho':['Хорга','Khorga','ხორგა',42.271,41.84],'oto':['Отобая','Otobaia','ოტობაია',42.489,41.637],'tir':['Тирдзниси','Tirdznisi','ტირძნისი',42.174,44.04],'nor':['Норио','Norio','ნორიო',41.789,44.978],'dzi':['Дзимити','Dzimiti','ძიმითი',41.995,42.061],'ghv':['Гвириши','Ghvirishi','ღვირიში',42.57,42.79],'sas':['Сасирети','Sasireti','სასირეთი',41.923,44.309],'gom':['Гоми','Gomi','გომი',42.101,42.383],'tsi':['Цинандали','Tsinandali','წინანდალი',41.894,45.572],'tsu':['Цуртави','Tsurtavi','ცურტავი',41.471,44.815]}
OV={'Q240954':'sviri','Q12866212':'bug','Q12868324':'mul','Q20558836':'ets','Q12359045':'ets','Q20560029':'kho','Q20560394':'oto','Q70252250':'tir','Q12865171':'nor','Q12869294':'dzi','Q24008048':'ghv','Q134502027':'sas','Q20558187':'gom','Q107639424':'tsi','Q1396501':'tsu','Q12867106':'Q_KHONI','Q3652728':'Q_TELAVI','Q12079435':'Q994','Q24007977':'Q_BATUMI','Q131310719':'Q16379692','Q12863213':'Q994','Q20561003':'Q994','Q97250341':'Q_BATUMI','Q20561203':'Q4191231'}
EPI={'Q1396501','Q12867106'} | {a['q'] for a in W['authors'] if a['n'].get('en')=='Shota Rustaveli'}   # placed by the epithet, the birthplace itself is not known
byen={v['n'].get('en'):k for k,v in W['places'].items()}
OV={k:{'Q_KHONI':byen['Khoni'],'Q_TELAVI':byen['Telavi'],'Q_BATUMI':byen['Batumi']}.get(v,v) for k,v in OV.items()}
KR=dict(zip('აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ','а б г д е в з т и к л м н о п ж р с т у п к г к ш ч ц дз ц ч х дж х'.split()))
KE=dict(zip('აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ','a b g d e v z t i k l m n o p zh r s t u p k gh q sh ch ts dz ts ch kh j h'.split()))
tl=lambda s,M:' '.join(w[:1].upper()+w[1:] for w in ''.join(M.get(c,c) for c in s).split())
np=lambda s:re.sub(r'\s*\(.*?\)','',s).split(', ')[0] if s else s
FIXRU={'Trialeti':'Триалети','Khidistavi':'Хидистави','Orka':'Орка','Iq\'alto':'Икалто','Stepantsminda':'Степанцминда'}
def place(k):
    if k in P: return P[k]
    v=W['places'].get(k)
    if not v or not v['c'] or k in('Q230','Q15180'): return None
    n=v['n']; ka=np(n.get('ka')); en=np(n.get('en')) or tl(ka,KE); ru=FIXRU.get(en) or np(n.get('ru')) or tl(ka,KR)
    return [ru,en,ka or en,round(v['c'][0][0],3),round(v['c'][0][1],3)]
NFIX={'Aleksandr Ebanoidze':[None,None,'ალექსანდრე ებანოიძე'],'Ekaterine Togonidze':[None,None,'ეკატერინე ტოგონიძე'],'Vakhtang VI of Kartli':[None,'Vakhtang VI',None],'Prince David of Georgia':['Давид Багратиони','David Bagrationi',None],'Salome Benidze':['Саломе Бенидзе',None,'სალომე ბენიძე'],'Aleksandr Chachikov':[None,None,'ალექსანდრე ჩაჩიკოვი'],'David IV of Georgia':[None,'David IV the Builder',None],'Drako Lokkhard':[None,None,'დრაკო ლოკჰარდი'],'Abo Iashaghashvili':['Або Иашагашвили',None,'აბო იაშაღაშვილი'],'Teimuraz I of Kakheti':[None,'Teimuraz I',None],'Téona Grenade':['Теона Гренад',None,'თეონა გრენადი'],'Teimuraz II of Kakheti':[None,'Teimuraz II',None],'Giorgi Ciklauri':['Гиорги Циклаури','Giorgi Tsiklauri','გიორგი წიკლაური'],'Egnate Ninoshvili':['Эгнате Ниношвили',None,None],'Chola Lomtatidze':['Чола Ломтатидзе',None,None],'Shio Aragvispireli':['Шио Арагвиспирели',None,None],'Vakhtang Orbeliani':[None,None,None],'Prince Ioane of Georgia':[None,'Ioane Bagrationi',None],'Prince Teimuraz of Georgia':[None,'Teimuraz Bagrationi',None]}
def name(a):
    return [f or x for f,x in zip(NFIX.get(a['n'].get('en'),[None]*3),name0(a))]
def name0(a):
    n=a['n']; ka=re.sub(r'\s*\(.*?\)','',n['ka']) if 'ka' in n else None
    en=re.sub(r'\s*\(.*?\)','',n['en']) if 'en' in n else tl(ka,KE)
    ru=n.get('ru')
    if ru:
        ru=re.sub(r'\s*\(.*?\)','',ru)
        if ',' in ru: s,g=ru.split(',',1); ru=(g.split()[0]+' '+s).strip()
        p=ru.split()
        if len(p)==3 and re.search(r'(вич|вна)$',p[1]): ru=p[0]+' '+p[2]
    else: ru=tl(ka,KR) if ka else en
    return [ru,en,ka or en]
LC=dict(ger='de',deu='de',fre='fr',fra='fr',geo='ka',kat='ka',rus='ru',eng='en',ita='it',spa='es',pol='pl',cze='cs',ces='cs',slo='sk',slk='sk',hun='hu',swe='sv',nor='no',nob='no',nno='no',dan='da',dut='nl',nld='nl',est='et',lav='lv',lit='lt',ukr='uk',bel='be',arm='hy',hye='hy',aze='az',tur='tr',ara='ar',per='fa',fas='fa',heb='he',bul='bg',rum='ro',ron='ro',scc='sr',srp='sr',scr='hr',hrv='hr',slv='sl',mac='mk',mkd='mk',alb='sq',sqi='sq',gre='el',ell='el',fin='fi',jpn='ja',chi='zh',zho='zh',hin='hi',ben='bn',mon='mn',uzb='uz',kaz='kk',kir='ky',tgk='tg',tuk='tk',tat='tt',oss='os',abk='ab',ava='av',che='ce',mol='ro',epo='eo',cat='ca',por='pt',lat='la',sla='',mul='',und='',zxx='',abk_='ab',kbd='kbd',cau='',xal='xal',udm='udm',yid='yi',kor='ko',vie='vi')
def mk(t,src):
    """catalogue romanisation -> Georgian letters, only when it is certain"""
    s=unicodedata.normalize('NFC',t)
    s=re.sub('[ʻʿ‘`̕ʹʼ’]',"'",unicodedata.normalize('NFC',s.replace("̕","'"))).lower()
    if not re.search(r"[a-z]",s) or not re.search(r"[ptkcč]'",s): return None
    j={'ǰ':'ჯ','j̄':'ძ'}
    M=[("p'",'ფ'),("t'",'თ'),("k'",'ქ'),("č'",'ჩ'),("c'",'ც'),('ǰ','ჯ'),('ż','ძ'),('ž','ჟ'),('š','შ'),('č','ჭ'),('ġ','ღ'),('γ','ღ'),('j','ძ' if src=='k10' else 'ჯ')]
    s=s.replace('ż','ż').replace('ǰ','ǰ')
    for a,b in M: s=s.replace(a,b)
    T=dict(zip('abgdevziklmnoprstuqcxh','აბგდევზიკლმნოპრსტუყწხჰ'))
    s=''.join(T.get(c,c) for c in s)
    return None if re.search(r"[^\u10d0-\u10f0\d\s.,:;!?()\-–—\"'«»„“…&/\[\]]",s) else s
def ru(t,src):
    s=unicodedata.normalize('NFC',t); s=re.sub("[ʹʼ’]","'",s)
    H=lambda p:[(a,b) for a,b in (x.split('=') for x in p.split())]
    base=H("a=а b=б v=в g=г d=д e=е z=з i=и k=к l=л m=м n=н o=о p=п r=р s=с t=т u=у f=ф y=ы '=ь ʺ=ъ \"=\" ė=э ë=ё")
    if src in('k10','libris'): M=H("šč=щ ch=х ja=я ju=ю jo=ё č=ч š=ш ž=ж c=ц x=х j=й")
    elif src in('loc','harv'): s=s.replace('︠','').replace('︡','\u0001'); M=H("shch=щ zh=ж kh=х ch=ч sh=ш")+[('i\u0001a\u0001','я'),('ia\u0001','я'),('iu\u0001','ю'),('ts\u0001','ц'),('ie\u0001','е'),('ĭ','й'),('ī','и')]
    elif src in('bnf','pol'): M=H("ŝ=щ â=я û=ю h=х č=ч š=ш ž=ж c=ц j=й è=э ''=ъ")
    else: return None
    out='';i=0;M=M+base
    while i<len(s):
        for a,b in M:
            if s[i:i+len(a)].lower()==a:
                out+=b.upper() if s[i].isupper() else b; i+=len(a); break
        else: out+=s[i]; i+=1
    if len(re.findall(r'\b[IVX]+\b',t))>0 or re.search(r'[a-zA-Z\u0001]',out) or re.search(r'(^|\s)[ыьъ]',out,re.I): return None
    return out
def title(r):
    t=re.sub('[\x80-\x9f\u200c\u200d]','',r['title']); t=t.replace('<<','').replace('>>','')
    if r['src'] in('sbn','pol'): t=t.split(' / ')[0]
    t=re.sub(r'\s*: :\s*',' : ',t); t=re.sub(r'[\s/:;,=]+$','',re.sub(r'\s+',' ',t)).strip(' @[]')
    if set(r['lang'])=={'geo'}: t=mk(t,r['src']) or t
    if set(r['lang'])=={'rus'}: t=ru(t,r['src']) or t
    if t.count('[')!=t.count(']'): t=t.replace('[','').replace(']','')
    t=re.sub(r'\s*:?\s*=\s*:?\s*',' = ',t) if ' = ' in t or '=:' in t or ': =' in t else t
    t=t.replace(' : ',': ').replace('︠','').replace('︡','')
    return (t[:1] if 'ა'<=t[:1]<='ჿ' else t[:1].upper())+t[1:110]+('…' if len(t)>111 else '')
def year(r):
    m=re.findall(r'(?<!\d)(1[5-9]\d\d|20[0-2]\d)(?!\d)',str(r['year'] or '')); return int(m[0]) if m else 0
# LC control number (for links) sits in field 010 of the cached answers
lccn={}
for f in glob.glob('cache/*'):
    h=open(f,encoding='utf8').read(200)
    if 'zs:searchRetrieveResponse' not in h: continue
    s=open(f,encoding='utf8').read()
    for rec in re.findall(r'<record xmlns="http://www.loc.gov/MARC21/slim">(.*?)</record>',s,re.S):
        a=re.search(r'tag="001">([^<]+)',rec); b=re.search(r'tag="010".*?code="a">([^<]+)',rec,re.S)
        if a and b: lccn[a[1]]=b[1].strip().replace(' ','')
SRC=['k10','loc','harv','bnf','pol','sbn','libris','nb','est']
def rid(r):
    i=r['id']
    if r['src']=='loc': return lccn.get(i,'')
    if r['src']=='sbn': return i.replace('IT\\ICCU\\','').replace('\\','')
    if r['src']=='libris': return i.split('/')[-1]
    if r['src']=='pol': return ''
    return i
R=[];seen=set()
for l in open('matched.jsonl',encoding='utf8'):
    r=json.loads(l)
    if (r['src'],r['id']) in seen and r['id']: continue
    seen.add((r['src'],r['id'])); R.append(r)
groups=collections.defaultdict(lambda:collections.defaultdict(list)); stat=collections.Counter()
for r in R:
    cs=list(dict.fromkeys(c for c in map(city,r['pl']) if c))
    if re.search('ATC Books|distributed by',' '.join(r['pub'])) or len(cs)>1: cs=[c for c in cs if c!='Ann Arbor, Michigan']
    if not cs: stat['no place']+=1; continue
    ls=[LC.get(x[:3].strip(),'') for x in r['lang'] if x.strip()]; ls=list(dict.fromkeys(x for x in ls if x))
    L='+'.join(ls[:2]) if len(ls)<3 else ls[0]+'+'
    if not ls and r['src']=='sbn' and CI[cs[0]]['c'][1]<19 and CI[cs[0]]['c'][0]<46.6 and CI[cs[0]]['c'][1]>7: L='it'
    y=year(r)
    for q in r['m']:
        if q in ex: continue
        if 'Mcḫetha' in r['title']: continue   # an archaeologist of the same name
        groups[(q,cs[0],y)][r['src']].append((L,title(r),rid(r),cs))
books=[]
for (q,c,y),by in groups.items():
    # the same edition sits in several catalogues: take, per language, the catalogue that knows most editions of that author/city/year
    pl=collections.defaultdict(lambda:collections.defaultdict(list))
    for s,v in by.items():
        for x in v: pl[x[0].split('+')[0]][s].append(x)
    if len(pl)>1: pl.pop('',None)
    for L,v in pl.items():
        s=max(v,key=lambda k:(len({x[1].lower()[:24] for x in v[k]}),-SRC.index(k)))
        t={}
        for x in v[s]: t.setdefault(re.sub(r'\W','',x[1].lower())[:24],x)
        stat['merged']+=sum(len(z) for z in v.values())-len(t)
        for x in t.values(): books.append((q,x[3],y,x[0],x[1],s,x[2]))
au={}; nop=collections.Counter()
for b in books:
    q=b[0]; k=OV.get(q) or (N[q]['pl'][0] if N[q]['pl'] else None); p=place(k) if k else None
    if p: au[q]=(k,p)
    else: nop[q]+=1
print('raw',len(R),'editions',len(books),'authors',len(au),'no birthplace:',[(N[q]['n'].get('ka'),c) for q,c in nop.most_common()],stat)
books=[b for b in books if b[0] in au]
C=[c for c,_ in collections.Counter(c for b in books for c in b[1]).most_common()]
qs=[q for q,_ in collections.Counter(b[0] for b in books).most_common()]
bp=list(dict.fromkeys(au[q][0] for q in qs)); langs=[l for l,_ in collections.Counter(b[3] for b in books).most_common()]
yr=lambda v:int(v[0][1:5]) if v and v[0][1:5].isdigit() else 0
def slug(a): return re.sub(r'[^a-z0-9]+','-',unicodedata.normalize('NFD',name(a)[1]).encode('ascii','ignore').decode().lower()).strip('-')
sl=[slug(N[q]) for q in qs]; sl=[x if x not in sl[:i] else x+'-'+str(yr(N[qs[i]]['b'])) for i,x in enumerate(sl)]; assert len(set(sl))==len(sl)
CR={'Gori, Georgia':'Gori'}
D=dict(built='2026-12-17',src=SRC,langs=langs,
 cities=[[CI[c]['n'][0],CI[c]['n'][1],np(CI[c]['n'][2]) or CI[c]['n'][1],round(CI[c]['c'][0],2),round(CI[c]['c'][1],2)] for c in C],
 births=[au[next(q for q in qs if au[q][0]==k)][1] for k in bp],
 authors=[[sl[i]]+name(N[q])+[yr(N[q]['b']),yr(N[q]['d']),bp.index(au[q][0]),1 if q in EPI else 0,[N[q]['wp'].get(l,'') for l in('ru','en','ka')]] for i,q in enumerate(qs)],
 books=sorted([[qs.index(b[0]),[C.index(c) for c in b[1]] if len(b[1])>1 else C.index(b[1][0]),b[2],langs.index(b[3]),b[4],SRC.index(b[5]),b[6]] for b in books],key=lambda b:(b[0],b[2])))
out=sys.argv[1]; s=json.dumps(D,ensure_ascii=False,separators=(',',':')); open(out,'w',encoding='utf8',newline='\n').write(s)
import gzip; print(len(s.encode()),len(gzip.compress(s.encode())))
print('cities',len(C),'langs',[(l,c) for l,c in collections.Counter(b[3] for b in books).most_common(60)])
print('top',[(name(N[q])[0],c,len({x for b in books if b[0]==q for x in b[1]})) for q,c in collections.Counter(b[0] for b in books).most_common(25)])
print('cities',[(CI[c]['n'][0],n) for c,n in collections.Counter(c for b in books for c in b[1]).most_common()])
print('years',sorted(collections.Counter(b[2]//10*10 for b in books).items()))
print('no id',sum(not b[6] for b in books),'names',[a[1:4] for a in D['authors'][:400:9]])
for b in books[::90]: print(N[b[0]]['n'].get('en'),b[1:])
