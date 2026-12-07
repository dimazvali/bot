"""Night lights for /lab/tiflis-1913: street lamps along the map's own 1913 streets.

Streets on this plan are the paper gaps between the pink blocks: non-built pixels within ~11 m of a
block that lie inside the town (the blocks closed over ~45 m), so open fields around lone buildings don't count. Lamps are scattered along those streets ~25 m apart (thinner on the outskirts);
the street itself glows, and a little of that light spills onto the house fronts.

Output lights-streets.webp (2048², lossless: the phase channel must stay exact):  R = sqrt(lamp core + halo)  — switched per lamp by the page
                            G = per-lamp phase/rank, spread to the nearest lamp
                            B = sqrt(steady glow: lit streets + spill onto the blocks)
usage: python lights.py <dir with dl_map/tbilisi1913.jpg> <out dir>
"""
import sys, numpy as np, cv2
from scipy import ndimage as nd

S, OUT = sys.argv[1], sys.argv[2]
im = cv2.imread(S + '/dl_map/tbilisi1913.jpg')[:, :, ::-1].astype(np.int16)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
built = ((r > 175) & (r - g > 40) & (g - b < 48) & (g > 95) & (g < 200) & (b > 70)) | ((r < 95) & (g < 95) & (b < 100))
green = (g > r - 5) & (g - b > 25)                    # gardens and parks
water = (b > r + 10)                                  # the Kura hatching, blue labels

N = 2048
sx, sy = N / im.shape[1], N / im.shape[0]
def down(mask, thr=0.4):
    return cv2.resize(mask.astype(np.float32), (N, N), interpolation=cv2.INTER_AREA) > thr
m = cv2.morphologyEx(down(built).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
no = down(green, 0.3) | down(water, 0.3)
# legend tables, the title cartouche and the sheet margins are not town
keep = np.ones((N, N), bool)
for x0, y0, x1, y1 in [(3360, 0, 4490, 965), (3360, 965, 4490, 2820), (4490, 0, 5907, 2860), (4085, 2860, 5907, 3590),
                       (0, 3190, 1560, 5935), (1560, 4270, 3360, 5935)]:
    keep[int(y0 * sy):int(y1 * sy), int(x0 * sx):int(x1 * sx)] = False
keep[:int(130 * sy), :] = keep[int(5760 * sy):, :] = False
keep[:, :int(130 * sx)] = keep[:, int(5760 * sx):] = False
m &= keep

# how dense the town is around each point: the centre gets more lamps and brighter streets
dens = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 14)
dens = np.clip(dens / np.percentile(dens[m], 95), 0, 1)

# streets: within 3 px (~11 m) of a block, not a block, not a garden or the river
dist = nd.distance_transform_edt(~m)
town = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))) > 0
street = town & (dist > 0) & (dist <= 3.2) & ~no & keep & (dens > 0.15)

# lamps: Poisson-disk-ish along the streets, ~7 px (25 m) apart, sparser where the town thins out
rng = np.random.default_rng(1913)
ys, xs = np.nonzero(street)
order = rng.permutation(len(xs))
MIN = 9.5
cell = {}
lamps = []
for i in order:
    x, y = xs[i], ys[i]
    if rng.random() > 0.1 + 0.9 * dens[y, x] ** 1.5:
        continue
    cx, cy = int(x // MIN), int(y // MIN)
    ok = True
    for ox in (-1, 0, 1):
        for oy in (-1, 0, 1):
            for (px, py) in cell.get((cx + ox, cy + oy), ()):
                if (px - x) ** 2 + (py - y) ** 2 < MIN * MIN:
                    ok = False; break
            if not ok: break
        if not ok: break
    if ok:
        cell.setdefault((cx, cy), []).append((x, y)); lamps.append((x, y))
lamps = np.array(lamps)
pts = np.zeros((N, N), np.float32)
pts[lamps[:, 1], lamps[:, 0]] = rng.uniform(0.6, 1.0, len(lamps))

core = cv2.GaussianBlur(pts, (0, 0), 0.8) * 4.5
halo = cv2.GaussianBlur(pts, (0, 0), 2.4) * 10
lampv = np.clip(core + halo, 0, 1)

# steady glow: the lit street, plus light scattered onto the blocks along it
lit = cv2.GaussianBlur(pts, (0, 0), 3.6) * 24                   # pools of light around each lamp, darker between
lit = np.clip(lit, 0, 1)
st = cv2.GaussianBlur(street.astype(np.float32), (0, 0), 0.9)
spill = cv2.GaussianBlur(street.astype(np.float32), (0, 0), 3.5) * m
glow = np.clip((st * 0.85 + spill * 0.3) * lit, 0, 1)       # the page raises this to ~2.2: keep it high

lamp = pts > 0
ph = np.zeros((N, N), np.float32); ph[lamp] = rng.random(int(lamp.sum()))
idx = nd.distance_transform_edt(~lamp, return_distances=False, return_indices=True)
ph = ph[idx[0], idx[1]]
rgb = np.stack([np.sqrt(lampv) * 255, ph * 255, np.sqrt(glow) * 255], -1).astype(np.uint8)
from PIL import Image
Image.fromarray(np.ascontiguousarray(rgb)).save(OUT + '/lights-streets.webp', 'WEBP', lossless=True, quality=100, method=6)
print('lamps', len(lamps), 'street px', int(street.sum()))
