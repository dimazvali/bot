import sys,re,json
from geo import *
GEO=re.compile('[Ⴀ-ჿ]'); YEAR=re.compile(r'^20[12]\d\*?$')
CAP=re.compile(r'^[Tt]able$')
PURP=['Primarily for sale (90%+)','Mainly for sale (50-90%)','Mainly own consumption (10-50% sold)','Primarily own consumption (<=10% sold)','No production']
WH=['Could store','Could store partially','Could not store','Did not need to store']
TEXT={'1.1':['Rural population','Share of rural population in total, %'],'1.18':PURP,'1.19':PURP,
 **{f'1.{i}':WH for i in range(20,26)},'2.2.1':['Fruit (incl. grapes and citrus)','Tea leaf'],'2.2.2':['Fruit (excl. grapes and citrus)','Grapes','Citrus'],
 '1.46':['Small holdings','Medium and large holdings'],'1.47':['Small holdings','Medium and large holdings']}
LEFT={'1.28','1.30'}
cx=lambda w:(w[0]+w[2])/2
warn=[]
def num(t):
    t=t.replace('*','').replace(' ','').strip()
    if re.fullmatch(r'-?\d+(\.\d+)?',t): return float(t)
    return None
def isnum(t): return bool(NUM.match(t)) or bool(re.fullmatch(r'-?\d{1,3}( \d{3})+([.,]\d+)?\*?',t))
def O_last(obs,ed,no):
    # region label wrapped below its numbers: complete the previous row
    k=obs[-1]
    if k['edition']==ed and k['number']==no and k['label'].startswith('Racha'):
        for o in obs:
            if o['edition']==ed and o['number']==no and o['ord']==k['ord']: o['label']='Racha-Lechkhumi and Kvemo Svaneti'
        return True
    return False
