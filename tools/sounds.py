# Собирает записанные звуки (CC0) в assets/sounds.bin: подрезает тишину, выравнивает громкость, жмёт в mp3.
# python3 -I tools/sounds.py <папка вырезок> <opengameart-sound-effect-N без номера> <Melon> <assets>
import sys, json, subprocess, glob
import numpy as np
G, Z, L, O = sys.argv[1:5]; SR = 44100
def z(n, pat): r = sorted(glob.glob(f'{Z}{n}/{pat}', recursive=True)); assert r, pat; return r[0]
seg = lambda p, k: [f'{G}/{p}_{i:02d}.wav' for i in k]
Y = lambda *k: [z(11, f'male-gruntyelling-sounds/**/{i}.wav') for i in k]
SS = lambda *k: [z(12, f'15-vocal-male*/**/slightscream-{i:02d}.flac') for i in k]
# имя: (файлы, предел длины, громкость голоса дБ, срез низа Гц)
SETS = {
 'screamF': (seg('fscr', range(3)) + seg('fwsc', [0]), 1.7, -13, 120),
 'screamM': (Y('3yell14', '3yell15', '3yell13', '3yell10', 'yell10', 'yell11'), 1.7, -13, 80),
 'painF': (seg('fhurt', [0, 1, 2, 4, 6]), 1., -14, 110), 'painM': (SS(1, 3, 6, 8, 10, 14) + seg('mgr', [2, 15]), 1., -14, 70),
 'dieF': (seg('fhurt', [3, 5, 6]), 1.4, -15, 110), 'dieM': (seg('mgr', [0, 3, 5, 7, 9, 11, 13]) + [z(10, f'hurt-death*/**/{i}.mp3') for i in (2, 7)], 1.9, -15, 60),
 'pleadF': (seg('fno', range(5)), 1., -15, 110),
 'hit': ([f'{L}/{n}.wav' for n in ('Slap the Melon 2', 'Slap the Melon 3', 'Hammer Strike')] + [z(12, f'40-wet*/**/wet_towel_on_body-{i}.flac') for i in (14, 18, 20)], .5, -13, 40),
 'cut': ([z(8, f'fleshy*/**/Wet Break {i}.wav') for i in (1, 2, 4, 7, 9)], .6, -13, 50), 'rip': ([f'{L}/Rip and Tear {i}.wav' for i in (1, 2)], .7, -14, 50),
 'shot': (seg('cz', [0, 1]), 1.5, None, 30),
}
def load(f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, 'f4').astype('f8')
out = b''; ix = {}
for name, (files, mx, db, hp) in SETS.items():
    ix[name] = []
    for f in files:
        x = load(f); X = np.fft.rfft(x); fr = np.fft.rfftfreq(len(x), 1 / SR); x = np.fft.irfft(X * (1 / np.sqrt(1 + (hp / np.maximum(fr, 1)) ** 8)), len(x)); w = 256; n = len(x) // w; e = np.sqrt((x[:n * w].reshape(n, w) ** 2).mean(1)); e0 = np.convolve(e, np.ones(3) / 3, 'same'); hot = np.nonzero(e0 > e0.max() * .06)[0]
        a = max(0, hot[0] * w - 300); b = min(len(x), (hot[-1] + 3) * w, a + int(mx * SR)); x = x[a:b].copy(); k = 120; x[:k] *= np.linspace(0, 1, k); k = min(len(x) // 3, int(.16 * SR) if b - a >= mx * SR - 10 else 1800); x[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
        if db is not None: r = np.sqrt((x[:len(x) // w * w].reshape(-1, w) ** 2).mean(1)); loud = np.sqrt((np.sort(r)[-max(4, len(r) // 3):] ** 2).mean()); x *= 10 ** (db / 20) / loud; x = np.where(np.abs(x) > .7, np.sign(x) * (.7 + .27 * np.tanh((np.abs(x) - .7) / .27)), x)
        else: x *= .97 / np.abs(x).max()
        m = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '96k', '-f', 'mp3', '-'], input=x.astype('f4').tobytes(), capture_output=True, check=True).stdout
        ix[name].append([len(out), len(m), round(len(x) / SR, 2)]); out += m
    print(name, [q[2] for q in ix[name]])
open(O + '/sounds.bin', 'wb').write(out); json.dump(ix, open(O + '/sounds.json', 'w')); print(len(out) // 1024, 'КБ')
