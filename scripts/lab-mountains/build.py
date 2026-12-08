"""Render a terrain panorama from a viewpoint into a 'depth image' the page stylises.

usage: python build.py <workdir> [view_id ...]

For every view in views.json:
  - fetches Terrarium z12 DEM tiles around the viewpoint (cached in <workdir>/dem)
  - casts one ray per 0.05 deg of azimuth (Earth curvature + refraction)
  - for every pixel (azimuth, elevation angle) finds the first terrain sample seen
  - writes public/lab/mountains/views/<id>.png:
        R = log-distance (1..255, 0 = sky), G = hillshade, B = terrain elevation / 25 m
    and <id>.json with geometry + visible named peaks (from OSM).
"""
import sys, os, json, math, time, urllib.request, urllib.parse
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'public', 'lab', 'mountains', 'views')
WORK = sys.argv[1]
ONLY = set(sys.argv[2:])
os.makedirs(os.path.join(WORK, 'dem'), exist_ok=True)
os.makedirs(OUT, exist_ok=True)

Z = 12
R_EARTH = 6371000.0
K_REFR = 0.13
STEP = 0.05          # degrees per pixel, both axes
D0 = 15.0            # first sample distance, m
NEAR_R = 35000.0     # z12 DEM within this, z10 beyond
GROW = 1.004         # sample spacing grows geometrically


def tile_xy(lat, lon, z=Z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def fetch(url, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'lab-map/1.0'})
            return urllib.request.urlopen(req, timeout=90).read()
        except Exception as e:
            if i == tries - 1:
                raise
            print('  retry', url[:80], e)
            time.sleep(3 * (i + 1))


