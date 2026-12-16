import json,re,sqlite3,sys,os,collections
T,O=json.load(open('raw.json',encoding='utf8'))
URL={2021:'46405/soflis_meurneoba_2021.pdf',2022:'54293/soflis_meurneoba_2022.pdf',2023:'63197/AGRICULTURE-OF-GEORGIA-2023.pdf',2024:'71258/2024-wlis-soflis-meurneoba.pdf',2025:'80108/2025-wlis-soflis-meurneoba.pdf'}
SUB=[('orientaion','orientation'),('Avarage','Average'),('enterpises','enterprises'),('turckey','turkey'),('vegatables','vegetables'),('Remaning Regions','remaining regions'),('intake','consumption'),('agricultural orientation and sex','agricultural orientation and sex')]
def n(s):
    for a,b in SUB: s=s.replace(a,b)
    s=re.sub(r'\*+','',s).replace('Samegrelo- Zemo','Samegrelo-Zemo'); return re.sub(r'\s+',' ',s).strip()
def title(t):
    t=n(t)
    if t=='Distribution of agricultural holdings by purpose of agricultural production': t='Distribution of agricultural holdings by regions and purpose of agricultural production'
    if t=='Shares of agricultural holdings by agricultural orientation': t='Shares of agricultural holdings by regions and agricultural orientation'
    if t=='Production of duck and goose meat': t+=' by regions'
    return t[0].upper()+t[1:]
def label(l):
    l=n(l)
    l=l.replace('primarily for 90% sale','primarily for sale').replace('for 10% own','for own').replace('90%) 90%','90%)')
    if l=='/ Total': l='Total'
    if l.lower()=='waste': l='Losses'
    return {'Cabbage, floral cabbage and broccoli':'Cabbage, floral cabbage and broccoli'}.get(l,l)
db=sys.argv[1]
if os.path.exists(db): os.remove(db)
c=sqlite3.connect(db)
c.executescript('''
CREATE TABLE editions(year INTEGER PRIMARY KEY,url TEXT,tables INTEGER);
CREATE TABLE tables(id INTEGER PRIMARY KEY,title TEXT UNIQUE,chapter TEXT);
CREATE TABLE table_editions(table_id INT REFERENCES tables(id),edition INT REFERENCES editions(year),number TEXT,unit TEXT,page INT);
CREATE TABLE series(id INTEGER PRIMARY KEY,table_id INT REFERENCES tables(id),section TEXT,grp TEXT,parent TEXT,label TEXT,sex TEXT,unit TEXT,ord INT,
  UNIQUE(table_id,section,grp,parent,label,sex));
CREATE TABLE observations(series_id INT REFERENCES series(id),year INT,edition INT REFERENCES editions(year),value REAL,raw TEXT,label_raw TEXT,preliminary INT,page INT,
  PRIMARY KEY(series_id,year,edition));
''')
for y,u in URL.items(): c.execute('INSERT INTO editions VALUES(?,?,?)',(y,'https://www.geostat.ge/media/'+u,len({t['number'] for t in T if t['edition']==y})))
tid={};units={};CH={'1':'General','2':'Plant growing','3':'Animal husbandry','4':'Food balance'}
seen=set()
for t in sorted(T,key=lambda t:-t['edition']):
    k=title(t['title'])
    if k not in tid: tid[k]=c.execute('INSERT INTO tables(title,chapter) VALUES(?,?)',(k,CH[t['number'][0]])).lastrowid; units[k]=n(t['unit']).replace('of the family holdings','')
    if (k,t['edition'],t['page']) in seen: print('dup table',k,t['edition'],t['page'])
    seen.add((k,t['edition'],t['page']))
    c.execute('INSERT INTO table_editions VALUES(?,?,?,?,?)',(tid[k],t['edition'],t['number'],n(t['unit']),t['page']))
