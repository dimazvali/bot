from scipy.ndimage import label
from collections import deque
def coords(x,z):return ((x+.5)*2.5-20,(z+.5)*2.5-10)
def routept(x,z):
 return cell(x,z)
labels,_=label(grid==0);big=1+np.argmax(np.bincount(labels.ravel())[1:])
ok=labels==big;used=set()
def free(x,z,record=False):
 i,j=cell(x,z)
 for r in range(35):
  cs=[(a,b) for a in range(i-r,i+r+1) for b in range(j-r,j+r+1) if 0<=a<W and 0<=b<H and ok[b,a] and (a,b) not in used]
  if cs:
   u,v=min(cs,key=lambda a:(a[0]-i)**2+(a[1]-j)**2)
   if record:used.add((u,v))
   return [u,v]
 raise Exception(x,z)
def actor(k,x,z,model=None,yaw=90):
 actors.append(dict(id=k,model=model or k,cell=free(x,z,True),yawDeg=yaw))
for j,k in enumerate(['bublik','nana','gela']):actor(k,114+j*3.64,321.4+j*1.94)
actor('niniko',1155,246);actor('cat',715,176)
def bfs(a,b):
 q=deque([a]);prev={a:None}
 while q:
  x,z=q.popleft()
  if (x,z)==b:break
  for v in [(x+1,z),(x,z+1),(x-1,z),(x,z-1)]:
   i,j=v
   if 0<=i<W and 0<=j<H and ok[j,i] and v not in prev and v not in used-{a}:
    q.append(v);prev[v]=(x,z)
 if b not in prev:return []
 result=[]
 while b!=None:result.append(list(b));b=prev[b]
 return result[::-1]
for i,(x,z,x1,z1) in enumerate([(154,314,222,321),(222,294,302,266),(321,287,359,259),(359,198,447,187),(434,223,534,217),(521,186,602,184),(577,213,647,211),(706,175,765,175),(812,204,757,209),(864,171,956,171),(932,200,1002,201),(1021,127,1075,99),(1101,182,1157,190),(1094,225,1157,240),(1131,89,1162,128),(1202,246,1252,265),(1241,220,1297,231),(1318,270,1398,300),(1436,272,1517,304),(1465,320,1548,342),(1586,278,1563,302),(1607,364,1651,390),(1688,315,1713,360)]):
 k='guard'+chr(65+i);actor(k,x,z,'officer')
 points=bfs(tuple(actors[-1]['cell']),tuple(free(x1,z1)))
 assert len(points)>1
 patrols[k]=points+points[-2:0:-1]
actors=actors[:3]+actors[5:]+actors[3:5]
links=[]
for title,a,b in [('Азарянц',(224,296),(226,320)),('Опера',(646,183),(645,206)),('Кашвети',(1161,196),(1154,241)),('Площадь Свободы',(1578,305),(1578,347))]:
 pair=[free(*pt,True) for pt in [a,b]]
 links.append(dict(label=title,cells=pair,cost=2))
 for j,pt in enumerate(pair):
  x,z=coords(*pt)
  m=Mesh();m.frame(x,z,0)
  m.box(0,0,.153,5,2.2,.292,'565653')
  for s in [-1,1]:m.box(0,s*1.19,.398,5.612,.177,.791,'786d62')
  for l in range(6):m.box(-2.147+l*.801,0,.335,.411,2,.055,'b2a084')
  m.export('stairs'+str(len(links))+str(j),x,z)
exits=[]
for k,x,z in [('square',1726,353),('park',1591,254),('lane',1621,395)]:
 exits.append(dict(id=k,cells=[free(x+2.52*j,z,True) for j in [-1,0,1]]))
land=[]
for key,title,x,z,span,az in [
 ('parliament','Парламент и Кашвети',1180,225,109,157),('station','Метро «Руставели»',156,319,83,155),('azaryants','Дом Азарянца',250,302,97,22),('republic','Площадь Первой Республики',372,184,144,18),('biltmore','Билтмор и ИМЭЛ',520,145,157,28),('opera','Опера',722,167,68,23),('theatre','Театр Руставели',913,164,72,-19),('gallery','Галерея и парк 9 Апреля',1086,140,108,19),('church','Кашвети',1153,171,51,15),('museum','Национальный музей',1347,243,111,17),('galleria','Галерея Тбилиси',1499,337,122,166),('liberty','Площадь Свободы',1657,349,108,26)]:
 land.append(dict(id=key,label=title,cell=cell(x,z),span=span,az=az))
data=dict(id='rustaveli-osm',columns=W,rows=H,cellMeters=2.5,worldUnitsPerCell=1,grid=grid.tolist(),actors=actors,patrols=patrols,exits=exits,links=links,landmarks=land,attribution='© OpenStreetMap contributors — https://www.openstreetmap.org/copyright',surface={'avenue':np.flatnonzero(rmap).tolist(),'street':np.flatnonzero(mask(road)).tolist(),'park':np.flatnonzero(mask(lawns)).tolist()})
save('design/rustaveli',dict(data,instances=instances));save('models',models)
sectors=[]
for z in range(0,H,32):
 for x in range(0,W,32):
  its=[it for it in instances if x<=it['position'][0]<x+32 and z<=it['position'][2]<z+32]
  key=f'design/sectors/{x//32}-{z//32}'
  save(key,its);sectors.append(dict(origin=[x,z],file=key+'.json',count=len(its)))
assert len(instances)==sum(v['count'] for v in sectors)
save('design/index',dict(data,sectorSize=32,sectors=sectors))
rules=json.load(open('design/rules-rustaveli.json'));rules.update(rounds=132,linkCost=2);rules['ui']['goal']='Проведи стаю через Руставели к площади Свободы за 132 хода.'
rules['ui']['locked']='Нинико у Парламента может открыть переулок возле площади Свободы.'
save('design/rules-rustaveli',rules)