class Dem:
    def __init__(self, lat, lon, radius, Z=12, light=315):
        self.Z = Z
        dlat = radius / 111320
        dlon = radius / (111320 * math.cos(math.radians(lat)))
        x0, y1 = tile_xy(lat - dlat, lon - dlon, Z)
        x1, y0 = tile_xy(lat + dlat, lon + dlon, Z)
        self.X0, self.Y0 = int(x0), int(y0)
        X1, Y1 = int(x1), int(y1)
        nx, ny = X1 - self.X0 + 1, Y1 - self.Y0 + 1
        print(f'  dem {nx}x{ny} tiles')
        self.h = np.zeros((ny * 256, nx * 256), np.float32)
        for ty in range(self.Y0, Y1 + 1):
            for tx in range(self.X0, X1 + 1):
                fn = os.path.join(WORK, 'dem', f'{Z}_{tx}_{ty}.png')
                if not os.path.exists(fn):
                    data = fetch(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{tx}/{ty}.png')
                    open(fn, 'wb').write(data)
                a = np.asarray(Image.open(fn).convert('RGB')).astype(np.float32)
                r0, c0 = (ty - self.Y0) * 256, (tx - self.X0) * 256
                self.h[r0:r0 + 256, c0:c0 + 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        # hillshade, light from the north-west at 40 deg (classic cartographic)
        mpp = 40075016.686 * math.cos(math.radians(lat)) / (256 * 2 ** Z)
        gy, gx = np.gradient(self.h, mpp)
        nxv, nyv, nzv = -gx, gy, np.ones_like(gx)   # image rows go south
        n = np.sqrt(nxv ** 2 + nyv ** 2 + 1)
        az, el = math.radians(light), math.radians(40)
        lx, ly, lz = math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)
        self.shade = np.clip((nxv * lx + nyv * ly + nzv * lz) / n, 0, 1).astype(np.float32)

    def px(self, lat, lon):
        n = 2 ** self.Z
        x = (lon + 180) / 360 * n
        y = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n
        return (x - self.X0) * 256 - 0.5, (y - self.Y0) * 256 - 0.5

    def sample(self, grid, lat, lon):
        x, y = self.px(lat, lon)
        H, W = grid.shape
        if getattr(self, 'Z', 12) <= 10:
            # coarse far DEM: cubic spline, so posterised shading shows no cell staircase
            from scipy.ndimage import map_coordinates, spline_filter
            key = id(grid)
            if not hasattr(self, '_spl'):
                self._spl = {}
            if key not in self._spl:
                self._spl[key] = spline_filter(grid, order=3)
            shp = np.shape(x)
            out = map_coordinates(self._spl[key], [np.ravel(y), np.ravel(x)], order=3, prefilter=False, mode='nearest')
            return out.reshape(shp).astype(np.float32)
        x = np.clip(x, 0, W - 1.001); y = np.clip(y, 0, H - 1.001)
        x0 = x.astype(np.int32); y0 = y.astype(np.int32)
        fx = x - x0; fy = y - y0
        a = grid[y0, x0]; b = grid[y0, x0 + 1]; c = grid[y0 + 1, x0]; d = grid[y0 + 1, x0 + 1]
        return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


class CopDem(Dem):
    """Copernicus GLO-30 (1 arc-second). Far better than the SRTM-based Terrarium tiles on steep peaks,
    where SRTM has voids filled with coarse data (Ushba came out as a smooth hump)."""
    def __init__(self, lat, lon, radius, light=315):
        import tifffile
        dlat = radius / 111320
        dlon = radius / (111320 * math.cos(math.radians(lat)))
        self.la0, self.la1 = math.floor(lat - dlat), math.floor(lat + dlat)
        self.lo0, self.lo1 = math.floor(lon - dlon), math.floor(lon + dlon)
        ny, nx = self.la1 - self.la0 + 1, self.lo1 - self.lo0 + 1
        print(f'  copernicus {nx}x{ny} tiles')
        self.h = np.zeros((ny * 3600 + 1, nx * 3600 + 1), np.float32)
        for la in range(self.la0, self.la1 + 1):
            for lo in range(self.lo0, self.lo1 + 1):
                name = f'Copernicus_DSM_COG_10_N{la:02d}_00_E{lo:03d}_00_DEM'
                fn = os.path.join(WORK, 'cop', name + '.tif')
                os.makedirs(os.path.dirname(fn), exist_ok=True)
                if not os.path.exists(fn) and not os.path.exists(fn + '.missing'):
                    print('   fetch', name)
                    try:
                        data = fetch(f'https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif')
                        open(fn, 'wb').write(data)
                    except Exception as e:
                        print('   missing', name, e); open(fn + '.missing', 'w').close()
                r0 = (self.la1 - la) * 3600; c0 = (lo - self.lo0) * 3600
                if os.path.exists(fn + '.missing'):
                    # the public GLO-30 release leaves out tiles touching Armenia/Azerbaijan (Tbilisi, Kakheti):
                    # resample Terrarium z12 into the same 1" grid
                    fb = Dem(la + 0.5, lo + 0.5, 60000, 12)
                    g = np.arange(3600) / 3600
                    from scipy.ndimage import map_coordinates   # cubic: bilinear leaves z12 cells as flat facets
                    X, Y = fb.px((la + 1 - g)[:, None] + 0 * g[None, :], lo + 0 * g[:, None] + g[None, :])
                    a = map_coordinates(fb.h, [Y, X], order=3, mode='nearest').astype(np.float32)
                    from scipy.ndimage import gaussian_filter        # Terrarium here is upsampled 90 m data: blocky
                    a = gaussian_filter(a, 2.5)
                    self.h[r0:r0 + 3600, c0:c0 + 3600] = a
                    continue
                a = tifffile.imread(fn).astype(np.float32)
                assert a.shape == (3600, 3600), a.shape
                self.h[r0:r0 + 3600, c0:c0 + 3600] = a
        self.h[-1, :] = self.h[-2, :]; self.h[:, -1] = self.h[:, -2]
        self.restore_summits(lat)
        mx = 30.87 * math.cos(math.radians(lat)); my = 30.87
        gy, gx = np.gradient(self.h, my, mx)
        nxv, nyv = -gx, gy
        n = np.sqrt(nxv ** 2 + nyv ** 2 + 1)
        az, el = math.radians(light), math.radians(40)
        lx, ly, lz = math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)
        self.shade = np.clip((nxv * lx + nyv * ly + lz) / n, 0, 1).astype(np.float32)

    def restore_summits(self, lat):
        """Radar DSMs blunt sharp summits (Ushba: 4642 in the DEM, 4710 surveyed). Where OSM has a surveyed
        height above the DEM, add a narrow cone at the DEM's local maximum to bring the tip back."""
        mx = 30.87 * math.cos(math.radians(lat))
        H, W = self.h.shape
        n = 0
        for p in overpass_peaks((self.la0 + self.la1 + 1) / 2, (self.lo0 + self.lo1 + 1) / 2, 200000):
            try:
                ele = float(str(p['tags'].get('ele', '')).replace(',', '.').split()[0])
            except Exception:
                continue
            x, y = self.px(p['lat'], p['lon'])
            x, y = int(round(float(x))), int(round(float(y)))
            if not (10 <= x < W - 10 and 10 <= y < H - 10):
                continue
            win = self.h[y - 5:y + 6, x - 5:x + 6]            # +-150 m
            dy, dx = np.unravel_index(int(np.argmax(win)), win.shape)
            deficit = ele - float(win[dy, dx])
            if not (8 < deficit < 250) or ele < 2500:
                continue
            cy, cx = y - 5 + dy, x - 5 + dx
            yy, xx = np.mgrid[-9:10, -9:10]
            r = np.hypot(yy * 30.87, xx * mx)
            self.h[cy - 9:cy + 10, cx - 9:cx + 10] += (deficit * np.clip(1 - r / 260, 0, 1) ** 1.6).astype(np.float32)
            n += 1
        print(f'   restored {n} summits')

    def px(self, lat, lon):
        # pixel centres sit on whole arc-seconds; row 0 = northern edge of the top tile
        return (np.asarray(lon) - self.lo0) * 3600, (self.la1 + 1 - np.asarray(lat)) * 3600


