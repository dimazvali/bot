import sys,numpy as np,cv2
S,OUT=sys.argv[1],sys.argv[2]
im=cv2.imread(S+'/dl_map/tbilisi1913.jpg')[:,:,::-1].astype(np.int16)
r,g,b=im[...,0],im[...,1],im[...,2]
built=((r>175)&(r-g>40)&(g-b<48)&(g>95)&(g<200)&(b>70))|((r<95)&(g<95)&(b<100))
N=2048
m=cv2.resize(built.astype(np.float32),(N,N),interpolation=cv2.INTER_AREA)
m=cv2.morphologyEx((m>0.4).astype(np.uint8),cv2.MORPH_OPEN,np.ones((3,3),np.uint8)).astype(np.float32)
sx,sy=N/5907,N/5935
for x0,y0,x1,y1 in [(3360,0,4490,965),(3360,965,4490,2820),(4490,0,5907,2860),(4085,2860,5907,3590),(0,3190,1560,5935),(1560,4270,3360,5935)]:
    m[int(y0*sy):int(y1*sy),int(x0*sx):int(x1*sx)]=0
m[:int(130*sy),:]=0; m[int(5760*sy):,:]=0; m[:,:int(130*sx)]=0; m[:,int(5760*sx):]=0
# density of the town: lamps cluster where the town is dense
dens=cv2.GaussianBlur(m,(0,0),12)
rng=np.random.default_rng(1913)
pts=(rng.random((N,N))<0.010*m*(0.4+1.2*dens)).astype(np.float32)*rng.uniform(0.5,1,(N,N)).astype(np.float32)
core=cv2.GaussianBlur(pts,(0,0),0.8)*5
halo=cv2.GaussianBlur(pts,(0,0),3.0)*14
glow=cv2.GaussianBlur(m*dens,(0,0),10)*0.35
v=np.clip(core+halo+glow,0,1)
rgb=np.stack([v*255,v*190,v*110],-1).astype(np.uint8)
cv2.imwrite(OUT+'/lights.jpg',rgb[:,:,::-1],[cv2.IMWRITE_JPEG_QUALITY,80])
cv2.imwrite(S+'/work/lights_prev.jpg',cv2.resize(rgb[:,:,::-1],(1024,1024)))
print(pts.sum())
