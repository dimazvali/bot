from pathlib import Path
from collections import deque
import os,json,struct,math,wave,xml.etree.ElementTree as ET
os.chdir(Path(__file__).resolve().parents[1])
def read(s):return json.load(open(s+'.json'))
m=read('design/sololaki');rules=read('design/rules');models=read('models');audio=read('audio')
assert len(m['grid'])==24 and all(len(r)==24 for r in m['grid'])
def free(x,z):return 0<=x<24 and 0<=z<24 and not m['grid'][z][x]
def bfs(start,occ):
 q=deque([start]);d={start:0}
 while q:
  a=q.popleft();x,z=a
  for b in ((x,z-1),(x+1,z),(x,z+1),(x-1,z)):
   if free(*b) and b not in occ and b not in d:d[b]=d[a]+1;q.append(b)
 return d
ids=set()
for item in m['actors']+m['instances']:
 assert item['model'] in models and item['id'] not in ids
 ids.add(item['id'])
occ={tuple(a['cell']) for a in m['actors']}
assert len(occ)==len(m['actors']) and all(free(*c) for c in occ)
for a in m['actors']:
 if a['id'] not in rules['dogs']:continue
 d=bfs(tuple(a['cell']),occ)
 for e in m['exits']:
  assert all(tuple(c) in d for c in e['cells'])
  print(a['id'],e['id'],min(d[tuple(c)] for c in e['cells']))
 assert any((2+dx,12+dz) in d for dx,dz in [(0,1),(0,-1),(1,0),(-1,0)])
for name,pts in m['patrols'].items():
 for (x,z),(u,v) in zip(pts,pts[1:]+pts[:1]):
  assert x==u or z==v
  for i in range(min(x,u),max(x,u)+1):
   for j in range(min(z,v),max(z,v)+1):assert free(i,j) and (i,j) not in occ-{tuple(pts[0])},(name,i,j)
for f in Path('.').rglob('*.glb'):
 b=f.read_bytes();magic,version,total,size,typ=struct.unpack_from('<4s4I',b)
 assert magic==b'glTF' and version==2 and total==len(b)
 g=json.loads(b[20:20+size]);buf=b[28+size:]
 assert len(buf)==g['buffers'][0]['byteLength']
 for v in g['bufferViews']:assert v['byteOffset']+v['byteLength']<=len(buf)
 for a in g['accessors']:
  v=g['bufferViews'][a['bufferView']]
  if a['componentType']==5126:assert all(math.isfinite(x) for x, in struct.iter_unpack('<f',buf[v['byteOffset']:v['byteOffset']+v['byteLength']]))
 if f.stem in models:assert {x['name'] for x in g.get('animations',[])}==set(models[f.stem]['clips'])
for k,v in rules['actions'].items():
 assert Path('ui/'+k+'.svg').exists() and v['audio'] in audio
 for dog in rules['dogs']:assert v['clip'] in models[dog]['clips']
for k,a in audio.items():
 assert Path(a['mp3']).stat().st_size>1000
 with wave.open(a['wav']) as w:assert abs(w.getnframes()/w.getframerate()-a['seconds'])<.001
for f in Path('.').rglob('*.svg'):ET.parse(str(f))
print('Verified',len(models),'models,',len(ids),'placements,',len(audio),'sounds')
