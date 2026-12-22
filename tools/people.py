# Собирает людей для игры из ассетов MakeHuman (CC0, данные HumanGenWeb) и анимаций Quaternius (CC0).
# python3 -I tools/people.py <HumanGenWeb/data> <AnimationLibrary.gltf> <куда> <makehuman/data/targets/expression/units> [номера]   (нужны numpy, pillow, scipy)
import sys, json, struct, os
import numpy as np
from PIL import Image, ImageFilter
from scipy.spatial import cKDTree
D, G, O, X = sys.argv[1:5]; ONLY = set(map(int, sys.argv[5:]))
AF, AS, CA = (1, 0, 0), (0, 1, 0), (0, 0, 1)
#        пол, возраст, мышцы, вес, рост, раса, кожа, одежда, обувь, волосы (+оттенок), брови, цвет футболки
P = [
 (1, .5, .6, .48, .62, CA, 'young_caucasian_male2', 'male_casualsuit04', 'shoes02', 'short01', (1.5, 1.2, 1), 1, (.10, .16, .11)),
 (1, .52, .75, .5, .66, AF, 'young_african_male', 'male_casualsuit06', 'shoes05', 'afro01', (1, 1, 1), 3, None),
 (1, .8, .5, .62, .55, CA, 'old_caucasian_male', 'male_elegantsuit01', None, 'short04', (3.2, 3.2, 3.2), 5, None),
 (1, .62, .5, .52, .45, AS, 'middleage_asian_male', 'male_casualsuit03', 'shoes04', 'short04', (1, 1, 1), 2, None),
 (1, .66, .72, .66, .58, CA, 'middleage_caucasian_male', 'male_worksuit01', 'shoes02', 'short02', (1, 1, 1), 6, None),
 (1, .6, .6, .56, .6, CA, 'middleage_caucasian_male', 'male_casualsuit05', 'shoes01', 'short03', (.9, .8, .7), 4, None),
 (0, .5, .5, .42, .5, CA, 'young_caucasian_female', 'female_casualsuit01', 'shoes05', 'long01', (1.2, 1.1, 1), 7, (.45, .62, .55)),
 (0, .5, .55, .44, .42, AS, 'young_asian_female', 'female_sportsuit01', 'shoes05', 'bob01', (1, 1, 1), 8, (.75, .28, .22)),
 (0, .54, .5, .5, .52, AF, 'young_african_female', 'female_elegantsuit01', 'shoes04', 'braid01', (.8, .8, .8), 9, None),
 (0, .64, .5, .56, .48, CA, 'middleage_caucasian_female', 'female_casualsuit02', 'shoes05', 'ponytail01', (1.1, 1, .9), 10, (.78, .76, .72)),
 (0, .85, .45, .62, .4, CA, 'old_caucasian_female', 'female_elegantsuit01', 'shoes04', 'bob02', (.75, .75, .75), 11, None),
]
BONES = [('pelvis', -1, 'DEF-hips'), ('spine_01', 0, 'DEF-spine.001'), ('spine_02', 1, 'DEF-spine.002'), ('spine_03', 2, 'DEF-spine.003'), ('neck_01', 3, 'DEF-neck'), ('head', 4, 'DEF-head')]
for s, S in (('l', 'L'), ('r', 'R')):
    b = len(BONES); BONES += [(f'clavicle_{s}', 3, f'DEF-shoulder.{S}'), (f'upperarm_{s}', b, f'DEF-upper_arm.{S}'), (f'lowerarm_{s}', b + 1, f'DEF-forearm.{S}'), (f'hand_{s}', b + 2, f'DEF-hand.{S}')]
for s, S in (('l', 'L'), ('r', 'R')):
    b = len(BONES); BONES += [(f'thigh_{s}', 0, f'DEF-thigh.{S}'), (f'calf_{s}', b, f'DEF-shin.{S}'), (f'foot_{s}', b + 1, f'DEF-foot.{S}')]
BI = {b[0]: i for i, b in enumerate(BONES)}; NB = len(BONES)
CHILD = {'pelvis': 'spine_01', 'spine_01': 'spine_02', 'spine_02': 'spine_03', 'spine_03': 'neck_01', 'neck_01': 'head'}
for s in 'lr': CHILD.update({f'clavicle_{s}': f'upperarm_{s}', f'upperarm_{s}': f'lowerarm_{s}', f'lowerarm_{s}': f'hand_{s}', f'hand_{s}': f'middle_01_{s}', f'thigh_{s}': f'calf_{s}', f'calf_{s}': f'foot_{s}', f'foot_{s}': f'ball_{s}'})