def overpass_peaks(lat, lon, radius):
    """All named peaks of the Caucasus around Georgia, fetched once and cached; filtered per view."""
    fn = os.path.join(WORK, 'peaks_region.json')
    if not os.path.exists(fn):
        q = '[out:json][timeout:180];node["natural"~"^(peak|volcano)$"]["name"](40.6,39.4,44.3,48.2);out;'
        for i in range(8):
            ep = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'][i % 2]
            try:
                data = fetch(ep + '?data=' + urllib.parse.quote(q), tries=1)
                json.loads(data)
                open(fn, 'wb').write(data)
                break
            except Exception as e:
                print('  overpass fail', ep, e); time.sleep(10)
    els = json.load(open(fn, encoding='utf-8'))['elements']
    dlat = radius / 111320
    dlon = radius / (111320 * math.cos(math.radians(lat)))
    return [e for e in els if abs(e['lat'] - lat) < dlat and abs(e['lon'] - lon) < dlon]


KA_RU = dict(zip('აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ',
                 ['а','б','г','д','е','в','з','т','и','к','л','м','н','о','п','ж','р','с','т','у','п','к','г','к','ш','ч','ц','дз','ц','ч','х','дж','х']))


KA_LAT = dict(zip('აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ',
                  ['a','b','g','d','e','v','z','t','i','k','l','m','n','o','p','zh','r','s','t','u','p','k','gh','q','sh','ch','ts','dz','ts','ch','kh','j','h']))
RU_LAT = dict(zip('абвгдеёжзийклмнопрстуфхцчшщъыьэюя',
                  ['a','b','v','g','d','e','yo','zh','z','i','y','k','l','m','n','o','p','r','s','t','u','f','kh','ts','ch','sh','shch','','y','','e','yu','ya']))


def latin(n):
    out = ''.join(KA_LAT.get(ch, RU_LAT.get(ch.lower(), ch) if ch.lower() in RU_LAT else ch) for ch in n)
    return ' '.join(w[:1].upper() + w[1:] for w in out.split(' '))


def en_name(t):
    if t.get('name:en'):
        return t['name:en']
    n = t.get('name', '')
    lat = [w for w in n.replace('/', '-').split('-') if w.strip() and all(ord(ch) < 0x250 for ch in w)]
    return lat[0].strip() if lat else latin(t.get('name:ka') or n)


def ka_name(t):
    if t.get('name:ka'):
        return t['name:ka']
    n = t.get('name', '')
    ka = [w for w in n.replace('/', '-').split('-') if any(ch in KA_RU for ch in w)]
    return ka[0].strip() if ka else ru_name(t)


