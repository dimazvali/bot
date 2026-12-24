from pathlib import Path
from collections import deque
import os,json,struct
os.chdir(Path(__file__).resolve().parents[1])
def data(s):return json.load(open(s+'.json'))
m=data('design/rustaveli');w=m['columns'];h=m['rows'];g=m['grid']
free={(x,z) for z,row in enumerate(g) for x,n in enumerate(row) if n==0}
occ={tuple(a['cell']) for a in m['actors']}
assert len(occ)==len(m['actors']) and occ<=free
for k,path in m['patrols'].items():
 assert next(a['cell'] for a in m['actors'] if a['id']==k)==path[0]
 for (x,z),(a,b) in zip(path,path[1:]+path[:1]):
  assert abs(x-a)+abs(z-b)==1 and (x,z) in free
portals={}
for link in m['links']:
 a,b=map(tuple,link['cells']);assert {a,b}<=free and not occ&{a,b};portals[a]=b;portals[b]=a
def dist(s,mode):
 d={s:0};q=deque([s])
 while q:
  u=q.popleft();x,z=u
  for v in [(x,z-1),(x+1,z),(x,z+1),(x-1,z)]+([portals[u]] if mode and u in portals else []):
   if v in free and v not in d and v not in occ:d[v]=d[u]+1;q.append(v)
 return d
for a in m['actors'][:3]:
 d=dist(tuple(a['cell']),True)
 print(a['id'],[min(d[tuple(p)] for p in e['cells']) for e in m['exits']])
 assert all(pt in d for pt in portals)
 x,z=m['actors'][-2]['cell'];assert any(v in d for v in [(x+1,z),(x-1,z),(x,z-1),(x,z+1)])
index=data('design/index');inst=[v for i in index['sectors'] for v in json.load(open(i['file']))]
assert sorted(inst,key=lambda i:int(i['id'][1:]))==m['instances']
models=data('models')
for a in m['instances']+m['actors']:assert Path(models[a['model']]['file']).exists()
for f in Path('models').rglob('*.glb'):
 b=f.read_bytes();magic,v,l,size,typ=struct.unpack_from('<4s4I',b);assert magic==b'glTF' and v==2 and l==len(b)
 doc=json.loads(b[20:20+size]);assert doc['buffers'][0]['byteLength']==len(b)-size-28
print(len(free),'free cells',len(inst),'objects',len(models),'assets',len(m['actors']),'actors')