meta = json.load(open(D + '/mesh.json')); raw = open(D + '/mesh.bin', 'rb').read(); nv, nr, nq = meta['vertexCount'], meta['renderCount'], meta['quadCornerCount']
o = 0; BASE = np.frombuffer(raw, 'f4', nv * 3, o).reshape(-1, 3); o += nv * 12; RV = np.frombuffer(raw, 'u4', nr, o); o += nr * 4; RUV = np.frombuffer(raw, 'f4', nr * 2, o).reshape(-1, 2); o += nr * 8; QUADS = np.frombuffer(raw, 'u4', nq, o).reshape(-1, 4)
rig = json.load(open(D + '/rigs/game_engine.json'))['bones']; RN = [b['name'] for b in rig]; rb = np.frombuffer(open(D + '/rigs/game_engine.bin', 'rb').read(), 'u1').reshape(-1, 8); W53 = np.zeros((nv, len(RN)), 'f4')
for k in range(4): np.add.at(W53, (np.arange(nv), rb[:, k]), rb[:, 4 + k] / 255.)
W53 /= np.maximum(W53.sum(1, keepdims=True), 1e-6)
def keep(n): # ближайшая оставленная кость
    while n not in BI:
        p = rig[RN.index(n)]['parent']
        if not p: return 0
        n = p
    return BI[n]
RED = np.zeros((len(RN), NB), 'f4')
for i, n in enumerate(RN): RED[i, keep(n)] = 1
def tgt(n):
    f = f'{D}/targets/{n}.bin'
    if not os.path.exists(f): return None
    b = open(f, 'rb').read(); c = struct.unpack('I', b[:4])[0]; return np.frombuffer(b, 'u2', c, 4), np.frombuffer(b, 'i2', c * 3, 4 + c * 2).reshape(-1, 3) / 1000.
macro = json.load(open(D + '/targets.json'))['macro']
def interp(k, v):
    for p in macro[k]['parts']:
        if p['lowest'] <= v <= p['highest']:
            t = (v - max(0, p['lowest'])) / (min(1, p['highest']) - max(0, p['lowest'])); return [(p['low'], 1 - t), (p['high'], t)]
    return []
def morph(sex, age, mus, wei, hei, race):
    v = BASE.copy(); c = {k: [x for x in interp(k, q) if x[1] > .01] for k, q in dict(gender=sex, age=age, muscle=mus, weight=wei, height=hei, proportions=.62).items()}
    def add(n, w):
        t = tgt(n)
        if t is not None and w > .005: v[t[0]] += t[1] * w
    for r, rw in zip(('african', 'asian', 'caucasian'), race):
        if rw:
            for a, aw in c['age']:
                for g, gw in c['gender']: add(f'macrodetails/{r}-{g}-{a}', rw * gw * aw)
    for g, gw in c['gender']:
        for a, aw in c['age']:
            for m, mw in c['muscle']:
                for w, ww in c['weight']:
                    b = f'{g}-{a}-{m}-{w}'; k = gw * aw * mw * ww; add('macrodetails/universal-' + b, k)
                    for h, hw in c['height']: add(f'macrodetails/height/{b}-{h}', k * hw)
                    for p, pw in c['proportions']: add(f'macrodetails/proportions/{b}-{p}', k * pw)
    return v
def expr(race, L): # мимика MakeHuman: сумма сдвигов вершин
    d = np.zeros((nv, 3))
    for r, rw in zip(('african', 'asian', 'caucasian'), race):
        if rw:
            for n, w in L:
                a = np.array([l.split() for l in open(f'{X}/{r}/{n}.target') if l.strip() and l[0] != '#'], 'f8'); d[a[:, 0].astype(int)] += a[:, 1:] * w * rw
    return d
def raster(P2, T, At, w, h): # растеризация треугольников: P2 — пиксели, At — атрибуты вершин
    out = np.zeros((h, w, At.shape[1])); ok = np.zeros((h, w), bool)
    for t in T:
        a, b, c = P2[t]; x0, y0 = np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int); x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w), min(y1, h)
        if x1 <= x0 or y1 <= y0: continue
        d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(d) < 1e-9: continue
        yy, xx = np.mgrid[y0:y1, x0:x1] + .5; u = ((xx - a[0]) * (c[1] - a[1]) - (yy - a[1]) * (c[0] - a[0])) / d; v = ((b[0] - a[0]) * (yy - a[1]) - (b[1] - a[1]) * (xx - a[0])) / d; e = 1.2 / max(abs(d) ** .5, 1); m = (u > -e) & (v > -e) & (u + v < 1 + e); m &= ~ok[y0:y1, x0:x1] | ((u >= 0) & (v >= 0) & (u + v <= 1)); q = At[t[0]] * (1 - u - v)[..., None] + At[t[1]] * u[..., None] + At[t[2]] * v[..., None]; out[y0:y1, x0:x1][m] = q[m]; ok[y0:y1, x0:x1] |= m
    return out, ok
