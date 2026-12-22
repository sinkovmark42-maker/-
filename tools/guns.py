# Пистолет и мачете из сканов Poly Haven (CC0) -> assets/guns.bin/json + текстуры. python3 -I tools/guns.py <polyhaven-models-weapons> <assets>
import sys, json, numpy as np
from PIL import Image
S, O = sys.argv[1:3]; out = b''; meta = {}
for name, nodes in (('service_pistol', {'body': ['service_pistol_pistol_a', 'service_pistol_trigger_a', 'service_pistol_hammer_a'], 'slide': ['service_pistol_slide_a']}), ('machete', {'body': ['machete']})):
    d = f'{S}/{name}/1k/'; j = json.load(open(d + name + '_1k.gltf')); B = open(d + j['buffers'][0]['uri'], 'rb').read(); T = {5126: ('f4', 4), 5123: ('u2', 2), 5125: ('u4', 4)}
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t, s = T[a['componentType']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]; return np.frombuffer(B, t, a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
    m = meta[name] = {}
    for part, L in nodes.items():
        V, I, o = [], [], 0
        for n in j['nodes']:
            if n['name'] in L:
                for p in j['meshes'][n['mesh']]['primitives']: a = p['attributes']; P = acc(a['POSITION']) + np.array(n.get('translation', [0, 0, 0]), 'f4'); V.append(np.concatenate([P, acc(a['NORMAL']), acc(a['TEXCOORD_0'])], 1)); I.append(acc(p['indices']).ravel().astype('u4') + o); o += len(P)
        V, I = np.concatenate(V).astype('f4'), np.concatenate(I).astype('u2'); m[part] = {'v': len(out), 'nv': len(V)}; out += V.tobytes(); m[part].update(i=len(out), ni=len(I)); out += I.tobytes(); out += b'\0' * (-len(out) % 4)
        m[part]['box'] = [V[:, :3].min(0).round(4).tolist(), V[:, :3].max(0).round(4).tolist()]
    for s, k in (('diff', 'c'), ('nor_gl', 'n'), ('arm', 'm')): Image.open(f'{d}textures/{name}_{s}_1k.jpg').convert('RGB').save(f'{O}/{name}_{k}.webp', quality=88, method=6)
open(O + '/guns.bin', 'wb').write(out); json.dump(meta, open(O + '/guns.json', 'w')); print(len(out) // 1024, 'КБ', json.dumps(meta))