def ru_name(t):
    if t.get('name:ru'):
        return t['name:ru']
    n = t.get('name', '')
    cyr = [w for w in n.replace('/', '-').split('-') if any('а' <= ch.lower() <= 'я' for ch in w)]
    if cyr:
        return cyr[0].strip()
    if any(ch in KA_RU for ch in n):
        out = ''.join(KA_RU.get(ch, ch) for ch in n)
        return ' '.join(w[:1].upper() + w[1:] for w in out.split(' '))
    return n


def find_viewpoint(v):
    """Move the viewpoint within v['search'] metres of the named place to where the focus peak
    stands highest above the foreground (village coordinates sit in valleys: the gorge sides hide the peak).
    Score = summit angle minus the highest terrain angle in front of it, minus a small penalty for walking
    away from the place; steep ground (>22 deg) is not a viewpoint."""
    lat0, lon0, R = v['lat'], v['lon'], v['search']
    c = math.cos(math.radians(lat0))
    cands = [p for p in overpass_peaks(lat0, lon0, v.get('radius', 60000))
             if v['focus'] in (p['tags'].get('name:ru', '') + p['tags'].get('name', ''))]
    if not cands:
        print('  focus peak not found:', v['focus']); return
    dem = CopDem(lat0, lon0, 30000)
    def hmax(la, lo):
        if abs(la - lat0) * 111320 > 29000 or abs(lo - lon0) * 111320 * c > 29000:   # beyond the DEM: trust OSM
            p = min(cands, key=lambda q: abs(q['lat'] - la) + abs(q['lon'] - lo))
            return float(str(p['tags'].get('ele', '0')).split()[0])
        rr = np.linspace(-120, 120, 9)
        return float(dem.sample(dem.h, la + rr[:, None] / 111320 + 0 * rr[None, :], lo + 0 * rr[:, None] + rr[None, :] / (111320 * c)).max())
    pk = max(cands, key=lambda p: hmax(p['lat'], p['lon']))
    plat, plon, ph = pk['lat'], pk['lon'], hmax(pk['lat'], pk['lon'])
    step = 100
    g = np.arange(-R, R + 1, step)
    E, N = np.meshgrid(g, g)
    ok = E ** 2 + N ** 2 <= R * R
    E, N = E[ok], N[ok]
    la = lat0 + N / 111320; lo = lon0 + E / (111320 * c)
    h0 = dem.sample(dem.h, la, lo) + v.get('eye', 2.0)
    # local slope from a 30 m stencil
    dE = (dem.sample(dem.h, la, lo + 30 / (111320 * c)) - dem.sample(dem.h, la, lo - 30 / (111320 * c))) / 60
    dN = (dem.sample(dem.h, la + 30 / 111320, lo) - dem.sample(dem.h, la - 30 / 111320, lo)) / 60
    slope = np.degrees(np.arctan(np.hypot(dE, dN)))
    pe = (plon - lo) * 111320 * c; pn = (plat - la) * 111320
    dist = np.hypot(pe, pn)
    t = np.linspace(0.005, 0.88, 300)[None, :]             # stop short of the summit's own slopes
    t = t * np.minimum(1, 27000 / np.maximum(dist, 1))[:, None]  # and inside the DEM
    sla = la[:, None] + (plat - la)[:, None] * t; slo = lo[:, None] + (plon - lo)[:, None] * t
    sd = dist[:, None] * t
    prof = np.degrees(np.arctan2(dem.sample(dem.h, sla, slo) - h0[:, None] - sd * sd / (2 * R_EARTH) * (1 - K_REFR), sd)).max(axis=1)
    summit = np.degrees(np.arctan2(ph - h0 - dist * dist / (2 * R_EARTH) * (1 - K_REFR), dist))
    clear = summit - prof
    h_place = float(dem.sample(dem.h, np.array([lat0]), np.array([lon0]))[0])
    score = clear - 0.6 * np.hypot(E, N) / 1000 - 99 * (slope > 22) - 99 * (dist < 2500)         - 99 * (h0 - v.get('eye', 2.0) > h_place + v.get('maxUp', 350))     # stay where people actually stand
    i = int(np.argmax(score))
    print(f"  viewpoint: {pk['tags'].get('name:ru') or pk['tags']['name']} {ph:.0f} m; moved {math.hypot(E[i], N[i]):.0f} m,"
          f" ground {h0[i]-v.get('eye', 2.0):.0f} m, clearance {clear[i]:.1f} deg (at place: {clear[np.argmin(np.hypot(E, N))]:.1f}), dist {dist[i]/1000:.1f} km")
    v['place'] = [lat0, lon0]
    v['lat'], v['lon'] = round(float(la[i]), 5), round(float(lo[i]), 5)


