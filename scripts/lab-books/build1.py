import sys; sys.path.insert(0,'..')
from common import *; from excl import EXCL; from places import clean; import collections
CITY='''Tbilisi:t['ʿʹʼh]*p?h?i?b?i?l?[ib]+[ls]+i?s+[isou]*|a?tbilis\\w*|tbiblisi|tbillisi|tblis+i|thp?h?ilis+i|tp'?h?ilisi|tiflis.*|tiftis|thiflis|t.?bilbi|თბილისი|თფილისი|тбилиси|[ik]\\.? ?tpilisi|ibilisi|ivlisi|tibilissi|თბ|թիֆլիս|թբիլիսի|t.?b?i?lisi .*|tbilisi[$ ].*|t.?bilis+i.*|thbilis+i.*
Batumi:bat.?h?[uo]m.*|ბათუმი
Kutaisi:k.?h?ut.?h?ais+i?
Gori, Georgia:gori
Zugdidi:zugdidi
Sukhumi:a[qk](?:,? ?[eé]ditions.*)?|s[uo](?:[kxh]+|ch)umi?|aqẇa|aqwa|so&032e|humi
Signagi:signagi|siġnaġi
Tskhinvali:stalinir.*|tskhinval.*
Natakhtari:nataxtari
Moscow:mos[kcqv].*|мосва|москва.*|moscou.*
Saint Petersburg:peterbur.*|len+?i?n?i?n?grad|lenigrad|léningrad|ленинград|s.*peters?b.*|petersburg|sankt.*|saint-p.*
Berlin:berlin.*|bln.*|schoneiche.*
Frankfurt:fran?k?furt.*
Paris:pari[sszžz]h?i?\\b.*|parizi|pariž|paris .*|montrouge.*
Ann Arbor, Michigan:ann arbor
Yerevan:h?[ey]re[vw][ae]n.*|yêrêvan|ereran|երեւան|երևան|երեվան
Munich:munchen|münchen|munich|miunxeni
Yerevan:yerevan.*
Tallinn:tallinn
Tartu:tartu
Jena:jena|iena
Warsaw:warszawa.*|warsz?aw.?
Kraków:krak.w
Ludwigsburg:ludwigsburg
Leipzig:leipzig
London:.*london.*|hammersmith
Hamburg:hamburg
Reinbek:reinbek.*
Halle (Saale):halle.*
New York City:new york.*
Venice:venezia
Konstanz:konstanz
Tübingen:tubingen|tübingen
Zurich:zu?e?rich|zürich|ennetbaden
Malmö:malmö|malmo
Champaign, Illinois:champaign.*
Kyiv:ky.?.?v|kiev.?|kyïv|kiïv|киев
Milan:milano.*
Budapest:budapesh?t
Oslo:oslo
Geneva:gen[eèé]ve
Vienna:wien
Stuttgart:stuttgart
Tel Aviv:.*tel.aviv.*
Rome:roma|villanova.*
Heidelberg:heidelberg
Istanbul:konstantinop.*|.*[iİ].?stanbul.*
Wiesbaden:wiesbaden
Prague:praha
Barcelona:barcelon[ao]
Gothenburg:g[oö]teborg
Dresden:dresden
Wuppertal:wuppertal
Sejny:sejny
Klagenfurt:klagenfurt.*
Bonn:bonn
Jestetten:jestetten
Albany, New York:albany
Merzig:merzig
Cologne:k[oö]ln
Würzburg:w[uü]rzburg
Greiz:greiz.*
Brno:brno
Vilnius:vilnius
Aachen:aachen
Minsk:m[iì]nsk
Liège:li[eè]ge
Weimar:weimar
Jerusalem:y?rws?š?alayim|ירושלים|ierusalaimi|ierušalaimi|yerushala?y?im
Beirut:p[eēê]yr.*|antelias|lebanon|պէյրութ
Lausanne:lausanne.*
Stockholm:stockholm
Neubrandenburg:neubrandenburg
Bern:berne?.*
Netanya:netanija
Baku:bak[iıuy]|bakou|baky
Oxford:oxford
Tehran:tihr.n|tehran
Belgrade:beograd
Dushanbe:du[sš]anbe
Chișinău:ki[sš]in[eė]u
Reutlingen:reutlingen
Grozny:groznyj
Potsdam:potsdam.*
Boston:boston
Tashkent:toshkent|ta[sš]kent|ta[sš]qand
San Sebastián_:zzz
Padua:padova
Eboli:eboli.*
Feltre:feltre
Como:como
Bari:bari
Borgomanero:borgomaner?o.*
Remetschwil:remetschwil
Ulaanbaatar:ulaanbaatar
Basel:basel
Karlsruhe:karlsruhe
Coimbra:coimbra
Graz:graz
Zaprešić:zapre[sš]i[cć]
Melbourne:melbourne.*|brunswick, victoria
Quebec City:qu[eé]bec
Saarbrücken:saarb.*
Athens:athe?.?na
Münster:m[uü]nster
Preveza:preveza
Strasbourg:stra[sß]+bo?urg
Düsseldorf:d[uü]sseldorf
New Delhi:new delhi
Sydney:sydney
Bishkek:bi[sš]kek
Rendsburg:rendsburg
Damascus:dima[sš]q
Kazan:kazan
Sofia:sofija
Riga:r[iī]ga
Rostov-on-Don:rostov.*
Bloomington, Indiana:bloomington.*
Makhachkala:makhachkala
Nalchik:nal.?(?:ch|č)ik
Alexandria:a[gġ]h?eksandria|աղեքսանդրիա
Nottingham:nottingham
Málaga:m[aá]laga
Bnei Brak:bene bera.*|בני ברק
Santiago:santiago de chile
Turin:torino
Bydgoszcz:bydgoszcz
Lublin:lublin
Gdańsk:gda[nń]sk
Wrocław:wroc[lł]aw
Pelplin:pelplin
Fano:fano.*
Bologna:bologna
Florence:firenze.*
Massa, Tuscany:massa
Caltanissetta:caltanissetta.*
Ragusa, Sicily:ragusa
Udine:udine
Copenhagen:kbh
Linköping:link.p
Falun:falun
Tirana:tiran[eë]
Sarajevo:sarajevo
Leuville-sur-Orge:levili
Tunis:kart.ageni-tunisi
Rheinsberg:rheinsberg
Nantes:nantes
Łódź:.*[łl].?d.?[zź].?
Bratislava:.*bratislav.*
Sapporo:sapporo
Szeged:szeged
Versailles, Yvelines:versailles
Gagra:gagra
Oldenburg (city):oldenburgi?
Nuremberg:nürnberg
Rottenburg am Neckar:rottenburg
Madrid:madrid
Ostrava:ostrava
Leonberg:leonberg
The Hague:the hague
Freiburg im Breisgau:freiburg.*
Nizhny Novgorod:nizhn.*|нижний.*
Amsterdam:amsterdam.*
Jordanville, New York:jordanville.*'''
CITY=[(l.split(':',1)[0],re.compile('(?:'+l.split(':',1)[1]+')$',re.I)) for l in CITY.split('\n')]
def strip(s):
    import unicodedata
    return re.sub(r"[ʻʹʿʼʺ̕`']","'",''.join(c for c in unicodedata.normalize('NFC',s)))