def face(sk, nu, q, hw, v, brow, hairp): # брови и мягкая линия волос впечатываются в кожу головы
    im = np.asarray(sk).astype('f8') / 255; T = q[(hw[q] > .5).all(1)]; pos, ok = raster(nu * [AW, AH], T, v, 1024, 1024); K = 700; bu, bt = brow[0], quads2tri(brow[3]); lo = bu.min(0) - .02; hi = bu.max(0) + .02; w, h = np.ceil((hi - lo)[:2] * K).astype(int)
    uv, bo = raster((bu[:, :2] - lo[:2]) * K, bt, brow[2], w, h); tx = np.asarray(bleed(brow[-1])).astype('f8') / 255; H, W = tx.shape[:2]; col = tx[np.clip(((1 - uv[..., 1] % 1.0001) * H).astype(int), 0, H - 1), np.clip((uv[..., 0] % 1.0001 * W).astype(int), 0, W - 1)] * bo[..., None]
    al = np.asarray(Image.fromarray((col[..., 3] * 255).astype('u1')).filter(ImageFilter.GaussianBlur(2.2))).astype('f8') / 255; xy = ((pos[..., :2] - lo[:2]) * K).astype(int); m = ok & (xy[..., 0] >= 0) & (xy[..., 1] >= 0) & (xy[..., 0] < w) & (xy[..., 1] < h) & (pos[..., 2] > lo[2] - .25); a = np.zeros(ok.shape); a[m] = np.clip(al[xy[m][:, 1], xy[m][:, 0]] * 1.25, 0, .93); im = im * (1 - a[..., None]) + np.array(brow[-2]) * a[..., None]
    if hairp is not None:
        pt, hc = hairp; d = np.full(ok.shape, 9.); d[ok] = cKDTree(pt).query(pos[ok], workers=2)[0]; a = np.clip(1 - (d - .02) / .17, 0, 1) ** 2 * .8; im = im * (1 - a[..., None]) + hc * a[..., None]
    return Image.fromarray((np.clip(im, 0, 1) * 255).astype('u1'))
def quads2tri(q): return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
def rotv(ax, an, v): ax = ax / np.linalg.norm(ax); return v * np.cos(an) + np.cross(ax, v) * np.sin(an) + np.outer(v @ ax, ax) * (1 - np.cos(an))
def heads(v): return {b['name']: v[b['head']].mean(0) for b in rig}
def curl(H, v, W): # расслабленные пальцы: поворачиваем фаланги, потом сливаем их с кистью
    v = v.copy()
    for s, sg in (('l', 1), ('r', -1)):
        up = np.cross(H[f'index_01_{s}'] - H[f'hand_{s}'], H[f'pinky_01_{s}'] - H[f'hand_{s}']) * sg
        for f, an in (('index', .33), ('middle', .38), ('ring', .42), ('pinky', .45), ('thumb', .12)):
            for j in (3, 2, 1):
                n = f'{f}_0{j}_{s}'; d = H[f'{f}_02_{s}'] - H[f'{f}_01_{s}']; ax = np.cross(up, d); 
                ch = [f'{f}_0{k}_{s}' for k in range(j, 4)]; w = W[:, [RN.index(c) for c in ch]].sum(1); m = w > .001
                v[m] += (rotv(ax, an, v[m] - H[n]) + H[n] - v[m]) * w[m, None]
    return v
def proxy(kind, name, v, V0=None):
    j = json.load(open(f'{D}/{kind}/{name}.json' if kind else f'{D}/{name}.json')); V0 = v if V0 is None else V0; s = [abs(V0[j['scale'][k][0], i] - V0[j['scale'][k][1], i]) / j['scale'][k][2] for i, k in enumerate('xyz')]; f = np.array(j['fit'], 'f8'); a = f[:, :3].astype(int)
    p = sum(v[a[:, k]] * f[:, 3 + k:4 + k] for k in range(3)) + f[:, 6:9] * s; w = sum(W53[a[:, k]] * f[:, 3 + k:4 + k] for k in range(3)); w = np.maximum(w, 0); m = np.array(j['map']); hide = np.zeros(nv, bool); h = j['hide']
    for a0, a1 in zip(h[::2], h[1::2]): hide[a0:a1 + 1] = True
    return p[m], w[m] / np.maximum(w[m].sum(1, keepdims=True), 1e-6), np.array(j['uv']).reshape(-1, 2), np.array(j['quads']).reshape(-1, 4), hide, m
