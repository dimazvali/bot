# Real mountains for the map of /lab/harvest/: hillshade as a transparent overlay → public/lab/harvest/relief.webp
# pip install numpy pillow;  python relief.py <folder for cached tiles>
# Elevation: Terrain Tiles on AWS (terrarium), the same source as scripts/lab-mountains.
import io, math, os, sys, urllib.request
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); CACHE = sys.argv[1]; os.makedirs(CACHE, exist_ok=True)
X0, Y0, TILT, Z, K = 39.93, 43.62, .78, 9, math.cos(math.radians(42.2))  # the frame: same numbers as in app.js ("geometry")
S = 1200 / ((46.78 - X0) * K); W, H, PX = 1200, 484, 1.1                 # px of the picture per unit of the map
w, h = int(W * PX), int(H * PX); n = 2 ** Z * 256

def tile(x, y):
    f = os.path.join(CACHE, f'{Z}-{x}-{y}.png')
    if not os.path.exists(f):
        r = urllib.request.Request(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png', headers={'User-Agent': 'lab-map/1.0'})
        open(f, 'wb').write(urllib.request.urlopen(r, timeout=60).read())
    a = np.asarray(Image.open(f).convert('RGB')).astype(float)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768

lon = X0 + np.arange(w) / PX / (K * S); lat = np.radians(Y0 - np.arange(h) / PX / (S * TILT))
gx = (lon + 180) / 360 * n; gy = (1 - np.log(np.tan(lat) + 1 / np.cos(lat)) / math.pi) / 2 * n
tx, ty = range(int(gx[0] // 256), int(gx[-1] // 256) + 1), range(int(gy[0] // 256), int(gy[-1] // 256) + 1)
dem = np.maximum(np.vstack([np.hstack([tile(x, y) for x in tx]) for y in ty]), 0)
dem = sum(np.roll(dem, (i, j), (0, 1)) for i in (-1, 0, 1) for j in (-1, 0, 1)) / 9
z = dem[(gy - ty[0] * 256).astype(int)][:, (gx - tx[0] * 256).astype(int)]
m = 111320 / S / PX                                                      # metres per pixel (east–west)
dx, dy = np.gradient(z, axis=1) / m * 2.2, np.gradient(z, axis=0) / (m / TILT) * 2.2
az, alt = math.radians(315), math.radians(45)
shade = (math.sin(alt) + math.cos(alt) * (-dx * math.sin(az) + dy * math.cos(az))) / np.sqrt(1 + dx ** 2 + dy ** 2) - math.sin(alt)
a = np.clip(np.where(shade > 0, shade * 1.1, -shade * .95), 0, .62)      # light over the green, dark over the green
a = np.round(a * 10) / 10 * (a > .05)                                     # few levels: the file is several times lighter, the eye sees no steps
rgba = np.zeros((h, w, 4), 'u1'); rgba[..., :3] = np.where(shade[..., None] > 0, [214, 240, 190], [4, 26, 16]); rgba[..., 3] = a * 255
f = os.path.join(HERE, '../../public/lab/harvest/relief.webp')
Image.fromarray(rgba).save(f, quality=20, alpha_quality=100, method=6); print(os.path.getsize(f), 'bytes')