def city(p):
    p=strip(clean(p))
    if not p or re.match(r'\d\d-|impr',p): return None
    for q in (p,p.replace("'",'')):
        for n,r in CITY:
            if r.match(q): return n
    return None
if __name__=='__main__':
    un=collections.Counter(); R=[json.loads(l) for l in open('matched.jsonl',encoding='utf8')]
    ct=collections.Counter()
    for r in R:
        r['c']=list(dict.fromkeys(c for c in map(city,r['pl']) if c))
        for c in r['c']: ct[c]+=1
        for p in r['pl']:
            if not city(p): un[clean(p)]+=1
    print('UNMAPPED',un.most_common(80))
    json.dump(R,open('r2.json','w',encoding='utf8'),ensure_ascii=False)
    names=[n for n,_ in CITY if n in ct]; out={}
    for i in range(0,len(names),40):
        b=names[i:i+40]
        s=get('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&sites=enwiki&languages=en|ru|ka&props=labels|claims|sitelinks&sitefilter=enwiki&titles='+urllib.parse.quote('|'.join(b)),delay=1)
        for k,e in json.loads(s)['entities'].items():
            if 'labels' not in e: print('??',e); continue
            c=[x['mainsnak']['datavalue']['value'] for x in e['claims'].get('P625',[]) if 'datavalue' in x['mainsnak']]
            if not c: print('NOCOORD',e['sitelinks']); continue
            out[e['sitelinks']['enwiki']['title']]=dict(q=k,n=[e['labels'].get(l,{}).get('value') for l in('ru','en','ka')],c=[c[0]['latitude'],c[0]['longitude']])
    print('missing',[n for n in names if n not in out])
    json.dump(out,open('cities.json','w',encoding='utf8'),ensure_ascii=False)
    for n,v in out.items(): print(n,v['n'],[round(x,1) for x in v['c']],ct[n],end=' ; ')
    print(); 
    for n in ['Ann Arbor, Michigan','Jena','Nantes','Venice','Sejny','Konstanz']:
        print('==',n); [print('  ',r['src'],r['au'][0][0] if r['au'] else '',r['year'],r['lang'],r['title'][:70],r['pub'][:2]) for r in R if n in r['c']][:0]
        for r in [r for r in R if n in r['c']][:9]: print('  ',r['src'],r['au'][0][0] if r['au'] else '',r['year'],r['lang'],r['title'][:70],r['pub'][:2])
    from places import ex,N
    W=json.load(open('wd2.json',encoding='utf8'))
    cnt=collections.Counter(q for r in R if r['c'] for q in r['m'] if q not in ex)
    print('\nAUTHORS',len(cnt))
    print('NOPL',[(N[q]['n'].get('en') or N[q]['n'].get('ka'),q,c) for q,c in cnt.most_common() if not N[q]['pl'] or not W['places'].get(N[q]['pl'][0],{}).get('c')])
    pp=collections.Counter(N[q]['pl'][0] for q in cnt if N[q]['pl'])
    print('PLACES',' ; '.join(f"{p} {W['places'][p]['n'].get('en')}|{W['places'][p]['n'].get('ru')}|{W['places'][p]['n'].get('ka')} {[round(x,1) for x in (W['places'][p]['c'] or [[0,0]])[0]]} {c}" for p,c in pp.most_common()))
