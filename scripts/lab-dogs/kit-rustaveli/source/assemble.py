"""Static GLB for inspection, generated from the exact level and the individual models."""
from pathlib import Path
import os,struct,json,copy,math
os.chdir(Path(__file__).resolve().parents[1])
scene=json.load(open('design/rustaveli.json'));models=json.load(open('models.json'))
binary=bytearray();templates={}
g=dict(asset=dict(version='2.0',generator='Rustaveli preview'),scene=0,scenes=[dict(nodes=[])],nodes=[],meshes=[],accessors=[],bufferViews=[])
for k,m in models.items():
 data=Path(m['file']).read_bytes()
 magic,version,total,size,typ=struct.unpack_from('<4s4I',data)
 assert magic==b'glTF' and total==len(data) and version==2
 src=json.loads(data[20:20+size]);bb=data[28+size:]
 assert len(bb)==src['buffers'][0]['byteLength']
 g['materials']=src['materials']
 for v in src['bufferViews']:
  assert v['byteOffset']+v['byteLength']<=len(bb)
  v['byteOffset']+=len(binary)
 binary.extend(bb)
 for a in src['accessors']:a['bufferView']+=len(g['bufferViews'])
 for mesh in src['meshes']:
  for p in mesh['primitives']:
   p['indices']+=len(g['accessors'])
   for attr in p['attributes']:p['attributes'][attr]+=len(g['accessors'])
 for n in src['nodes']:
  if 'mesh'in n:n['mesh']+=len(g['meshes'])
 for key in ('meshes','bufferViews','accessors'):g[key].extend(src[key])
 templates[k]=src['nodes']
for it in scene['instances']+scene['actors']:
 p=it.get('position')
 if not p:p=[it['cell'][0]+.5,0,it['cell'][1]+.5]
 a=math.radians(it['yawDeg'])*.5
 offset=len(g['nodes']);g['scenes'][0]['nodes'].append(offset)
 nodes=copy.deepcopy(templates[it['model']])
 for n in nodes:
  n['name']=it['id']+'__'+n['name']
  if 'children'in n:n['children']=[x+offset for x in n['children']]
 nodes[0].update(scale=[it.get('scale',1)]*3,name=it['id'],translation=p,rotation=[0,math.sin(a),0,math.cos(a)])
 g['nodes'].extend(nodes)
g['buffers']=[dict(byteLength=len(binary))]
raw=json.dumps(g,separators=(',',':'),allow_nan=False).encode();raw+=b' '*(-len(raw)%4)
Path('preview/rustaveli.glb').write_bytes(struct.pack('<4s4I',b'glTF',2,len(raw)+len(binary)+28,len(raw),0x4e4f534a)+raw+struct.pack('<I4s',len(binary),b'BIN\0')+binary)
print('scene triangles',sum(models[x['model']]['triangles'] for x in scene['instances']+scene['actors']))