def parse(ed,path):
    d=pymupdf.open(path); obs=[];tabs=[]
    for pn,pg in enumerate(d,1):
        L=[(c,merge(ws)) for c,ws in lines(words(pg))]
        caps=[i for i,(c,ws) in enumerate(L) if any(CAP.match(w[4]) and k+1<len(ws) and re.match(r'\d\.\d',ws[k+1][4]) for k,w in enumerate(ws))]
        if not caps or any('---' in w[4] for c,ws in L for w in ws): continue
        for q,i in enumerate(caps):
            end=len(L)
            if q+1<len(caps):
                end=caps[q+1]
                for j in range(caps[q+1]-1,i,-1):
                    if any(re.match(r'^\d\.\d+\.?(\d+\.?)?$',w[4]) and GEO.search(L[j][1][0][4]) for w in L[j][1]) and L[caps[q+1]][0]-L[j][0]<60: end=j;break
            seg=L[i:end]
            ws=seg[0][1]; k=[k for k,w in enumerate(ws) if CAP.match(w[4])][0]
            no=ws[k+1][4].rstrip('.'); title=' '.join(w[4] for w in ws[k+2:])
            j=1
            while j<len(seg) and seg[j][0]-seg[j-1][0]<14.5:
                t=' '.join(w[4] for w in seg[j][1] if not GEO.search(w[4]))
                if YEAR.match(t.split(' ')[0] if t else '') : break
                if title.count('(')==0 or title.count('(')>title.count(')') or no=='1.43':
                    if t.startswith('(') or t[:1].islower() : title+=' '+t; j+=1; continue
                break
            m=re.search(r'\(([^()]*)\)\s*$',title); unit=m[1] if m else ''
            name=re.sub(r'\s*\([^()]*\)\s*$','',title)
            name=re.sub(r'[*]','',name).strip()
            tabs.append(dict(edition=ed,number=no,title=name,unit=unit,page=pn))
            cols=None; head=[]; section='';secy=-99; rowyear=None; pend=[]; stack=[]; order=0; start=bool(TEXT.get(no)); lasty=None; pre={}
            for c,ws in seg[j:]:
                lat=[w for w in ws if not GEO.search(w[4])]
                if not lat: continue
                txt=' '.join(w[4] for w in lat)
                if lat[0][4].startswith('*') and not isnum(lat[0][4]): break
                if txt.startswith('"') or txt.startswith('The size of') or txt.startswith('Not including'): break
                ys=[w for w in lat if YEAR.match(w[4])]
                others=[w for w in lat if isnum(w[4]) and not YEAR.match(w[4])]
                T=TEXT.get(no)
                if not T and len(ys)>=2 and not others:
                    # header
                    first=cols is None
                    yy=[w[4] for w in ys]; n=len(set(yy)); ng=len(yy)//n
                    if ng>1 and yy[:n]!=yy[n:2*n] and len(set(yy[:n]))==n: warn.append((ed,no,pn,'header typo fixed',txt)); ys=[w[:4]+[yy[i%n]] for i,w in enumerate(ys)]
                    cols=[dict(x=cx(w),xr=w[2],year=int(w[4][:4]),pre='*' in w[4],grp='',sex='',g=gi//n) for gi,w in enumerate(ys)]
                    if ng>1:
                        g=[[] for _ in range(ng)]; cen=[sum(cols[a*n+b]['x'] for b in range(n))/n for a in range(ng)]
                        mids=[(cen[a]+cen[a+1])/2 for a in range(ng-1)]
                        for hc,hws in head:
                            for w in hws: g[sum(w[0]>m for m in mids)].append(w[4])
                        for co in cols: co['grp']=' '.join(g[co['g']])
                        section=''
                    elif pend:
                        section=' '.join(p[2] for p in pend)
                    elif head: section=' '.join(w[4] for h in head for w in h[1])
                    head=[];pend=[];stack=[];lasty=c; continue
                sx=[w for w in lat if w[4] in('Female','Male','Total')]
                if cols and len(sx)>=2 and not others and not ys:
                    yc=cols; cols=[]
                    for w in sx:
                        y=min(yc,key=lambda k:abs(k['x']-cx(w))); cols.append({**y,'x':cx(w),'xr':w[2],'sex':w[4]})
                    lasty=c; continue
                if T:
                    if len(ys)==1 and not others and len(lat)==1: rowyear=int(ys[0][4][:4]); section=section if no=='1.18' else ''; pend=[];started=True; continue
                    if others:
                        vals=[w for w in others]; yr=rowyear
                        if ys: yr=int(ys[0][4][:4]); lab=''; 
                        else:
                            lab=' '.join(w[4] for w in lat if w[0]>max(v[2] for v in others) )
                            if pend and (lab[:1].islower() or pend[-1][2].endswith(('-',' and')) or not lab): lab=' '.join(p[2] for p in pend)+' '+lab
                            pend2=pend
                        if ys and pend: section=' '.join(p[2] for p in pend)
                        pend=[]
                        if len(vals)!=len(T): 
                            if yr: warn.append((ed,no,pn,'ncols',txt)); 
                            continue
                        order+=1
                        for w,cn in zip(vals,T): obs.append(dict(edition=ed,number=no,title=name,page=pn,section=section,grp=cn,parent='',label=lab.strip(),sex='',year=yr,raw=w[4],value=num(w[4]),prelim=0,ord=order))
                        continue
                    if pend and c-pend[-1][0]>14.6: pend=[]
                    pend.append((c,0,txt)); continue
                if cols is None: head.append((c,lat)); continue
                # values
                vals={}
                for w in lat:
                    if not isnum(w[4]): continue
                    b=min(range(len(cols)),key=lambda k:min(abs(cols[k]['x']-cx(w)),abs(cols[k]['xr']-w[2])))
                    dist=min(abs(cols[b]['x']-cx(w)),abs(cols[b]['xr']-w[2]))
                    sp=min([cols[a+1]['x']-cols[a]['x'] for a in range(len(cols)-1)])
                    if dist<sp*0.45 and (b not in vals or dist<vals[b][0]): vals[b]=(dist,w)
                right=max(co['xr'] for co in cols)+2; left=min(co['x'] for co in cols)
                used={id(v[1]) for v in vals.values()}
                if no in LEFT: lw=[w for w in lat if w[2]<left and id(w) not in used]
                else: lw=[w for w in lat if w[0]>right-4 and id(w) not in used]
                lab=' '.join(w[4] for w in lw)
                if not vals:
                    if txt.startswith('Of which'): pend=[]; continue
                    if txt.startswith('Grain (wheat'): continue
                    if len(cols)<9 and not lab and len(txt)<3: continue
                    if pend and c-pend[-1][0]>20: pend=[]
                    if txt in('Kvemo Svaneti','and Kvemo Svaneti') and not pend and O_last(obs,ed,no): continue
                    pend.append((c,lat[0][0],txt)); continue
                if len(vals)!=len(cols): warn.append((ed,no,pn,'missing',txt))
                x0=lw[0][0] if lw else None
                if pend:
                    join = (not lab) or ((lab[0].islower() or lab[0]=='(' or pend[-1][2].endswith(('-',' and')) or lab=='Kvemo Svaneti') and c-pend[-1][0]<16.5)
                    if join and not (no in('1.29','1.31','1.34','1.37','1.6','1.7')):
                        # only trailing contiguous lines
                        lab=(' '.join(p[2] for p in pend)+' '+lab).strip(); x0=pend[0][1]
                    else: section=' '.join(p[2] for p in pend); stack=[]
                    pend=[]
                x0=x0 or 0
                while stack and stack[-1][0]>=x0-3: stack.pop()
                parent=stack[-1][1] if stack and no not in LEFT else ''
                stack.append((x0,lab)); order+=1
                for b,(dd,w) in vals.items():
                    co=cols[b]; obs.append(dict(edition=ed,number=no,title=name,page=pn,section=section,grp=co['grp'],parent=parent,label=lab,sex=co['sex'],year=co['year'],raw=w[4],value=num(w[4]),prelim=int(co['pre']),ord=order))
    return tabs,obs
if __name__=='__main__':
    T=[];O=[]
    for y in range(2021,2026):
        t,o=parse(y,f'{sys.argv[1]}/{y}.pdf'); T+=t;O+=o; print(y,len(t),'tables',len(o),'obs', len({x['number'] for x in t}-{x['number'] for x in o}),'empty',{x['number'] for x in t}-{x['number'] for x in o})
    json.dump([T,O],open('raw.json','w',encoding='utf8'),ensure_ascii=False)
    print(len(warn)); [print(w) for w in warn[:40]]
    import collections
    tt=collections.defaultdict(set)
    for t in T: tt[t['title'].lower()].add(t['edition'])
    print('titles',len(tt)); [print(sorted(v),k) for k,v in sorted(tt.items()) if len(v)<5 and not k.startswith('zz')]
