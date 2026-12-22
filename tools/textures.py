# Собирает фототекстуры Poly Haven (CC0) в assets/tex: NN_c.webp — цвет, NN_n.webp — лист серых полутонов:
# верх: nx | ny (по 1024), низ: шероховатость | высота (по 512, справа пусто).
# запуск: python3 -I tools/textures.py <папка с клонами polyhaven-textures-*> <куда>
import sys, glob, os
import numpy as np
from PIL import Image
SRC, OUT = sys.argv[1], sys.argv[2]
# слой: имя, насыщенность (0 — серый), целевая средняя яркость (линейная) или None, поворот на 90°, оттенок, сжатие контраста
M = {
 0: ('concrete_wall_007', .35, .30, 0, None, 1), 1: ('concrete_debris', .8, .30, 0, None, 1),
 2: ('brick_wall_09', 1.1, .225, 0, (1.14, .95, .86), 1.1), 3: ('rubble', 0, .20, 0, (1.55, .78, .55), 1),
 4: ('painted_plaster_wall', 0, .72, 0, None, 1.2), 5: ('blue_painted_planks', .25, .60, 0, (.98, 1, 1.02), .8),
 6: ('oak_veneer_01', .9, .34, 1, None, 1.15), 7: ('herringbone_parquet', .95, .20, 0, None, 1),
 8: ('clay_roof_tiles_02', .72, .11, 0, None, 1), 9: ('interior_tiles', .7, .50, 0, None, 1),
 10: ('concrete_pavers', .45, .24, 0, None, 1), 11: ('asphalt_04', .15, .085, 0, None, 1.25),
 13: ('bitumen', .4, .035, 0, None, 1), 14: ('leafy_grass', 1.0, .105, 0, (.86, 1.12, .62), 1.1),
 15: ('brown_mud_dry', .85, .095, 0, None, 1), 18: ('bark_brown_02', .7, .12, 0, None, 1),
 19: ('cotton_jersey', 0, .72, 0, None, 1), 20: ('white_stucco_02', .2, .70, 0, None, 1.2),
 21: ('rounded_square_tiled_wall', .35, .58, 0, None, 1), 22: ('corrugated_iron', .1, .62, 0, None, 1),
 23: ('red_brick', .9, .17, 0, None, 1), 24: ('laminate_floor_02', .9, .30, 0, None, 1),
 25: ('asphalt_02', .2, .06, 0, None, 1), 26: ('dirty_carpet', .0, .06, 0, (.85, .95, 1.2), 1),
 27: ('grey_plaster_02', .6, .32, 0, None, 1), 28: ('grey_tiles', .25, .27, 0, None, 1.1),
}
def find(n, m):
    f = glob.glob(f'{SRC}/*/{n}/1k/{n}_{m}_1k.jpg'); return Image.open(f[0]) if f else None
tot = 0; only = set(map(int, sys.argv[3:]))
for l, (n, sat, mean, rot, tint, con) in M.items():
    if only and l not in only: continue
    d = np.asarray(find(n, 'diff').convert('RGB').resize((1024, 1024), 3)).astype(np.float32) / 255
    arm = np.asarray(find(n, 'arm').convert('RGB').resize((1024, 1024), 3)).astype(np.float32) / 255
    nr = np.asarray(find(n, 'nor_gl').convert('RGB').resize((1024, 1024), 3)).astype(np.float32) / 255
    h = find(n, 'disp'); h = np.asarray(h.convert('L').resize((1024, 1024), 3)).astype(np.float32) / 255 if h else d.mean(2)
    a = d ** 2.2; g = a @ np.array([.2126, .7152, .0722], np.float32); g = g[..., None]; a = g + (a - g) * sat
    if tint: a = a * np.array(tint, np.float32)
    if mean: m = g.mean(); a = np.maximum(a, 0) / m; a = np.maximum(a, 1e-4) ** con; a = a / a.mean() * mean
    a *= (.55 + .45 * arm[..., :1])
    if a.max() > 1: a = np.where(a > .8, .8 + .2 * np.tanh((a - .8) / .2), a)
    c = np.clip(a, 0, 1) ** (1 / 2.2)
    lo, hi = np.percentile(h, 1), np.percentile(h, 99); h = np.clip((h - lo) / max(hi - lo, 1e-3), 0, 1)
    nx, ny, ro = nr[..., 0], nr[..., 1], arm[..., 1]
    if rot: c, h, ro = np.rot90(c), np.rot90(h), np.rot90(ro); nx, ny = np.rot90(1 - ny), np.rot90(nx)
    I = lambda x: Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype(np.uint8))
    I(c).save(f'{OUT}/{l:02d}_c.webp', quality=80, method=6)
    S = Image.new('L', (2048, 1536), 128); S.paste(I(nx), (0, 0)); S.paste(I(ny), (1024, 0)); S.paste(I(ro).resize((512, 512), 1), (0, 1024)); S.paste(I(h).resize((512, 512), 1), (512, 1024))
    S.save(f'{OUT}/{l:02d}_n.webp', quality=74, method=6)
    s = [os.path.getsize(f'{OUT}/{l:02d}_{k}.webp') // 1024 for k in 'cn']; tot += sum(s); print(l, n, s, flush=True)
print('всего', tot, 'КБ')
