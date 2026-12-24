"""Run with Python 3 + NumPy. Model space (east,south,height) in metres.
Writes uncompressed glTF 2.0 with flat normals and linear vertex colours."""
import json,struct,random,math,os
import numpy as np
from math import sin,cos,pi
from pathlib import Path
os.chdir(Path(__file__).resolve().parents[1])
rng=random.Random(42)
V=np.array
def xyz(p):return [float(p[0]),float(p[2]),float(p[1])]
def rot(a):return np.array([[cos(a),-sin(a),0],[sin(a),cos(a),0],[0,0,1]])
def color(c):
 return [(int(c[i:i+2],16)/255/12.92 if int(c[i:i+2],16)<11 else ((int(c[i:i+2],16)/255+.055)/1.055)**2.4) for i in [0,2,4]]
lib={}
def start(name,cat='props'):
 global obj
 obj=lib[name]=dict(id=name,folder=cat,nodes={},clips={})
 part(name)
def part(key,at=(0,0,0),parent=None):
 global curr
 curr=obj['nodes'][key]=dict(key=key,origin=V(at),parent=parent,faces=[])
def use(key):
 global curr
 curr=obj['nodes'][key]
def poly(points,faces,c,mat=None):
 p=V(points,dtype=float)
 if mat is not None:p=p@mat.T
 center=p.mean(0)
 for i,f in enumerate(faces):
  a=p[list(f)]
  if np.dot(np.cross(a[1]-a[0],a[2]-a[0]),a.mean(0)-center)<0:a=a[::-1]
  curr['faces'].append((a,c if isinstance(c,str) else c[i%len(c)]))
def rings(r,c):
 n=len(r[0]);k=len(r)
 fs=[list(range(n)),list(range(n*(k-1),n*k))]
 for j in range(k-1):
  for i in range(n):
   a=j*n+i;b=j*n+(i+1)%n
   fs.append([a,b,b+n,a+n])
 poly(np.vstack(r),fs,c)
def box(p,d,c,angle=0,be=0):
 x,y,h=np.array(d)*.5
 b=min(be,x*.94,y*.94,h*.94)
 def row(x,y,z,b):
  a=[(-x,-y),(x,-y),(x,y),(-x,y)] if not be else [(-x+b,-y),(x-b,-y),(x,-y+b),(x,y-b),(x-b,y),(-x+b,y),(-x,y-b),(-x,-y+b)]
  return [(u,v,z) for u,v in a]@rot(angle).T+p
 rings([row(x,y,-h,0),row(x,y,h,0)] if not be else [row(x-b*.75,y-b*.75,-h,b*.4),row(x,y,-h+b,b),row(x,y,h-b,b),row(x-b*.75,y-b*.75,h,b*.4)],c)
def rod(a,b,r,c,s=None,n=8):
 a=V(a);b=V(b);axis=b-a;axis=axis/np.linalg.norm(axis)
 u=np.cross(axis,(0,0,1) if abs(axis[2])<.9 else (1,0,0));u/=np.linalg.norm(u);v=np.cross(axis,u)
 circle=V([u*cos(2*pi*(j+.5)/n)+v*sin(2*pi*(j+.5)/n) for j in range(n)])
 rings([a+circle*r,b+circle*(s if s!=None else r)],c)
def egg(p,d,c,n=8,k=5,angle=0):
 rows=[]
 for j in range(k):
  a=pi*((j+.32)/(k-.36)-.5)
  rows.append([(cos(a)*cos((i+.5+.35*(j%2))*2*pi/n),cos(a)*sin((i+.5+.35*(j%2))*2*pi/n),sin(a)) for i in range(n)]*V(d)@rot(angle).T+p)
 rings(rows,c)
def clip(name,secs,channels,frames=12):
 obj['clips'][name]=(secs,channels,frames)
