import sqlite3,sys,collections
c=sqlite3.connect(sys.argv[1])
g=collections.defaultdict(dict)
for t,sec,grp,par,l,y,v,ed in c.execute('''select t.title,section,grp,parent,label,year,value,edition from observations o join series s on s.id=o.series_id join tables t on t.id=s.table_id
 where t.title like '%by regions' and sex='' and value is not null and section not in ('') or (t.title like '%by regions' and sex='' and value is not null)'''):
    if 'yield' in (grp+t).lower().replace('production and average yield','') : continue
    g[(t,sec,grp,y,ed)][l]=v
ok=bad=0;B=[]
for k,r in g.items():
    if 'Georgia' not in r or len(r)<3 or 'Share' in k[0] or 'Average number' in k[0]: continue
    s=sum(v for l,v in r.items() if l!='Georgia'); tol=0.05*len(r)+0.06
    if r['Georgia']>2000: tol=len(r)
    if abs(s-r['Georgia'])<=tol: ok+=1
    else: bad+=1;B.append((k,round(s,2),r['Georgia']))
print('region sums ok',ok,'bad',bad); z=collections.defaultdict(list); [z[b[0][:3]].append((b[0][3:],b[1],b[2])) for b in B]; [print(k,len(v),v[0]) for k,v in z.items()]
print('labels', [r for r in c.execute("select distinct label from series where label='' or label glob '*[0-9]*'")][:60])