def render(v):
    if v.get('search'):
        find_viewpoint(v)
    lat0, lon0, radius = v['lat'], v['lon'], v.get('radius', 60000)
    print(v['id'], '-', v['title']['ru'])
    # light from over the viewer's shoulder, so the faces we look at are modelled, not all in shadow
    light = v.get('light', (v['heading'] + 140) % 360)
    near = CopDem(lat0, lon0, min(radius, NEAR_R) + 2000, light)
    far = Dem(lat0, lon0, radius + 2000, 10, light) if radius > NEAR_R else None

    def at(kind, la, lo, dist):
        v = near.sample(getattr(near, kind), la, lo)
        if far is None:
            return v
        return np.where(dist < NEAR_R, v, far.sample(getattr(far, kind), la, lo))
    ground = float(near.sample(near.h, np.array([lat0]), np.array([lon0]))[0])
    h0 = max(ground, v.get('alt', ground)) + v.get('eye', 2.0)
    print(f'  ground {ground:.0f} m, eye {h0:.0f} m')

    nd = int(math.log(radius / D0) / math.log(GROW)) + 1
    d = (D0 * GROW ** np.arange(nd)).astype(np.float64)
    drop = d * d / (2 * R_EARTH) * (1 - K_REFR)
    step = v.get('step', STEP)
    az0, az1 = v.get('azRange', [0, 360])
    if az1 <= az0:
        az1 += 360
    ncol = int(round((az1 - az0) / step))
    az = az0 + np.arange(ncol) * step
    coslat = math.cos(math.radians(lat0))

    th_min = v.get('minAngle', -10.0)
    # pass 1: angles; keep running max per column
    A = np.empty((ncol, nd), np.float32)
    for c0 in range(0, ncol, 400):
        a = np.radians(az[c0:c0 + 400])[:, None]
        la = lat0 + d[None, :] * np.cos(a) / 111320
        lo = lon0 + d[None, :] * np.sin(a) / (111320 * coslat)
        h = at('h', la, lo, d[None, :])
        A[c0:c0 + 400] = np.degrees(np.arctan2(h - h0 - drop[None, :], d[None, :]))
    M = np.maximum.accumulate(A, axis=1)
    th_max = math.ceil(float(M[:, -1].max()) + 1.5)
    nrow = int(round((th_max - th_min) / step))
    thetas = th_max - (np.arange(nrow) + 0.5) * step     # row 0 = top
    print(f'  {ncol}x{nrow} px, angles {th_min}..{th_max}')

    img = np.zeros((nrow, ncol, 3), np.uint8)
    logspan = math.log(radius / D0)
    rows_up = thetas[::-1]                      # ascending
    for c0 in range(0, ncol, 400):
        a = np.radians(az[c0:c0 + 400])
        for i in range(len(a)):
            col = c0 + i
            j = np.searchsorted(M[col], rows_up, side='left')   # first sample with angle >= theta
            j = j[::-1]
            sky = j >= nd
            jj = np.minimum(j, nd - 1)
            dist = d[jj]
            la = lat0 + dist * math.cos(a[i]) / 111320
            lo = lon0 + dist * math.sin(a[i]) / (111320 * coslat)
            hs = at('shade', la, lo, dist)
            el = at('h', la, lo, dist)
            r = 1 + np.round(254 * np.log(dist / D0) / logspan)
            img[:, col, 0] = np.where(sky, 0, r)
            img[:, col, 1] = np.where(sky, 0, np.round(hs * 255))
            img[:, col, 2] = np.where(sky, 0, np.clip(np.round(el / 25), 0, 255))
    Image.fromarray(img).save(os.path.join(OUT, v['id'] + '.png'), optimize=True)

    # peaks
    peaks = []
    for p in overpass_peaks(lat0, lon0, radius):
        t = p.get('tags', {})
        dy = (p['lat'] - lat0) * 111320
        dx = (p['lon'] - lon0) * 111320 * coslat
        dist = math.hypot(dx, dy)
        if dist < 300 or dist > radius * 0.98:
            continue
        # the summit as drawn: DEM maximum within ~150 m of the OSM point (OSM coords are often off by that much,
        # which at 6 km is a degree: the label stem would hang in the sky beside the peak)
        rr = np.linspace(-150, 150, 13)
        gla = p['lat'] + rr[:, None] / 111320 + 0 * rr[None, :]
        glo = p['lon'] + 0 * rr[:, None] + rr[None, :] / (111320 * coslat)
        hg = at('h', gla, glo, np.full(gla.shape, dist))
        k = np.unravel_index(int(np.argmax(hg)), hg.shape)
        slat, slon, hdem = float(gla[k]), float(glo[k]), float(hg[k])
        dy = (slat - lat0) * 111320
        dx = (slon - lon0) * 111320 * coslat
        dist = math.hypot(dx, dy)
        try:
            ele = float(str(t.get('ele', '')).replace(',', '.').split()[0])
        except Exception:
            ele = None
        azp = math.degrees(math.atan2(dx, dy)) % 360
        col = int(round(((azp - az0) % 360) / step))
        if col >= ncol:
            continue
        # elevation angle as rendered in that column: the terrain angle around the summit's distance
        near_s = (d > dist - 200) & (d < dist + 200)
        if not near_s.any():
            continue
        pa = float(A[col, near_s].max())
        jd = np.searchsorted(d, dist - 200)
        block = float(M[col, jd - 1]) if jd > 0 else -90
        if pa < block - 0.04:
            continue
        # how far the summit stands above the local skyline-ish (is it a real summit on screen?)
        peaks.append({
            'name': t.get('name'), 'ru': ru_name(t), 'sky': bool(pa >= float(M[col, -1]) - 0.15), 'en': en_name(t), 'ka': ka_name(t),
            'ele': round(ele) if ele else round(hdem), 'az': round(azp, 3), 'el': round(pa, 3), 'dist': round(dist),
            'wd': t.get('wikidata'),
        })
    peaks.sort(key=lambda p: -p['ele'])
    meta = {k: v[k] for k in v if k not in ('radius',)}
    meta.update({'step': step, 'az0': az0, 'full': az1 - az0 >= 360, 'thMax': th_max, 'thMin': th_min, 'w': ncol, 'h': nrow,
                 'eye': round(h0), 'radius': radius, 'd0': D0, 'peaks': peaks})
    json.dump(meta, open(os.path.join(OUT, v['id'] + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'  {len(peaks)} visible named peaks; top:', ', '.join(f"{p['ru'] or p['name']} {p['ele']}" for p in peaks[:6]))


views = json.load(open(os.path.join(HERE, 'views.json'), encoding='utf-8'))
for v in views:
    if ONLY and v['id'] not in ONLY:
        continue
    render(v)

# gallery index + Georgia outline/rivers for the map (borrowed from /lab/toponyms)
def rendered(v):  # viewpoints may have been moved by find_viewpoint: take the coordinates actually used
    fn = os.path.join(OUT, v['id'] + '.json')
    m = json.load(open(fn, encoding='utf-8')) if os.path.exists(fn) else v
    return {'id': v['id'], 'lat': m['lat'], 'lon': m['lon'], 'title': v['title'], 'note': v.get('note'), 'ex': v.get('ex', 1)}
idx = [rendered(v) for v in views]
geo = json.load(open(os.path.join(ROOT, 'public', 'lab', 'toponyms', 'data.json'), encoding='utf-8'))
json.dump({'views': idx, 'land': geo['land'], 'rivers': geo['rivers']},
          open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('index:', len(idx), 'views')