def output(name):
 o=lib[name];binary=bytearray();nodes=[];meshes=[];acc=[];views=[];animations=[]
 g=dict(asset=dict(version='2.0',generator='Sololaki miniature workshop'),scene=0,scenes=[dict(nodes=[0])],nodes=nodes,meshes=meshes,accessors=acc,bufferViews=views,materials=[dict(name='Paint',pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.89))])
 def push(arr,kind,comp=5126):
  a=np.array(arr,dtype={5126:'<f4',5121:'u1',5123:'<u2',5125:'<u4'}[comp])
  offset=len(binary);binary.extend(a.tobytes());views.append(dict(buffer=0,byteLength=len(binary)-offset,byteOffset=offset))
  while len(binary)%4:binary.append(0)
  info=dict(bufferView=len(views)-1,type=kind,count=len(a),componentType=comp)
  if comp==5121:info['normalized']=True
  if comp==5126:info.update(min=a.min(0).reshape(-1).tolist(),max=a.max(0).reshape(-1).tolist())
  acc.append(info);return len(acc)-1
 keys=list(o['nodes'])
 for key,el in o['nodes'].items():
  origin=el['origin'];parent=el['parent']
  nd=dict(name=key,translation=xyz(origin-(o['nodes'][parent]['origin'] if parent else np.zeros(3))))
  if parent:nodes[keys.index(parent)].setdefault('children',[]).append(len(nodes))
  nodes.append(nd)
  if not el['faces']:continue
  ps=[];ns=[];cs=[];ix=[]
  for pts,c in el['faces']:
   a=(pts-origin)[:,[0,2,1]][::-1]
   norm=np.cross(a[1]-a[0],a[2]-a[0]);norm/=np.linalg.norm(norm)
   count=len(ps)
   for j in range(1,len(a)-1):ix.extend([count,count+j,count+j+1])
   ps.extend(a);ns.extend([norm]*len(a));cs.extend([np.rint(np.array(color(c)+[1])*255)]*len(a))
  attrs=dict(POSITION=push(ps,'VEC3'),NORMAL=push(ns,'VEC3'),COLOR_0=push(cs,'VEC4',5121))
  nd['mesh']=len(meshes);meshes.append(dict(name=key,primitives=[dict(attributes=attrs,indices=push(ix,'SCALAR',5123 if len(ps)<65535 else 5125),material=0)]))
 for label,(duration,channels,frames) in o['clips'].items():
  sam=[];ch=[];animations.append(dict(name=label,samplers=sam,channels=ch));t=push(np.linspace(0,duration,frames+1),'SCALAR')
  for key,axis,fn in channels:
   values=[];path='rotation' if axis<3 else 'translation'
   for phase in np.linspace(0,2*pi,frames+1):
    angle=fn(phase)
    if axis<3:
     q=[0.,0.,0.,float(cos(angle/2))];q[axis]=sin(angle/2)
    else:q=(np.array(nodes[keys.index(key)]['translation'])+np.eye(3)[axis-3]*angle).tolist()
    values.append(q)
   ch.append(dict(sampler=len(sam),target=dict(node=keys.index(key),path=path)))
   sam.append(dict(input=t,output=push(values,'VEC4' if axis<3 else 'VEC3'),interpolation='LINEAR'))
 if animations:g['animations']=animations
 g['buffers']=[dict(byteLength=len(binary))]
 raw=json.dumps(g,separators=(',',':'),allow_nan=False).encode();raw+=b' '*(-len(raw)%4)
 path=Path('models')/o['folder']/(name+'.glb');path.parent.mkdir(exist_ok=True,parents=True)
 path.write_bytes(struct.pack('<4s4I',b'glTF',2,len(raw)+len(binary)+28,len(raw),0x4e4f534a)+raw+struct.pack('<I4s',len(binary),b'BIN\0')+binary)
 return dict(file=str(path),triangles=sum(acc[p['indices']]['count']//3 for m in meshes for p in m['primitives']),clips={k:v[0] for k,v in o['clips'].items()})
ink='222433';cream='fff0cf';char='363343';gold='f6bf39';pink='e67268';dark='503836'
def animal(i):
 cat=i==3
 name=['bublik','nana','gela','cat'][i]
 start(name,'actors')
 fur,patch,bib,scarf=[('cc6225','f89932','fff2d7','276cd9'),('f3d8af','694031','fff5de','e33c39'),('292936','151927','c67b36','ffbf19'),('777880','545765','fff3da','b95d39')][i]
 h=[.42,.58,.52,.29][i];w=[.155,.19,.251,.102][i];l=[.346,.41,.435,.25][i]
 part('Body',(0,0,h),name)
 egg((0,-.018,h),(w,l*1.23,w*1.22),fur,10,6)
 egg((0,l*.59,h+.013),(w*1.04,l*.62,w*1.26),bib if i!=2 else fur)
 if i==1:
  egg((-.047,-.12,h+.126),(.142,.198,.121),patch,8,4)
  egg((.15,-.12,h+.04),(.053,.135,.112),patch)
 if i==2:egg((0,l*.96,h-.08),(.158,.115,.14),bib)
 u=[.178,.217,.239,.126][i];front=l*.96;top=h+u*1.44
 rod((0,l*.57,h),(0,front,top),w*.94,fur,u*.78)
 if not cat:
  rod((0,front-.06,top-u*1.04),(0,front-.028,top-u*.73),u*1.06,scarf,u*.99,10)
  poly([(-u*.72,front+u*.38,top-u*.87),(u*.72,front+u*.38,top-u*.87),(0,front+u*.75,top-1.87*u),(0,front+u*.88,top-u*1.08)],[[0,1,2],[0,1,3],[1,2,3],[2,0,3]],scarf)
 part('Head',(0,front-.05,top-u*.8),'Body')
 def P(x,y,z):return V((0,front,top))+u*V((x,y,z))
 def E(p,d,c,n=8,k=5):egg(P(*p),V(d)*u,c,n,k)
 E((0,0,0),(1.04,1,.99),patch if i==1 else fur,10,6)
 if i==1:E((0,.6,.25),(.265,.43,.68),bib)
 if i==0:E((0,.74,.05),(.165,.275,.59),bib)
 length=[1.48,1.52,1.38,1.06][i]
 E((0,length-.57,-.292),(.58 if i!=2 else .72,.665,.412),bib,9)
 E((0,length-.39,-.5),(.462,.409,.181),ink,12,6)
 E((0,length-.47,-.617),(.48,.455,.205),bib,12,6)
 if i in (0,1):E((.125,length+.019,-.64),(.173,.101,.208),pink,8,5)
 E((0,length+.01,-.095),(.287,.198,.20),ink if not cat else pink)
 for s in (-1,1):
  E((s*.527,.81,.107),(.128,.108,.16),'181427',8,4)
  E((s*.507,.894,.17),(.045,.039,.056),'ffffff',6,3)
  if i!=1:E((s*.557,.72,.37),(.175,.112,.079),bib if i==2 else patch)
  if i in [0,3]:
   pts=[P(s*x,y,z) for x,y,z in [(.27,.38,.59),(.99,.28,.21),(.92,-.43,.31),(.88,-.12,1.56),(.4,-.43,.56)]]
   poly(pts,[[0,1,3],[1,2,3],[2,4,3],[4,0,3],[0,1,2,4]],fur)
   poly([P(s*x,y,z) for x,y,z in [(.48,.373,.635),(.89,.311,.47),(.83,.026,1.267),(.75,.16,.55)]],[[0,1,2],[1,2,3],[0,1,3],[0,2,3]],'9c4943')
  else:
   rod(P(.67*s,-.06,.59),P(1.05*s,.18,-.58 if i==1 else .029),u*.454,patch,u*(.31 if i==1 else .23),7)
   E((1.03*s,.18,-.55 if i==1 else .02),(.29,.34,.29),patch,7,4)
  if s==1 and not cat:rod(P(.852 if i==0 else 1.015,.207 if i==0 else .35,.57 if i==0 else .06),P(.852 if i==0 else 1.03,.43 if i==0 else .609,.57 if i==0 else .06),u*.12,'8ed7ac',n=8)
 part('Tail',(0,-l*.88,h+.041),'Body')
 tip=[.32,.16,.185,.46][i]
 a=(0,-l*.87,h+.03);b=(.02,-l*1.51,h+tip*.52);d=(.04,-l*(1.37 if i==0 else 1.83),h+tip)
 rod(a,b,w*.45,fur,w*.55 if i==0 else w*.32);rod(b,d,w*.56 if i==0 else w*.316,bib if i in [0,1] else fur,.024)
 legs=[]
 for s in (-1,1):
  for j in (-1,1):
   x=s*w*.59;y=j*l*.704;k=('F' if j==1 else 'B')+('L' if s==1 else 'R');legs.append((k,s*j))
   part(k,(x,y,h),name)
   r=w*.33;ankle=(x,y+.003,r*.9);knee=(x,y+.034*j,h*.54)
   egg((x,y,h*.838),(r*1.44,r*(1.52 if j==1 else 1.84),h*.318),fur)
   rod((x,y,h*.84),knee,r*1.37,fur,r*.88)
   rod(knee,ankle,r*.91,bib if i==2 else fur,r*.72)
   egg((x,y+.034,r*.71),(r*1.04,r*1.43,r*.794),bib,8,4)
 idle=[('Head',1,lambda t:.22*sin(t)),('Body',4,lambda t:.009*sin(t*2)),('Tail',1,lambda t:.31*sin(3*t))]
 clip('Idle',2.4,idle,24)
 for move,period,swing in [('Walk',.68,.49),('Run',.43,.81)]:
  clip(move,period,[(k,0,lambda t,s=s:s*swing*sin(t)) for k,s in legs]+[(k,4,lambda t,s=s:.03*(1-cos(t)**2)*max(0,s*cos(t))-.36*h*(swing*sin(t))**2) for k,s in legs]+[('Body',4,lambda t:.016*sin(2*t)),('Tail',1,lambda t:.22*sin(2*t)),('Head',0,lambda t:.07*sin(t*2))])
 if not cat:
  clip('Bark',.7,[('Head',0,lambda t:-.49*sin(t/2)**4),('Body',4,lambda t:.038*sin(t/2)**4),('Tail',1,lambda t:.38*sin(t*2))])
  clip('Sniff',1.45,[('Head',0,lambda t:1.31*sin(t/2)**2),('Body',0,lambda t:.415*sin(t/2)**2),('Tail',1,lambda t:.18*sin(t*4))],24)
for i in range(4):animal(i)
def human(granny=False):
 name='niniko' if granny else 'officer';start(name,'actors')
 skin='d39368';navy='27354a';vest='f57729' if not granny else '457575'
 part('Body',(0,0,.97),name)
 box((0,0,1.16),(.531,.322,.622),vest,be=.089)
 rod((0,0,1.42),(0,0,1.566),.106,skin)
 if not granny:
  for z in (1.067,1.184):box((0,0,z),(.542,.338,.049),'fdeab6',be=.019)
  box((0,.173,1.183),(.026,.019,.48),navy)
  box((0,0,.906),(.528,.356,.091),ink,be=.025)
  box((.153,.18,1.323),(.105,.035,.15),navy)
  rod((.16,.173,1.39),(.16,.173,1.517),.012,navy)
 else:
  rod((0,0,.222),(0,0,.976),.382,'583e56',.266,10)
  rod((0,0,1.41),(0,.04,1.51),.266,'edbf76',.193,9)
 part('Head',(0,0,1.44),'Body')
 egg((0,0,1.637),(.213,.203,.248),skin,9,6)
 egg((0,-.052,1.704),(.231,.206,.233),'d7d0c6' if granny else ink)
 for s in (-1,1):
  egg((s*.086,.183,1.65),(.019,.019,.027),ink,6,3)
  egg((s*.2,0,1.602),(.03,.04,.054),skin,6,3)
 egg((0,.194,1.608),(.048,.053,.041),skin)
 if not granny:
  rod((0,0,1.753),(0,0,1.908),.249,navy,.205,10)
  box((0,.198,1.763),(.371,.276,.041),navy,be=.018)
  egg((0,.146,1.513),(.169,.061,.093),'503730')
 else:egg((0,-.207,1.878),(.133,.121,.136),'f3e2ce')
 moves=[]
 for s in (-1,1):
  a='Arm'+('L' if s==1 else 'R');b='Leg'+a[-1]
  part(a,(s*.262,0,1.36),'Body')
  rod((s*.265,0,1.36),(s*.36,.025,1.104),.113,navy if not granny else vest,.085)
  rod((s*.36,.025,1.121),(s*.328,.143,.925),.082,skin,.064)
  egg((s*.328,.143,.917),(.075,.085,.102),skin)
  if s==1 and not granny:
   box((.323,.193,.929),(.135,.159,.041),ink)
   box((.323,.193,.952),(.107,.132,.015),'9dc9d2')
  part(b,(s*.134,0,.88),name)
  rod((s*.132,0,.889),(s*.14,-.018,.145),.134,navy,.09)
  box((s*.142,.05,.102),(.207,.365,.198),ink,be=.053)
  moves.extend([(a,0,lambda t,s=s:s*.38*sin(t)),(b,0,lambda t,s=s:-s*.461*sin(t))])
 clip('Idle',3,[('Head',1,lambda t:.57*sin(t)),('Body',4,lambda t:.011*sin(2*t))],18)
 clip('Walk',.91,moves+[('Body',4,lambda t:.024*sin(2*t))],16)
human();human(True)
def car(van):
 start('van' if van else 'sedan')
 paint='f6e9d3' if van else '83b4a1';steel='b3b3a3';glass='394f60';trim='226767'
 L=2.385 if van else 2.115;w=.927 if van else .866
 box((0,0,.428),(w*1.98,L*1.91,.25),ink,be=.088)
 box((0,0,.752),(w*2,L*2,.754),paint,be=.114)
 if van:
  box((0,-.676,1.43),(w*1.986,3.37,1.42),paint,be=.094)
  box((0,1.393,1.486),(1.816,1.523,1.12),glass,be=.135)
  box((0,-.106,2.091),(1.861,4.53,.169),paint,be=.074)
  box((0,1.302,2.22),(.77,.211,.115),ink)
  for s in [-1,1]:
   box((s*.211,1.302,2.328),(.294,.2,.132),'f69a21',be=.035)
   box((s*.917,0,.995),(.04,4.59,.206),trim)
   for y in (.985,2.016):box((s*.9,y,1.575),(.053,.071,.964),paint)
   box((s*.436,-2.372,1.601),(.761,.05,.656),glass,be=.02)
   box((s*.908,-.621,1.496),(.065,2.372,.444),trim)
   for j in range(7):box((s*.95,-1.36+.116*j,1.49),(.024,.053,.322),ink)
 else:
  rings([[(-x,-b,z),(x,-b,z),(x,f,z),(-x,f,z)] for z,x,b,f in [(1.036,.84,1.427,1.117),(1.635,.711,1.075,.619)]],glass)
  box((0,-.224,1.63),(1.513,1.819,.115),paint,be=.041)
  for s in (-1,1):
   for a,b in [(1.115,.616),(-.265,-.265),(-1.426,-1.077)]:rod((s*.823,a,1.025),(s*.723,b,1.637),.057,paint)
   box((s*w,0,.752),(.027,3.971,.042),steel)
 for s in (-1,1):
  box((s*.604,L,.835),(.337,.081,.213),cream,be=.032)
  box((s*.636,-L,.791),(.294,.068,.242),'b53223',be=.029)
  box((0,L*s,.479),(w*2.065,.147,.171),steel if not van else ink,be=.039)
  box((0,(L+.041)*s,.638),(.484,.036,.123),cream)
  box((s*(w+.054),1.852 if van else .851,1.212),(.167,.132,.134),paint,be=.038)
  for y in [-L*.658,L*.658]:
   for a,b,r,c in [(.66,w+.085,.358,'212334'),(w+.087,w+.108,.213,steel),(w+.109,w+.127,.112,'747885')]:
    rod((a*s,y,.359),(b*s,y,.359),r,c,n=12)
  for y in ([1.2,.373] if van else [.043,-1.112]):box((s*w,y,.948),(.064,.18,.045),ink)
 box((0,L,.864),(.808,.084,.244),ink)
 for h in [.794,.862,.93]:box((0,L+.05,h),(.744,.021,.022),steel)
car(False);car(True)
wood='a75534';wood2='cf8350';stone='93817b';metal='394748';teal='397f7d';light='84b6a0';tile='b94e32'
start('bin')
for s in (-1,1):
 for j in (-1,1):rod((s*.316,j*.294,.097),(s*.39,j*.294,.097),.094,ink)
box((0,0,.577),(.845,.78,.933),'435a4c',be=.063)
box((0,0,1.054),(.963,.925,.142),'2c4640',be=.05)
for s in (-1,1):
 box((s*.314,.399,.732),(.107,.019,.365),cream)
 for h in (.61,.74,.87):box((s*.314,.411,h),(.093,.015,.062),'cf4836')
box((0,.431,1.089),(.327,.111,.072),metal)
start('bench')
for x in (-.704,.704):
 for y in (-.195,.195):rod((x,y,0),(x,y,.461),.047,metal)
 rod((x,-.175,.37),(x,-.29,1.023),.043,metal)
 box((x,0,.401),(.078,.576,.064),metal)
for j in range(3):
 box((0,-.18+j*.18,.465),(1.91,.163,.073),wood2,be=.014)
 box((0,-.169-j*.033,.624+j*.163),(1.91,.065,.143),wood2,be=.013)
start('bowl')
rod((0,0,0),(0,0,.151),.259,'d54c37',.197,10)
rod((0,0,.15),(0,0,.16),.174,'8bccde',n=10)
def plant(x,y,z,scale=1):
 def p(a,b,h):return (x+a*scale,y+b*scale,z+h*scale)
 rod(p(0,0,0),p(0,0,.338),.18*scale,tile,.246*scale)
 rod(p(0,0,.309),p(0,0,.38),.255*scale,wood2)
 for j in range(7):
  a=j*2.4
  egg(p(cos(a)*.129,sin(a)*.129,.5+rng.uniform(-.02,.12)),V([.191,.151,.115])*scale,rng.choice(['57703c','74843e','8ba551']),6,3)
  if j%2:egg(p(cos(a)*.152,sin(a)*.152,.676),V([.086,.079,.083])*scale,rng.choice(['f1544e','ff9168','fc6989']),6,3)
start('planter');plant(0,0,0)
start('tree')
box((0,0,.104),(1.86,1.86,.211),stone,be=.072)
box((0,0,.213),(1.623,1.623,.04),dark)
for j in range(4):
 for s in (-1,1):
  box((s*.867,-.66+j*.44,.281),(.166,.411,.193),'bc9f84',be=.025)
  box((-.587+j*.39,s*.867,.281),(.364,.166,.193),'bc9f84',be=.025)
rod((0,0,.205),(-.305,.023,1.532),.443,'755141',.277)
rod((-.305,.023,1.523),(.036,.216,3.163),.304,'84604b',.184)
for j in range(7):
 a=j*2.4;v=V([cos(a)*1.344,sin(a)*1.344,3.656+rng.uniform(-.5,.73)])
 rod((-.157,.143,2.204),v,.169,'755141',.072)
part('Crown',(0,0,3),'tree')
for j in range(15):
 a=j*2.4;r=1.43 if j<10 else .65
 egg((r*cos(a),r*sin(a),rng.uniform(3.74,4.584)+(j>=10)*1.21),(rng.uniform(1.12,1.58),1.23,1.176),rng.choice(['a5a52f','7f923f','d8b436','aeb33c','8c9631','e2ae40']),7,4,a)
start('laundry')
for s in (-1,1):rod((s*3,0,0),(s*3,0,3.035),.044,metal)
for j in range(6):
 x=j-2.5;h=2.651+.036*x*x
 rod((x-.5,0,2.65+.036*(x-.5)**2),(x+.5,0,2.65+.036*(x+.5)**2),.016,dark)
 c=[cream,'548998','f6b265','edebe3','e88867',cream][j]
 if j%2:
  box((x,0,h-.36),(.528,.058,.72),c)
  box((x,0,h-.122),(.834,.055,.221),c)
 else:
  box((x,0,h-.524),(.793,.041,1.047),c)
  for z in [.945,.987]:box((x,0,h-z),(.792,.053,.028),teal)
 for s in (-1,1):box((x+s*.211,0,h),(.046,.082,.155),wood2)
def house(idx):
 start(['house_mint','house_walnut','house_blue'][idx],'architecture')
 wall=['df9a72','eab77e','d78160'][idx];rail=[teal,'884335','446985'][idx];trim=[light,'cf8052','8cb2bf'][idx]
 box((0,-1.53,3.18),(5.99,3.06,6.36),wall)
 box((0,-1.49,.414),(6,3.088,.828),stone)
 for j in range(8):
  box((-2.625+j*.75,.066,.424),(.731,.093,.711),rng.choice(['a78672','98796b','ac8977']),be=.022)
 for i in range(24):
  box((rng.uniform(-2.849,2.849),.009,rng.uniform(.89,6.17)),(.229,.033,.085),rng.choice([wall,'b76a4f','db9b6c']))
 for z in [3.02,6.303]:box((0,0,z),(6,.282,.172),cream)
 for y,h in [(-2.28,6.58),(-.593,6.58)]:
  for i in range(24):
   a=(i-11.5)*.25;z1,z2=((6.31,7.182) if y<-1 else (7.182,6.31))
   rod((a,y-.88,z1),(a,y+.88,z2),.18,rng.choice([tile,'bd5436','d66944','ad4432']),n=6)
 box((0,-1.433,6.39),(6,3.409,.192),wood)
 rod((-3,-1.434,7.203),(3,-1.434,7.203),.202,'da7349')
 box((1.859,-1.87,7.162),(.624,.698,1.735),wood)
 box((1.859,-1.87,8.018),(.775,.797,.165),tile)
 for f in range(2):
  for j in range(3):
   door=j==1;z=.122+3.039*f if door else .979+3.039*f;h=2.461 if door else 1.658;x=(j-1)*1.84
   box((x,.062,z+h/2),(1.226,.114,h+.2),rail)
   box((x,.132,z+h/2),(1.031,.055,h),wood if door else '384c54')
   if door:
    for s in [-1,1]:
     box((x+.238*s,.17,z+h*.688),(.403,.059,.973),'415058')
     box((x+.238*s,.17,z+h*.221),(.387,.059,.718),wood2)
    egg((x+.112,.25,z+1.129),(.054,.056,.052),gold)
   else:
    box((x,.171,z+h*.68),(1.078,.056,.064),cream)
    box((x,.171,z+h*.503),(.065,.056,1.612),cream)
    box((x,.183,z),(1.409,.317,.116),cream)
    if idx==1 and f==0:
     for k in range(5):box((x-.407+.204*k,.221,z+h/2),(.026,.035,h),ink)
 if idx!=1:
  box((0,.673,3.085),(5.92,1.563,.203),rail)
  for j in range(5):
   x=(j-2)*1.419
   box((x,1.35,4.619),(.121,.117,2.929),rail)
   rod((x,.023,2.307),(x,1.217,3.02),.088,rail,n=4)
   for z in (3.985,5.693):box((x,1.345,z),(.177,.177,.172),trim)
   for s in (-1,1):
    if abs(x+s*.664)<2.984:rod((x,1.35,5.449),(x+s*.71,1.35,6.071),.066,trim,n=4)
  for z in (3.321,4.051,6.032):box((0,1.345,z),(5.795,.133,.105),trim)
  for j in range(16):
   x=-2.66+j*.355
   for s in (-1,1):
    rod((x-.178*s,1.352,3.322),(x+.178*s,1.352,4.042),.037,rail,n=4)
  for s in (-1,1):
   box((s*2.83,.725,4.045),(.133,1.339,.114),rail)
   for j in range(6):box((s*2.83,.115+j*.194,3.655),(.06,.056,.752),trim)
  box((0,.725,6.153),(5.972,1.701,.193),rail)
  plant(-1.88,1.119,3.187,1.65);plant(1.55,1.088,3.187,1.68)
 else:
  box((1.86,.201,3.371),(1.056,.462,.656),'f0dcba',be=.047)
  rod((1.66,.437,3.37),(1.66,.451,3.37),.271,'666361',n=10)
  for j in range(7):box((1.66,.476,3.146+j*.076),(.478,.023,.021),cream)
 for a,b in [((-3,.295,2.821),(3,.295,2.821)),((-2.644,.295,.206),(-2.644,.295,2.821))]:rod(a,b,.055,'f8af24')
 rod((2.773,.144,0),(2.773,.144,6.516),.094,'6f6962')
for i in range(3):house(i)
start('arch','architecture')
for s in (-1,1):
 box((s*2,-1.5,2.89),(1.989,3,5.78),'dda078')
 for j in range(5):box((s*1.201,.007,.235+j*.471),(.496,.243,.459),'b58f75',be=.022)
box((0,-1.5,4.512),(2.292,3,2.543),'dda078')
for j in range(13):
 a=pi*(j+.5)/13
 x=cos(a);z=sin(a)
 rod((x*1.206,.037,2.25+z*1.206),(x*1.206-sin(a)*.14,.037,2.25+z*1.206+cos(a)*.14),.241,wood2,n=6)
 if abs(x)>.22:box((x*.949,-1.5,(2.221+z+3.394)*.5),(.207,3,3.394-2.221-z),'dda078')
box((0,-1.495,-.096),(2.41,3.022,.191),stone)
box((0,-1.45,5.806),(6,3.487,.237),tile)
for x in (-1.92,0,1.92):
 box((x,.023,4.581),(1.18,.207,1.453),teal)
 box((x,.143,4.581),(.936,.076,1.222),'334853')
 box((x,.212,4.581),(.059,.091,1.222),cream)
 box((x,.212,4.709),(.99,.091,.055),cream)
rod((-3,.213,3.624),(3,.213,3.624),.068,gold)
start('wall','architecture')
box((0,0,.547),(1,.307,1.094),'be8467')
box((0,0,1.097),(.991,.438,.161),tile,be=.038)
for j in range(2):box((-.251+j*.502,0,.18),(.491,.342,.36),stone,be=.019)
start('vine','props')
box((0,0,.314),(2.862,.76,.628),wood,be=.06)
for z in (.109,.535):box((0,0,z),(2.894,.791,.051),wood2)
for x in (-1.351,1.351):box((x,0,.717),(.111,.103,1.403),metal)
for z in (.791,1.139,1.398):box((0,0,z),(2.761,.07,.06),wood2)
for j in range(30):
 x=rng.uniform(-1.323,1.323);z=rng.uniform(.847,1.429)
 egg((x,rng.uniform(-.217,.217),z),(.301,.218,.29),rng.choice(['789346','8f9732','718838','b1b340']),6,4)
 if j%5==0:rod((x,.316,z-.244),(x,.316,z+.035),.042,'603953',.122)
start('paving','architecture')
box((0,0,-.373),(24,24,.684),'8a7068',be=.12)
for z in range(48):
 for x in range(24):
  p=(x-11.5,z*.5-11.75,-.067)
  box(p,(.988,.489,.134),rng.choice(['cfa988','d5b392','ccaa8e','c7a286','cead91','d0ad8a','ceab90']))
for i in range(338):
 x=rng.uniform(-11.8,11.8);z=rng.uniform(-11.8,11.8)
 if (x+6)**2+(z+1)**2<14 or abs(x)>9.5 or abs(z)>9.5 or i%8==0:
  box((x,z,.006),(.132,.068,.01),rng.choice(['ca7228','b16333','ac8046','d59639','b0995e']),rng.uniform(0,pi))
models={name:output(name) for name in lib}
def dump(name,obj):Path(name+'.json').write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n')
dump('models',models)
items=[];blocked=set();opaque=set()
def place(asset,x,z,yaw=0,foot=None,sight=True,uid=None):
 rec=dict(id=uid or asset+'_'+str(len(items)),model=asset,position=[x,0,z],yawDeg=yaw)
 if foot:
  a,b,w,d=foot;rec['rect']=list(foot);rec['blocksSight']=sight
  for i in range(a,a+w):
   for j in range(b,b+d):
    assert (i,j) not in blocked,(i,j,asset)
    blocked.add((i,j))
    if sight:opaque.add((i,j))
 items.append(rec)
place('paving',12,12)
for i,k in enumerate(['house_mint','arch','house_blue','house_walnut']):place(k,i*6+3,0)
for i,k in enumerate(['house_walnut','house_mint','house_blue','house_walnut']):place(k,0,i*6+3,90)
for i in range(24):
 place('wall',.5+i,23.86)
 if i not in (7,8):place('wall',23.86,.5+i,90)
place('van',17,4.5,0,(16,2,2,5))
place('sedan',5,7,90,(3,6,4,2))
place('sedan',16,14,90,(14,13,4,2))
place('tree',4,11,0,(3,10,2,2))
place('tree',22,17,0,(21,16,2,2))
place('bench',3.5,14,90,(3,13,1,2),False)
place('bench',12,9.5,0,(11,9,2,1),False)
place('vine',12.5,17.5,0,(11,17,3,1))
place('vine',6.5,4.5,0,(5,4,3,1))
place('vine',20.5,4.5,0,(19,4,3,1))
place('bin',9.5,14.5,0,(9,14,1,1))
place('bin',10.5,14.5,0,(10,14,1,1))
place('laundry',3.5,19.5,90)
for x,z in [(1,2),(2,2),(1,9),(1,17),(4,22),(21,1),(19,1),(22,19),(14,5),(15,5),(9,6),(8,6),(5,16),(6,16),(4,18)]:
 place('planter',x+.5,z+.5,0,(x,z,1,1),False)
place('bowl',2.5,13.5)
for x,z in [(3,16),(3,22)]:blocked.add((x,z))
exits=[dict(id='arch',cells=[[8,0],[9,0]]),dict(id='alley',cells=[[23,7],[23,8]]),dict(id='door',cells=[[0,2],[0,3]])]
actors=[dict(id=k,model=k if not k.startswith('guard') else 'officer',cell=[x,z],yawDeg=y) for k,x,z,y in [('bublik',10,20,180),('nana',12,20,-135),('gela',14,20,180),('guardA',8,9,0),('guardB',19,8,-90),('niniko',2,12,90),('cat',15,16,-60)]]
for a in actors:assert tuple(a['cell']) not in blocked
grid=[[2 if (x,z) in opaque else int((x,z) in blocked) for x in range(24)] for z in range(24)]
dump('design/sololaki',dict(columns=24,rows=24,cellMeters=1,grid=grid,instances=items,actors=actors,exits=exits,patrols={'guardA':[[8,9],[8,13],[13,13],[13,8],[8,8]],'guardB':[[19,8],[15,8],[15,11],[21,11],[21,8]]}))
print(len(models),'models',len(items),'items')
