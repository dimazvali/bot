import sys,json,math,numpy as np
from PIL import Image; Image.MAX_IMAGE_PIXELS=None
from scipy import ndimage as nd
S,OUT=sys.argv[1],sys.argv[2]
X=json.load(open(S+'/xf2.json')); s,th,tx,ty=X['sim']; c,sn=math.cos(th),math.sin(th)
M=json.load(open(S+'/dem/mosaic.json')); mos=np.load(S+'/dem/mosaic.npy')
mos=np.where((mos<200)|(mos>2000),np.nan,mos)
bad=np.isnan(mos); 
if bad.any():
    idx=nd.distance_transform_edt(bad,return_distances=False,return_indices=True); mos=mos[tuple(idx)]
W,H=5907,5935; G=512
gx,gy=np.meshgrid(np.linspace(0,W,G+1),np.linspace(0,H,G+1))
a=(gx-tx)*s; b=(gy-ty)*s; E=c*a+sn*b; N=sn*a-c*b
lat=X['lat0']+N/X['ky']; lon=X['lon0']+E/X['kx']
n=2**M['z']; px=((lon+180)/360*n-M['X0'])*256; py=((1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)/2*n-M['Y0'])*256
h=nd.map_coordinates(mos,[py-0.5,px-0.5],order=1)
h=nd.gaussian_filter(h,0.8)
print('h range',h.min(),h.max())
hd=np.round(h*10).astype('<u2'); hd.tofile(OUT+'/height.bin')   # raw: fallback for browsers without DecompressionStream
import gzip   # the page loads row deltas, gzipped: 209 KB instead of 526
open(OUT+'/height.delta.gz','wb').write(gzip.compress(np.diff(hd.astype(np.int32),axis=1,prepend=0).astype('<i2').tobytes(),9,mtime=0))
im=Image.open(S+'/dl_map/tbilisi1913.jpg').convert('RGB')
# WebP q70: ~28% smaller than JPEG q80 and a little sharper (PSNR 31.6 vs 30.8 dB at 2k)
im.resize((4096,4096),Image.LANCZOS).save(OUT+'/map-4k.webp',quality=70,method=6)
im.resize((2048,2048),Image.LANCZOS).save(OUT+'/map-2k.webp',quality=70,method=6)
json.dump({'grid':G+1,'widthM':round(W*s,1),'heightM':round(H*s,1),'hScale':0.1,'hMin':round(float(h.min()),1),'hMax':round(float(h.max()),1),
  'xf':{'s':s,'th':th,'tx':tx,'ty':ty,'lat0':X['lat0'],'lon0':X['lon0'],'kx':X['kx'],'ky':X['ky']},'img':[W,H]},open(OUT+'/meta.json','w'),indent=1)