def img(p): return Image.open(p).convert('RGBA')
AW, AH = 2048, 1536
def place(uv, x, y, w, h): return np.stack([(x + uv[:, 0] % 1.0001 * w) / AW, (y + (1 - uv[:, 1] % 1.0001) * h) / AH], 1)
def bleed(im): # заполнить цвет под прозрачным, чтобы на краях волос не было каймы
    a = np.asarray(im).astype('f4'); al = a[..., 3:] / 255; c = a[..., :3] * al; f = lambda x, r: np.asarray(Image.fromarray(np.clip(x, 0, 255).astype('u1')).filter(ImageFilter.GaussianBlur(r))).astype('f4'); C, M = c.copy(), al.copy()
    for r in (2, 8, 30): c2 = f(c, r); m2 = f(al[..., 0] * 255, r)[..., None] / 255; k = 1 - np.minimum(M, 1); C += c2 * k; M += m2 * k
    return Image.fromarray(np.concatenate([np.clip(C / np.maximum(M, .003), 0, 255), a[..., 3:]], 2).astype('u1'), 'RGBA')
def pack_skin(uv, tris, src, head): # острова развёртки видимой кожи -> квадрат 1024
    par = np.arange(len(uv))
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for t in tris:
        a = find(t[0])
        for k in t[1:]: par[find(k)] = a
    used = np.unique(tris); root = np.array([find(i) for i in used]); H, Wd = src.height, src.width; isl = []
    for r in np.unique(root):
        i = used[root == r]; q = uv[i]; isl.append([i, np.floor(np.array([q[:, 0].min() * Wd, (1 - q[:, 1].max()) * H]) - 3).astype(int), np.ceil(np.array([q[:, 0].max() * Wd, (1 - q[:, 1].min()) * H]) + 3).astype(int), 10. if i.min() >= nr else 1.3 if head[i].mean() > .5 and len(i) > 200 else 1])
    big = max((len(e[0]) for e in isl if e[3] > 9), default=0)
    for e in isl: e[3] = 1 if e[3] > 9 and len(e[0]) < big else e[3]; e.append(max(e[2] - e[1]))
    for sc in (1.3, 1.15, 1, .9, .8, .7, .65, .6, .55, .5, .45, .42, .39, .36, .33, .3, .28, .26, .24, .22, .2, .18, .16, .14):
        size = lambda e: [int(k * (min(1.6, 660 / e[4]) if e[3] > 9 else min(1, sc * e[3], 900 / e[4]))) + 1 for k in (e[2] - e[1])]
        L = sorted(isl, key=lambda e: (-(e[3] > 9), -size(e)[1])); sky = np.zeros(1024, int); at = [] # укладка по линии горизонта
        for e in L:
            w, h = size(e)
            if w > 1024: break
            xs = np.arange(0, 1025 - w, 4); ys = np.array([sky[x:x + w].max() for x in xs]); k = int(np.argmin(ys)); x, y = int(xs[k]), int(ys[k])
            if y + h > 1024: break
            sky[x:x + w] = y + h; at.append((x, y, w, h))
        else: break
    assert len(at) == len(L)
    out = Image.new('RGB', (1024, 1024), src.getpixel((Wd // 2, H // 4))[:3]); nu = np.zeros_like(uv)
    for e, (x, y, w, h) in zip(L, at):
        out.paste(src.convert('RGB').crop((*e[1], *e[2])).resize((w, h), 1), (x, y)); q = uv[e[0]]; s = e[2] - e[1]; nu[e[0]] = np.stack([(x + (q[:, 0] * Wd - e[1][0]) / s[0] * w) / AW, (y + ((1 - q[:, 1]) * H - e[1][1]) / s[1] * h) / AH], 1)
    return out, nu, sc
def build(n):
    sex, age, mus, wei, hei, race, skin, cloth, shoes, hair, ht, brow, shirt = P[n]
    v = morph(sex, age, mus, wei, hei, race); v += expr(race, [('mouth-corner-puller', .32), ('eyebrows-left-extern-up', .25), ('eyebrows-right-extern-up', .25)]); H = heads(v); eA = expr(race, [('mouth-open', .8), ('mouth-retraction', .35), ('eyebrows-left-inner-up', .9), ('eyebrows-right-inner-up', .9)]); eB = expr(race, [('eye-left-closure', 1), ('eye-right-closure', 1)]); M = []; mo = lambda kind, name, b: M.append(np.concatenate([proxy(kind, name, v + d, v)[0] - b for d in (eA, eB)], 1)); A = Image.new('RGBA', (AW, AH), (128, 128, 128, 255)); NM = Image.new('RGB', (1024, 1024), (128, 128, 255)); parts = []; hide = np.zeros(nv, bool)
    c = proxy('proxies/clothes', cloth, v); hide |= c[4]; im = img(f'{D}/proxies/clothes/{cloth}.webp').resize((1024, 1024), 1); arr = np.asarray(im).astype('f4') / 255
    if shirt is not None: # перекрасить футболку, надпись и канты — в тон
        r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]; yy, xx = np.mgrid[0:1024, 0:1024] / 1024.; reg = (yy < .425) | ((xx > .72) & (yy > .5))
        if 'suit04' in cloth: reg = (yy < .40) | (xx > .86)
        m = reg * np.clip((b - r) * 5, 0, 1); lum = (.3 * r + .59 * g + .11 * b); og = reg * np.clip((r - b) * 5, 0, 1); k = lum / max(lum[m > .8].mean(), .01); logo = np.zeros_like(k)
        t = np.array(shirt) ** (1 / 2.2); new = np.clip(k[..., None], .55, 1.35) * t; arr = arr.copy(); w = np.clip(m + og, 0, 1)[..., None]; arr[..., :3] = arr[..., :3] * (1 - w) + new * w
        gm = reg & (np.abs(r - b) < .2) & (lum < .8); arr[..., :3] = np.where(gm[..., None], np.clip(k[..., None], .9, 1.1) * t, arr[..., :3])
    if cloth == 'male_casualsuit06': # убрать надпись с белой футболки
        yy = np.mgrid[0:1024, 0:1024][0] / 1024.; mx, mn = arr[..., :3].max(-1), arr[..., :3].min(-1); bad = Image.fromarray((((yy < .43) & ((mx - mn > .05) | (mn < .72))) * 255).astype('u1')).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(2)); w = np.asarray(bad).astype('f4')[..., None] / 255; arr = arr.copy(); arr[..., :3] = arr[..., :3] * (1 - w) + .86 * w
    im = Image.fromarray((np.clip(arr, 0, 1) * 255).astype('u1'), 'RGBA'); im.putalpha(255); A.paste(im, (1024, 0)); parts.append((c[0], c[1], place(c[2], 1024, 0, 1024, 1024), quads2tri(c[3]), 1)); M.append(np.zeros((len(c[0]), 6)))
    f = f'{D}/proxies/clothes/{cloth}_normal.webp'
    if os.path.exists(f): NM = Image.open(f).convert('RGB').resize((1024, 1024), 1)
    if shoes: s = proxy('proxies/clothes', shoes, v); hide |= s[4]; t = img(f'{D}/proxies/clothes/{shoes}.webp').resize((512, 512), 1); t.putalpha(255); A.paste(t, (0, 1024)); parts.append((s[0], s[1], place(s[2], 0, 1024, 512, 512), quads2tri(s[3]), 2)); M.append(np.zeros((len(s[0]), 6)))
    hairp = None
    if hair:
        h = proxy('proxies/hair', hair, v); t = bleed(img(f'{D}/proxies/hair/{hair}.webp').resize((1024, 1024), 1)).resize((512, 512), 1); a = np.asarray(t).astype('f4'); a[..., :3] = np.clip(a[..., :3] * np.array(ht), 0, 255); A.paste(Image.fromarray(a.astype('u1'), 'RGBA'), (512, 1024)); tr = quads2tri(h[3]); parts.append((h[0], h[1], place(h[2], 512, 1024, 512, 512), tr, 3)); M.append(np.zeros((len(h[0]), 6))); rg = np.random.default_rng(n); ar = np.linalg.norm(np.cross(h[0][tr[:, 1]] - h[0][tr[:, 0]], h[0][tr[:, 2]] - h[0][tr[:, 0]]), axis=1); k = rg.choice(len(tr), 60000, p=ar / ar.sum()); w = rg.dirichlet([1, 1, 1], 60000); pt = (h[0][tr[k]] * w[..., None]).sum(1); u = (h[2][tr[k]] * w[..., None]).sum(1); px = a[np.clip(((1 - u[:, 1] % 1.0001) * 512).astype(int), 0, 511), np.clip((u[:, 0] % 1.0001 * 512).astype(int), 0, 511)]; g = px[:, 3] > 110; hairp = (pt[g], np.clip(px[g][:, :3].mean(0) / 255 * .75, 0, 1))
    e = proxy('', 'eye', v); mo('', 'eye', e[0]); ey = np.asarray(img(f"{D}/textures/eye_{['brown', 'grey', 'blue', 'green', 'brownlight'][n % 5 if race == CA else 0]}.png").convert('RGB')).astype('f8') / 255; yy, xx = np.mgrid[0:1024, 0:1024] / 1024.; sh = np.ones((1024, 1024))
    for x0, y0 in ((.29, .71), (.706, .298)): w = np.hypot(xx - x0, yy - y0) < .3; t = np.clip((y0 - yy) / .16, -.6, 1); r = np.hypot(xx - x0, yy - y0); sh = np.where(w, np.where(t > 0, 1 - .62 * np.maximum(t, 0) ** 1.3, 1 + .12 * t) * (1 - .35 * np.clip((r - .13) / .12, 0, 1)), sh) # тень века и краёв глазницы
    ir = np.minimum(np.hypot(xx - .29, yy - .71), np.hypot(xx - .706, yy - .298)) < .118; ey = np.where(ir[..., None], ey * .55 + ey.mean(-1, keepdims=True) * .45 * np.array([1.15, 1, .85]), ey); ey = ey * sh[..., None] * np.where(ir, 1.25, .9)[..., None]; A.paste(Image.fromarray((np.clip(ey, 0, 1) * 255).astype('u1')).resize((256, 256), 1), (1024, 1024)); et = quads2tri(e[3]); et = et[~(np.hypot(e[2][et][..., 0] - .934, e[2][et][..., 1] - .066) < .075).all(1)] # роговица прозрачная — не нужна
    parts.append((e[0], e[1], place(e[2], 1024, 1024, 256, 256), et, 4))
    L = 'eyelashes02' if sex else 'eyelashes01'; b = proxy('proxies/eyelashes', L, v); mo('proxies/eyelashes', L, b[0]); t = bleed(img(f'{D}/proxies/eyelashes/{L}.webp').resize((512, 512), 1)); a = np.asarray(t.filter(ImageFilter.GaussianBlur(1.6))).copy(); a[..., 3] = np.clip(a[..., 3] * (.9 if sex else 1.5) * np.where(np.arange(512)[:, None] > 262, .5, 1), 0, 235); a[..., :3] = (22, 14, 11); A.paste(Image.fromarray(a, 'RGBA'), (1280, 1024)); parts.append((b[0], b[1], place(b[2], 1280, 1024, 512, 512), quads2tri(b[3]), 3))
    b = proxy('proxies/teeth', 'teeth_base', v); mo('proxies/teeth', 'teeth_base', b[0]); t = bleed(img(f'{D}/proxies/teeth/teeth_base.webp')).resize((256, 256), 1); t.putalpha(255); A.paste(t, (1024, 1280)); parts.append((b[0], b[1], place(b[2], 1024, 1280, 256, 256), quads2tri(b[3]), 5))
    br = proxy('proxies/eyebrows', f'eyebrow{brow:03d}', v); bc = {'old': (.42, .39, .36)}.get(skin[:3], (.16, .10, .07) if race == CA else (.05, .035, .03)); br = (*br, bc, img(f'{D}/proxies/eyebrows/eyebrow{brow:03d}.webp').resize((1024, 1024), 1))
    vis = ~hide[RV[QUADS]].all(1); q = quads2tri(QUADS[vis]).astype(int); hw = W53[RV][:, RN.index('head')]; ec = v[RV[q]].mean(1) - e[0].mean(0); fm = (hw[q] > .5).all(1) & (ec[:, 2] > -.42) & (np.abs(ec[:, 0]) < .78) & (ec[:, 1] > -1.35) & (ec[:, 1] < .62) # лицо — отдельным крупным куском
    fu = np.unique(q[fm]); ix = np.arange(len(RV)); ix[fu] = len(RV) + np.arange(len(fu)); q[fm] = ix[q[fm]]; RV2, RUV2, hw = np.concatenate([RV, RV[fu]]), np.concatenate([RUV, RUV[fu]]), np.concatenate([hw, hw[fu]])
    sk, nu, sc = pack_skin(RUV2, q, Image.open(f'{D}/skins/{skin}.jpg'), hw); sk = face(sk, nu, q, hw, v[RV2], br, hairp); A.paste(sk, (0, 0)); used, inv = np.unique(q, return_inverse=True); parts.insert(0, (v[RV2[used]], W53[RV2[used]], nu[used], inv.reshape(-1, 3), 0)); M.insert(0, np.concatenate([eA[RV2[used]], eB[RV2[used]]], 1))
    V, W, U, T, K = [], [], [], [], []; o = 0
    for p, w, u, t, k in parts: V.append(p); W.append(w); U.append(u); T.append(t + o); K.append(np.full(len(p), k)); o += len(p)
    V, W, U, T, K = np.concatenate(V), np.concatenate(W), np.concatenate(U), np.concatenate(T), np.concatenate(K); M = np.concatenate(M) / 10; V = curl(H, V, W); W = W @ RED
    # нормали: общие для совпадающих вершин
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); key = np.round(V * 500).astype(int) * [1, 1, 1]; _, wi = np.unique(np.concatenate([key, K[:, None]], 1), axis=0, return_inverse=True); wi = wi.ravel(); ac = np.zeros((wi.max() + 1, 3)); [np.add.at(ac, wi[T[:, k]], fn) for k in range(3)]; N = ac[wi]; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    y0 = V[:, 1].min(); J = np.array([H[b[0]] for b in BONES]); E = np.array([H[CHILD[b[0]]] if b[0] in CHILD else H['head'] + [0, 1.8, 0] for b in BONES]); off = np.array([0, y0, 0]); V = (V - off) / 10; J = (J - off) / 10; E = (E - off) / 10
    ix = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, ix, 1); w /= w.sum(1, keepdims=True); wq = np.round(w * 255).astype(int); wq[:, 0] += 255 - wq.sum(1)
    A.save(f'{O}/p{n}.webp', quality=84, method=6); NM.save(f'{O}/p{n}_n.webp', quality=82, method=6)
    np.concatenate([V, N, U], 1).astype('f4').tofile(f'{O}/p{n}.v'); np.concatenate([ix, wq, K[:, None]], 1).astype('u1').tofile(f'{O}/p{n}.w'); T.astype('u4').tofile(f'{O}/p{n}.i'); np.clip(np.round(M / [.04, .04, .04, .02, .02, .02] * 127), -127, 127).astype('i1').tofile(f'{O}/p{n}.m')
    json.dump({'J': J.round(4).tolist(), 'E': E.round(4).tolist(), 'h': round(float(V[:, 1].max()), 3), 'f': 1 - sex, 'nv': len(V)}, open(f'{O}/p{n}.json', 'w')); print(n, cloth, 'рост', round(float(V[:, 1].max()), 2), 'вершин', len(V), 'треуг.', len(T), 'кожа x', sc, 'КБ', os.path.getsize(f'{O}/p{n}.webp') // 1024, flush=True)
# ---- анимации: мировой поворот кости относительно исходной позы
def quat(m):
    t = m[0, 0] + m[1, 1] + m[2, 2]
    if t > 0: s = np.sqrt(t + 1) * 2; q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
    else:
        i = int(np.argmax([m[0, 0], m[1, 1], m[2, 2]])); j, k = (i + 1) % 3, (i + 2) % 3; s = np.sqrt(max(1e-9, m[i, i] - m[j, j] - m[k, k] + 1)) * 2; q = [0] * 4; q[i] = s / 4; q[j] = (m[j, i] + m[i, j]) / s; q[k] = (m[k, i] + m[i, k]) / s; q[3] = (m[k, j] - m[j, k]) / s
    return np.array(q)
def mat(q): x, y, z, w = q; return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def anims():
    j = json.load(open(G)); B = open(os.path.join(os.path.dirname(G), j['buffers'][0]['uri']), 'rb').read(); N = j['nodes']; par = {c: i for i, n in enumerate(N) for c in n.get('children', [])}
    def acc(i): a = j['accessors'][i]; b = j['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]; return np.frombuffer(B, 'f4', a['count'] * n, b.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
    sk = j['skins'][0]; ib = acc(sk['inverseBindMatrices']); bind = {N[k]['name']: np.linalg.inv(ib[i].reshape(4, 4).T.astype('f8')) for i, k in enumerate(sk['joints'])}; name = {n.get('name'): i for i, n in enumerate(N)}
    def loc(i, T): n = N[i]; m = np.eye(4); t = T.get(i, {}); m[:3, :3] = mat(np.array(t.get('rotation', n.get('rotation', [0, 0, 0, 1])), 'f8')) * np.array(t.get('scale', n.get('scale', [1, 1, 1]))); m[:3, 3] = t.get('translation', n.get('translation', [0, 0, 0])); return m
    norm = lambda m: m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0)
    SD = []
    for b in BONES:
        c = CHILD.get(b[0]); m = {x[0]: x[2] for x in BONES}; cn = m.get(c) or {'middle_01_l': 'DEF-f_middle.01.L', 'middle_01_r': 'DEF-f_middle.01.R', 'ball_l': 'DEF-toe.L', 'ball_r': 'DEF-toe.R'}.get(c); d = bind[cn][:3, 3] - bind[b[2]][:3, 3] if cn else np.array([0, 1, 0]); SD.append((d / np.linalg.norm(d)).round(4).tolist())
    hip0 = bind['DEF-hips'][:3, 3]; clips = {}; buf = []; want = dict(idle='Idle_Loop', talk='Idle_Talking_Loop', walk='Walk_Loop', walkf='Walk_Formal_Loop', jog='Jog_Fwd_Loop', run='Sprint_Loop', crouch='Crouch_Idle_Loop', sneak='Crouch_Fwd_Loop', hitc='Hit_Chest', hith='Hit_Head', sit='Sitting_Idle_Loop', death='Death01', aim='Pistol_Aim_Neutral', reload='Pistol_Reload')
    for k, an in want.items():
        a = next(x for x in j['animations'] if x['name'] == an); ch = [(c['target']['node'], c['target']['path'], acc(a['samplers'][c['sampler']]['input'])[:, 0], acc(a['samplers'][c['sampler']]['output'])) for c in a['channels']]; dur = max(c[2][-1] for c in ch); nf = max(2, int(round(dur * 30))); fr = []; feet = []
        for f in range(nf):
            t = dur * f / nf; T = {}
            for n, p, ti, va in ch:
                i = min(max(np.searchsorted(ti, t, 'right') - 1, 0), len(ti) - 1); e = min(i + 1, len(ti) - 1); u = 0 if e == i else (t - ti[i]) / (ti[e] - ti[i]); x, y = va[i].astype('f8'), va[e].astype('f8')
                if p == 'rotation': y = -y if x @ y < 0 else y; q = x * (1 - u) + y * u; T.setdefault(n, {})[p] = q / np.linalg.norm(q)
                else: T.setdefault(n, {})[p] = x * (1 - u) + y * u
            memo = {}
            def glob(i):
                if i not in memo: memo[i] = (glob(par[i]) if i in par else np.eye(4)) @ loc(i, T)
                return memo[i]
            row = []
            for b in BONES: q = quat(norm(glob(name[b[2]])) @ norm(bind[b[2]]).T); row += list(q / np.linalg.norm(q))
            h = (glob(name['DEF-hips'])[:3, 3] - hip0) / hip0[1]; fr.append(row + list(h)); feet.append([glob(name[x])[:3, 3] for x in ('DEF-foot.L', 'DEF-foot.R', 'DEF-toe.L', 'DEF-toe.R')])
        F = np.array(feet); dt = dur / nf; vz = -(np.roll(F[:, :, 2], -1, 0) - F[:, :, 2]) / dt; low = F[:, 2:, 1] < F[:, 2:, 1].min() + .03; sp = float(np.median(vz[:, 2:][low])) if low.any() else 0
        clips[k] = {'o': sum(len(x) for x in buf), 'n': nf, 'd': round(float(dur), 4), 'v': round(sp / hip0[1], 3)}; buf.append(np.array(fr, 'f4')); print(k, nf, 'кадров, скорость', round(sp, 2), 'м/с при высоте таза', round(float(hip0[1]), 2))
    a = np.concatenate(buf); q = np.round(np.clip(a, -2, 2) / 2 * 32767).astype('<i2'); q.tofile(O + '/anim.bin'); json.dump({'stride': NB * 4 + 3, 'clips': clips, 'dir': SD, 'bones': [b[0] for b in BONES], 'parent': [b[1] for b in BONES]}, open(O + '/anim.json', 'w')); print('анимации КБ', q.nbytes // 1024)
if not ONLY or 99 in ONLY: anims()
for n in range(len(P)):
    if not ONLY or n in ONLY: build(n)
