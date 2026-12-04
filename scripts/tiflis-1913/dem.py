import sys,json,math,io,os,urllib.request,numpy as np
from PIL import Image
S=sys.argv[1]; X=json.load(open(S+'/xf2.json')); s,th,tx,ty=X['sim']; c,sn=math.cos(th),math.sin(th)
def px2ll(x,y):
    # inverse of x=(cE+sN)/s+tx, y=(sE-cN)/s+ty
    a=(np.asarray(x)-tx)*s; b=(np.asarray(y)-ty)*s
    E=c*a+sn*b; N=sn*a-c*b
    return X['lat0']+N/X['ky'], X['lon0']+E/X['kx']
W,H=5907,5935
lat,lon=px2ll([0,W,0,W],[0,0,H,H]); print('corners lat',lat,'lon',lon)
z=14
def tile(la,lo):
    n=2**z; x=(lo+180)/360*n; y=(1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*n; return x,y
xs,ys=zip(*[tile(a,b) for a,b in zip(lat,lon)])
X0,X1,Y0,Y1=int(min(xs))-1,int(max(xs))+1,int(min(ys))-1,int(max(ys))+1
print('tiles',X0,X1,Y0,Y1,(X1-X0+1)*(Y1-Y0+1))
mos=np.zeros(((Y1-Y0+1)*256,(X1-X0+1)*256),np.float32)
for ty_ in range(Y0,Y1+1):
  for tx_ in range(X0,X1+1):
    fn=f'{S}/dem/{z}_{tx_}_{ty_}.png'
    if not os.path.exists(fn):
        req=urllib.request.Request(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx_}/{ty_}.png',headers={'User-Agent':'lab-map/1.0'})
        open(fn,'wb').write(urllib.request.urlopen(req,timeout=60).read())
    a=np.asarray(Image.open(fn).convert('RGB')).astype(np.float32)
    mos[(ty_-Y0)*256:(ty_-Y0+1)*256,(tx_-X0)*256:(tx_-X0+1)*256]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
np.save(S+'/dem/mosaic.npy',mos); json.dump({'z':z,'X0':X0,'Y0':Y0},open(S+'/dem/mosaic.json','w'))
print('elev range',mos.min(),mos.max())
