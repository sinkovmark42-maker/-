# Атлас дальних деревьев и слой 29 (ветка с листьями) из рендеров сканов Poly Haven. python3 -I tools/trees.py <рендеры> <assets>
import sys, numpy as np
from PIL import Image, ImageFilter
D, O = sys.argv[1], sys.argv[2]
def dil(im, n=24): # цвет за краем листа, чтобы не было тёмной каймы
    a = np.asarray(im).astype(np.float32) / 255; c, m = a[..., :3] * a[..., 3:], a[..., 3:]
    C, M = c.copy(), m.copy()
    for r in (2, 6, 16, 40):
        f = lambda x: np.asarray(Image.fromarray((np.clip(x, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255
        c2, m2 = f(c), f(m[..., 0])[..., None]; k = (1 - M); C += c2 * k; M += m2 * k
    return C / np.maximum(M, 1e-3), m
def grade(c, g): x = np.clip(c, 0, 1) ** 2.2 * np.array(g); return np.clip(x, 0, 1) ** (1 / 2.2)
W = Image.new('RGBA', (2048, 512))
for i, g in enumerate([(2.3, 2.0, 1.5), (2.3, 2.0, 1.5), (1.9, 2.1, 2.2), (1.9, 2.1, 2.2)]):
    c, m = dil(Image.open(f'{D}/t{i}.png').convert('RGBA')); c = grade(c, g)
    im = Image.fromarray((np.concatenate([c, m], 2) * 255).astype(np.uint8), 'RGBA'); r, gg, b, a = im.split(); im = Image.merge('RGBA', [x.resize((512, 512), 1) for x in (r, gg, b, a)]); W.paste(im, (i * 512, 0))
W.save(O + '/trees.webp', quality=86, method=6)
l = Image.open(f'{D}/l0.png').convert('RGBA'); C = Image.new('RGBA', (1024, 1024))
for rot, k, dx, dy, sc in [(200, .5, 60, 40, .8), (95, .6, -80, -30, .85), (300, .75, 40, 90, .8), (150, .85, 0, -80, .75), (0, 1, 0, 0, 1)]:
    t = l.rotate(rot, 3); w = int(1024 * sc); t = t.resize((w, w), 1); a = np.asarray(t).astype(np.float32); a[..., :3] *= k; t = Image.fromarray(a.astype(np.uint8), 'RGBA'); C.alpha_composite(t, (max(0, min(1024 - w, (1024 - w) // 2 + dx)), max(0, min(1024 - w, (1024 - w) // 2 + dy))))
c, m = dil(C); c = grade(c, (2.6, 2.2, 1.5)); print('покрытие', m.mean()); Image.fromarray((c * 255).astype(np.uint8)).save(O + '/tex/29_c.webp', quality=82, method=6)
Sh = Image.new('L', (2048, 1536), 128); Sh.paste(170, (0, 1024, 512, 1536)); Sh.paste(Image.fromarray((m[..., 0] * 255).astype(np.uint8)).resize((512, 512), 1), (512, 1024)); Sh.save(O + '/tex/29_n.webp', quality=80, method=6)
