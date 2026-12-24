import os,json,struct,math,random
import numpy as np, shapely as S,mapbox_earcut as ear
from shapely.geometry import Polygon,LineString,Point,box as rect,shape
from pathlib import Path
from math import sin,cos,pi,sqrt,hypot
from functools import lru_cache
os.chdir(Path(__file__).resolve().parents[1])
def save(path,x):Path(path+'.json').write_text(json.dumps(x,ensure_ascii=False,separators=(',',':')))
D=json.load(open('source/geodata.json'))
models=json.load(open('source/shared.json'))
instances=[];buildings=[];actors=[];patrols={};count=0
W,H=736,224
bounds=rect(-20,-10,1820,550)
def cell(x,z):return [int((x+20)/2.5),int((z+10)/2.5)]
def place(k,x,z,yaw=0,scale=1,**kw):
 global count
 count+=1;instances.append(dict(id='u'+str(count),model=k,position=[round((x+20)/2.5,4),0,round((z+10)/2.5,4)],yawDeg=round(float(yaw),3),scale=scale,**kw))
def parts(p):
 if p.geom_type=='Polygon':
  if not p.is_empty and p.area>.02:yield p
 elif hasattr(p,'geoms'):
  for q in p.geoms:yield from parts(q)
@lru_cache(None)
def rgb(c):
 return [max(0,round((((int(c[j:j+2],16)/255)+.055)/1.055)**2.4*255)) for j in [0,2,4]]+[255]
class Mesh:
 def __init__(self):
  self.verts=[];self.indices=[];self.cols=[];self.sizes=[];self.frame()
 def frame(self,x=0,z=0,a=0):
  self.ox=x;self.oz=z;self.c=cos(a);self.s=sin(a)
 def face(self,points,c):
  n=len(self.verts)
  self.verts.extend([(self.ox+self.c*x-self.s*z,h,self.oz+self.s*x+self.c*z) for x,z,h in points])
  self.cols.extend([rgb(c)]*len(points));self.sizes.append(len(points))
  for i in range(1,len(points)-1):self.indices.extend([n,n+i,n+i+1])
 def box(self,x,z,h,w,d,t,c):
  a=x-w*.5;b=x+w*.5;e=z-d*.5;f=z+d*.5;l=h-t*.5;u=h+t*.5
  v=[(a,e,l),(b,e,l),(b,f,l),(a,f,l),(a,e,u),(b,e,u),(b,f,u),(a,f,u)]
  for row in [(4,7,6,5),(4,5,1,0),(5,6,2,1),(6,7,3,2),(7,4,0,3),(0,1,2,3)]:
   self.face([v[i] for i in row],c)
 def plane(self,x,z,h,w,t,c):
  self.face([(x-w/2,z,h-t/2),(x+w/2,z,h-t/2),(x+w/2,z,h+t/2),(x-w/2,z,h+t/2)],c)
 def col(self,x,z,y,r,h,c,n=10,r2=None):
  r2=r if r2 is None else r2
  a=[(x+r*cos(2*pi*i/n),z+r*sin(2*pi*i/n),y) for i in range(n)]
  b=[(x+r2*cos(2*pi*i/n),z+r2*sin(2*pi*i/n),y+h)for i in range(n)]
  for i in range(n):self.face([a[i],a[i-1],b[i-1],b[i]],c)
  self.face(b[::-1],c)
 def sheet(self,p,h,c):
  for poly in parts(p):
   rings=[np.asarray(ring.coords)[:-1,:2] for ring in [poly.exterior]+list(poly.interiors)]
   xy=np.vstack(rings)
   ix=ear.triangulate_float64(xy,np.cumsum([len(a)for a in rings],dtype=np.uint32))
   for a,b,d in ix.reshape(-1,3):
    self.face([(*xy[i],h) for i in [a,d,b]],c)
 def walls(self,p,h,c,y=0):
  for poly in parts(p):
   poly=S.orient_polygons(poly)
   for ring in [poly.exterior]+list(poly.interiors):
    pp=list(ring.coords)
    for (a,b),(x,z) in zip(pp,pp[1:]):
     self.face([(a,b,y),(a,b,h),(x,z,h),(x,z,y)],c)
 def export(self,k,x,z,**kw):
  if not self.verts:return
  v=((np.array(self.verts)-[x,0,z])/2.5).astype('<f4')
  ids=np.cumsum(self.sizes)-self.sizes
  no=np.cross(v[ids+1]-v[ids],v[ids+2]-v[ids]);l=np.linalg.norm(no,axis=1);no[l<1e-8]=(0,1,0);no/=np.linalg.norm(no,axis=1)[:,None]
  no=np.repeat(no,self.sizes,axis=0)
  col=np.array(self.cols,dtype='u1');ix=np.array(self.indices,dtype='<u4')
  buf=bytearray();views=[];acc=[]
  for arr,t,c in [(v,'VEC3',5126),(no,'VEC3',5126),(col,'VEC4',5121),(ix,'SCALAR',5125)]:
   views.append(dict(buffer=0,byteOffset=len(buf),byteLength=arr.nbytes));buf.extend(arr.tobytes())
   ac=dict(bufferView=len(acc),componentType=c,count=len(arr),type=t)
   if not acc:ac.update(min=v.min(0).tolist(),max=v.max(0).tolist())
   if c==5121:ac.update(normalized=True)
   acc.append(ac)
  g=dict(asset=dict(version='2.0',copyright='Map geometry © OpenStreetMap contributors, ODbL 1.0'),scene=0,scenes=[dict(nodes=[0])],nodes=[dict(name=k,mesh=0)],meshes=[dict(name=k,primitives=[dict(attributes=dict(POSITION=0,NORMAL=1,COLOR_0=2),indices=3,material=0)])],materials=[dict(name='Limewash',doubleSided=True,pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.94))],accessors=acc,bufferViews=views,buffers=[dict(byteLength=len(buf))])
  raw=json.dumps(g,separators=(',',':')).encode();raw+=b' '*(-len(raw)%4)
  file='models/city/'+k+'.glb'
  Path(file).write_bytes(struct.pack('<4s4I',b'glTF',2,len(raw)+len(buf)+28,len(raw),0x4e4f534a)+raw+struct.pack('<I4s',len(buf),b'BIN\0')+buf)
  models[k]=dict(file=file,triangles=len(ix)//3,clips={})
  place(k,x,z,**kw)
def boxat(m,pt,yaw,w,d,h,color):
 m.frame(*pt,yaw);m.box(0,0,h/2,w,d,h,color);m.frame()
