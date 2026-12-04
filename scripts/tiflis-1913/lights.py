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
pts=(rng.random((N,N))<0.006*m*(0.4+1.2*dens)).astype(np.float32)*rng.uniform(0.5,1,(N,N)).astype(np.float32)
core=cv2.GaussianBlur(pts,(0,0),0.9)*5
halo=cv2.GaussianBlur(pts,(0,0),2.6)*12
lampv=np.clip(core+halo,0,1)
# B = steady glow of the built-up town (dims with the share of lamps lit, never blinks)
glow=np.clip(cv2.GaussianBlur(m*dens,(0,0),10)*0.30,0,1)
# G = per-lamp random phase, spread to the nearest lamp so each lamp's halo switches with it;
# the page samples it unfiltered and bakes the switched lamps into its own mipmapped texture
from scipy import ndimage as nd
lamp=pts>0
ph=np.zeros((N,N),np.float32); ph[lamp]=rng.random(int(lamp.sum()))
idx=nd.distance_transform_edt(~lamp,return_distances=False,return_indices=True)
ph=ph[idx[0],idx[1]]
rgb=np.stack([np.sqrt(lampv)*255,ph*255,np.sqrt(glow)*255],-1).astype(np.uint8)   # sqrt for precision in the dark
cv2.imwrite(OUT+'/lights.png',rgb[:,:,::-1],[cv2.IMWRITE_PNG_COMPRESSION,9])
print('lamps',int(lamp.sum()))