sid={};dups=[]
for o in sorted(O,key=lambda o:-o['edition']):
    k=title(o['title']); sec,grp=n(o['section']),n(o['grp'])
    sec=re.sub(r'^% ','',sec); sec='' if sec=='(wheat, barley)' or k.startswith('Rural population') else sec
    grp=re.sub(r'^\(ths\. hectares\) ','',grp).replace('Production of annual grasses Average','Production of annual grasses').replace('Product of','Production of'); grp='Average '+grp if grp.startswith('yield of') else grp
    key=(tid[k],sec,grp,n(o['parent']),label(o['label']),o['sex'])
    if key not in sid:
        u=units[k]; m=re.search(r'\(([^()]*)\)\s*$',grp) or re.search(r'\(([^()]*)\)\s*$',sec)
        if m and re.search('ths|mil|mln|t/ha|GEL',m[1]): u=m[1]
        l5=key[4]
        if k.startswith('Balance') and sec.startswith('Per capita'):
            u={'Self-sufficiency ratio, %':'%'}.get(l5) or ('ths. persons' if l5.startswith('Population') else 'gr/day' if 'gr/day' in l5 else l5)
        if k=='Animal production': u={'Egg (mill. pieces)':'mill. pieces'}.get(l5,'mill. litres' if 'ilk' in l5 else 'ths. tons')
        if 'indices' in k: u='index, previous year = 100'
        if k.startswith('Rural population'): u='%' if grp.startswith('Share') else 'ths. persons'
        if 'Share of' in sec or (u=='' and 'Share' in k+grp): u='%'
        if k=='Number of livestock' and l5.startswith('Beehives'): u='ths. hives'
        if k in('Production of permanent crops','Production of fruit') and sec.startswith('Production'): u='ths. tons'
        if k.startswith('Sown and harvested'): u='ths. hectares'
        u=u.replace('as of end of year, ','').replace('current prices, ','')
        sid[key]=c.execute('INSERT INTO series(table_id,section,grp,parent,label,sex,unit,ord) VALUES(?,?,?,?,?,?,?,?)',key+(u,o['ord'])).lastrowid
    try: c.execute('INSERT INTO observations VALUES(?,?,?,?,?,?,?,?)',(sid[key],o['year'],o['edition'],o['value'],o['raw'],o['label'],o['prelim'],o['page']))
    except sqlite3.IntegrityError: dups.append((o['edition'],o['number'],key,o['year']))
c.executescript('''
CREATE VIEW latest AS SELECT s.id series_id,t.chapter,t.title,s.section,s.grp,s.parent,s.label,s.sex,s.unit,o.year,o.value,o.edition,o.preliminary
 FROM observations o JOIN series s ON s.id=o.series_id JOIN tables t ON t.id=s.table_id
 WHERE o.edition=(SELECT MAX(edition) FROM observations x WHERE x.series_id=o.series_id AND x.year=o.year AND x.value IS NOT NULL);
CREATE VIEW revisions AS SELECT a.series_id,a.year,a.edition ed_old,a.value v_old,b.edition ed_new,b.value v_new,b.value-a.value diff
 FROM observations a JOIN observations b ON a.series_id=b.series_id AND a.year=b.year AND b.edition=(SELECT MIN(edition) FROM observations x WHERE x.series_id=a.series_id AND x.year=a.year AND x.edition>a.edition)
 WHERE a.value<>b.value;
CREATE INDEX i1 ON observations(series_id,year);
''')
c.commit()
print('dups',len(dups),dups[:8])
q=lambda s,*a:c.execute(s,a).fetchall()
for t in('tables','series','observations','latest','revisions'): print(t,q(f'select count(*) from {t}'))
ne=dict(q('select table_id,count(distinct edition) from table_editions group by 1'))
bad=[r for r in q('select t.id,t.title,s.section,s.grp,s.parent,s.label,s.sex,group_concat(distinct o.edition),(select group_concat(distinct number) from table_editions where table_id=t.id) from series s join tables t on t.id=s.table_id join observations o on o.series_id=s.id group by s.id having count(distinct o.edition)<(select count(distinct edition) from table_editions where table_id=t.id)')]
print('unmatched series',len(bad)); [print(b[8],b[2:8]) for b in bad[:95]]
print('overlap pairs',q('select count(*) from observations a join observations b on a.series_id=b.series_id and a.year=b.year and b.edition=a.edition+1'))
