# Добавляет в assets/sounds.bin записи выстрелов из Free Firearm Sound Library (CC0).
# python3 -I tools/guns_snd.py <папка с Prepared_SFX_*.wav> <assets>
import sys, json, subprocess
import numpy as np
D, O = sys.argv[1:3]; SR = 44100
SETS = { # имя: [(запись, секунда)], длина, перегруз (плотность)
 'pistol': ([('1911_A_42P', .94), ('1911_A_42P', 5.), ('Walther_PPQ_X_39P', 1.41), ('Walther_PPQ_X_39P', 6.44), ('Walther_PPQ_X_39P', 10.66)], 1.15, 1.7),
 'rifle': ([('AK-47_C_28P', .61), ('AK-47_C_28P', 3.25), ('AK-47_C_28P', 6.02), ('AK-47_C_28P', 9.15)], 1.0, 1.9),
 'rifleFar': ([('AK-47_C_31P', .35), ('AK-47_C_31P', 4.42)], 1.7, 1.5),
 'shotgun': ([('Model_12_K_22P', .84), ('Model_12_K_22P', 7.45), ('Mossberg_N_30P', 1.7), ('Mossberg_N_30P', 4.96), ('Nova_O_21P', .43)], 1.5, 2.2),
}
ix = json.load(open(O + '/sounds.json')); old = open(O + '/sounds.bin', 'rb').read(); out = b''; new = {}
for k, L in ix.items(): # прежние записи без выстрелов
    if k in SETS or k == 'shot': continue
    new[k] = []
    for o, n, s in L: new[k].append([len(out), n, s]); out += old[o:o + n]
for name, (L, dur, drive) in SETS.items():
    new[name] = []
    for f, t in L:
        x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(max(0, t - .15)), '-t', str(dur + .4), '-i', f'{D}/Prepared_SFX_{f}.wav', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, 'f4').astype('f8')
        p = np.abs(x).max(); a = int(np.nonzero(np.abs(x) > p * .12)[0][0]); x = x[max(0, a - 40):a + int(dur * SR)].copy(); x /= p
        r = np.maximum.accumulate(np.abs(x)[::-1])[::-1] * 0 + np.abs(x); c = np.exp(-1 / (SR * .018)); v = 0.; env = np.empty(len(r)) # огибающая: мгновенная атака, спад 18 мс
        for i, q in enumerate(r): v = q if q > v * c else v * c; env[i] = v
        x = x / (env + .012) ** .5; x /= np.abs(x).max(); x = np.tanh(x * drive) / np.tanh(drive) # хвост выстрела слышен, а не только щелчок
        X = np.fft.rfft(x); fr = np.fft.rfftfreq(len(x), 1 / SR); X *= 1 / np.sqrt(1 + (32 / np.maximum(fr, 1)) ** 6) * (1 + .55 * np.exp(-((fr - 95) / 70) ** 2)); x = np.fft.irfft(X, len(x)); n = len(x); k = int(n * .45); x[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2; x[:20] *= np.linspace(0, 1, 20); x *= .97 / np.abs(x).max()
        m = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '128k', '-f', 'mp3', '-'], input=x.astype('f4').tobytes(), capture_output=True, check=True).stdout
        new[name].append([len(out), len(m), round(n / SR, 2)]); out += m; e = np.abs(x); print(name, f, t, 'пик на', round(float(e.argmax()) / SR * 1000, 1), 'мс, спад до -20 дБ', round(float(np.nonzero(e > .1)[0][-1]) / SR, 2), 'с')
open(O + '/sounds.bin', 'wb').write(out); json.dump(new, open(O + '/sounds.json', 'w')); print(len(out) // 1024, 'КБ')
