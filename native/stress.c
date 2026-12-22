// Ядро расчёта напряжений: сопряжённые градиенты на 6 степенях свободы, SIMD.
// Сборка: clang --target=wasm32 -O3 -msimd128 -ffast-math -fno-builtin-memset -nostdlib -Wl,--no-entry -Wl,--import-memory -Wl,--export=__heap_base -Wl,--export-dynamic -Wl,-z,stack-size=16384 -o native/stress.wasm native/stress.c
// Затем base64 от stress.wasm кладётся в src/sim/stress.wasm.js.
#include <wasm_simd128.h>
#define EX __attribute__((visibility("default")))
typedef v128_t V; typedef float f; typedef unsigned u;
static u N, G, M; static f *X, *F, *R, *Z, *P, *Q, *D, *B, *S, *O; static int *I; static double RZ, FF; static int fresh;
#define L(p) wasm_v128_load(p)
#define ST(p, v) wasm_v128_store(p, v)
#define ADD wasm_f32x4_add
#define SUB wasm_f32x4_sub
#define MUL wasm_f32x4_mul
#define SP(v, i) wasm_i32x4_shuffle(v, v, i, i, i, i)
static inline V cross(V a, V b) { V a1 = wasm_i32x4_shuffle(a, a, 1, 2, 0, 3), b1 = wasm_i32x4_shuffle(b, b, 1, 2, 0, 3); V c = SUB(MUL(a, b1), MUL(a1, b)); return wasm_i32x4_shuffle(c, c, 1, 2, 0, 3); }
static inline double hs(V v) { v128_t d = wasm_f64x2_add(wasm_f64x2_promote_low_f32x4(v), wasm_f64x2_promote_low_f32x4(wasm_i32x4_shuffle(v, v, 2, 3, 0, 1))); return wasm_f64x2_extract_lane(d, 0) + wasm_f64x2_extract_lane(d, 1); }
static inline f dot3(const f *a, V b) { V m = MUL(L(a), b); return wasm_f32x4_extract_lane(m, 0) + wasm_f32x4_extract_lane(m, 1) + wasm_f32x4_extract_lane(m, 2); }
extern void *memset(void *, int, unsigned long);
void *memset(void *p, int c, unsigned long n) { unsigned char *q = p; while (n--) *q++ = c; return p; }

// раскладка памяти; возвращает конец, адреса читаются через ptr(i)
static u A[12];
EX u layout(u base, u n, u g, u m) {
  N = n; G = g; M = m; u o = (base + 15) & ~15u; f **v[] = {&X, &F, &R, &Z, &P, &Q};
  for (int i = 0; i < 6; i++) { *v[i] = (f *)o; A[i] = o; o += n * 32; } D = (f *)o; A[6] = o; o += n * 192; B = (f *)o; A[7] = o; o += m * 128; S = (f *)o; A[8] = o; o += m * 16; O = (f *)o; A[9] = o; o += m * 8; o = (o + 15) & ~15u; I = (int *)o; A[10] = o; o += m * 8; return o;
}
EX u ptr(int i) { return A[i]; }
// один экземпляр обслуживает все здания: состояние решателя сохраняется снаружи
EX double getRZ(void) { return RZ; }
EX double getFF(void) { return FF; }
EX int getFresh(void) { return fresh; }
EX void restore(double r, double f2, int k) { RZ = r; FF = f2; fresh = k; }
static void mul(const f *x, f *y) {
  memset(y, 0, N * 32);
  for (u m = 0; m < M; m++) {
    const f *b = B + m * 32; const u i = I[m * 2] * 8, j = I[m * 2 + 1] * 8; V ra = L(b), rb = L(b + 4), ta = L(x + i + 4), tb = L(x + j + 4);
    V d = MUL(SP(ra, 3), ADD(SUB(L(x + i), L(x + j)), SUB(cross(ta, ra), cross(tb, rb)))), t = SUB(ta, tb);
    V w = ADD(ADD(MUL(L(b + 8), SP(t, 0)), MUL(L(b + 12), SP(t, 1))), MUL(L(b + 16), SP(t, 2)));
    ST(y + i, ADD(L(y + i), d)); ST(y + i + 4, ADD(L(y + i + 4), ADD(cross(ra, d), w))); ST(y + j, SUB(L(y + j), d)); ST(y + j + 4, SUB(L(y + j + 4), ADD(cross(rb, d), w)));
  }
}
static inline f sq(f x) { return __builtin_sqrtf(x); }
static void inv6(double *m) {
  static double l[36], v[36]; for (int i = 0; i < 36; i++) l[i] = v[i] = 0;
  for (int i = 0; i < 6; i++) for (int j = 0; j <= i; j++) { double s = m[i * 6 + j]; for (int k = 0; k < j; k++) s -= l[i * 6 + k] * l[j * 6 + k]; if (i == j) l[i * 7] = __builtin_sqrt(s > 1e-9 ? s : 1e-9); else l[i * 6 + j] = s / l[j * 7]; }
  for (int c = 0; c < 6; c++) for (int i = c; i < 6; i++) { double s = i == c; for (int k = c; k < i; k++) s -= l[i * 6 + k] * v[k * 6 + c]; v[i * 6 + c] = s / l[i * 7]; }
  for (int i = 0; i < 6; i++) for (int j = 0; j < 6; j++) { double s = 0; for (int k = i > j ? i : j; k < 6; k++) s += v[k * 6 + i] * v[k * 6 + j]; m[i * 6 + j] = s; }
}
EX void setup(void) { // блоки предобуславливателя и начальная невязка
  static double T[36]; memset(D, 0, N * 192);
  // накапливаем 6x6 (по столбцам, 8 чисел на столбец) в одинарной точности
  for (u m = 0; m < M; m++) { const f *b = B + m * 32; const f K = b[3];
    for (int e = 0; e < 2; e++) { f *d = D + I[m * 2 + e] * 48; const f x = b[e * 4], y = b[e * 4 + 1], z = b[e * 4 + 2];
#define E_(r, c) d[(c) * 8 + (r) + ((r) > 2 ? 1 : 0)]
      E_(0, 0) += K; E_(1, 1) += K; E_(2, 2) += K; E_(3, 1) -= K * z; E_(3, 2) += K * y; E_(4, 0) += K * z; E_(4, 2) -= K * x; E_(5, 0) -= K * y; E_(5, 1) += K * x;
      E_(3, 3) += K * (y * y + z * z) + b[8]; E_(4, 3) += -K * x * y + b[9]; E_(4, 4) += K * (x * x + z * z) + b[13]; E_(5, 3) += -K * x * z + b[10]; E_(5, 4) += -K * y * z + b[14]; E_(5, 5) += K * (x * x + y * y) + b[18]; } }
  for (u i = G; i < N; i++) { f *d = D + i * 48; for (int r = 0; r < 6; r++) for (int c = 0; c <= r; c++) T[r * 6 + c] = E_(r, c); for (int r = 0; r < 6; r++) T[r * 7] *= 1.000001; inv6(T); for (int c = 0; c < 8 * 6; c++) d[c] = 0; for (int r = 0; r < 6; r++) for (int c = 0; c < 6; c++) E_(r, c) = T[r * 6 + c]; }
  mul(X, Q); FF = 0; memset(R, 0, N * 32); memset(P, 0, N * 32); for (u i = G * 8; i < N * 8; i += 4) { V a = L(F + i); ST(R + i, SUB(a, L(Q + i))); FF += hs(MUL(a, a)); } fresh = 1;
}
EX f iterate(int n, f tol) {
  double res = 1; if (N <= G) return 0;
  for (int t = 0; t < n; t++) {
    double rz = 0, rr = 0;
    for (u i = G; i < N; i++) { const f *d = D + i * 48; f *r = R + i * 8, *z = Z + i * 8; V a = L(r), b = L(r + 4), l = MUL(L(d), SP(a, 0)), h = MUL(L(d + 4), SP(a, 0));
#define C_(c, v, k) l = ADD(l, MUL(L(d + c * 8), SP(v, k))); h = ADD(h, MUL(L(d + c * 8 + 4), SP(v, k)));
      C_(1, a, 1) C_(2, a, 2) C_(3, b, 0) C_(4, b, 1) C_(5, b, 2) ST(z, l); ST(z + 4, h); rz += hs(ADD(MUL(l, a), MUL(h, b))); rr += hs(MUL(a, a)); }
    res = __builtin_sqrt(rr / (FF > 0 ? FF : 1)); if (res < tol) return res;
    V be = wasm_f32x4_splat(fresh ? 0 : (f)(rz / RZ)); fresh = 0; RZ = rz; for (u i = G * 8; i < N * 8; i += 4) ST(P + i, ADD(L(Z + i), MUL(be, L(P + i))));
    mul(P, Q); double pq = 0; for (u i = G * 8; i < N * 8; i += 4) pq += hs(MUL(L(P + i), L(Q + i))); if (!(pq > 0)) { fresh = 1; return res; }
    V al = wasm_f32x4_splat((f)(rz / pq)); for (u i = G * 8; i < N * 8; i += 4) { ST(X + i, ADD(L(X + i), MUL(al, L(P + i)))); ST(R + i, SUB(L(R + i), MUL(al, L(Q + i)))); }
  }
  return res;
}
// перегрузка каждой связи: O[2m] — отношение к прочности, O[2m+1] — вид (1 сжатие, 2 растяжение, 3 сдвиг)
EX f evaluate(void) {
  f mx = 0;
  for (u m = 0; m < M; m++) { const f *b = B + m * 32, *s = S + m * 4; const u i = I[m * 2] * 8, j = I[m * 2 + 1] * 8; V ra = L(b), rb = L(b + 4), ta = L(X + i + 4), tb = L(X + j + 4), d = ADD(SUB(L(X + i), L(X + j)), SUB(cross(ta, ra), cross(tb, rb))), t = SUB(ta, tb);
    const f k = b[23], nn = dot3(b + 20, d), bd = (__builtin_fabsf(dot3(b + 24, t)) * b[27] + __builtin_fabsf(dot3(b + 28, t)) * b[31]) * k * .75f, sn = nn * k; V q = SUB(d, MUL(L(b + 20), wasm_f32x4_splat(nn))); q = MUL(q, q); const f sh = sq(wasm_f32x4_extract_lane(q, 0) + wasm_f32x4_extract_lane(q, 1) + wasm_f32x4_extract_lane(q, 2)) * k;
    const f rt = (bd - sn) * s[0], rc = (sn + bd) * s[1], rs = sh / (s[2] + (sn > 0 ? .6f * sn : 0)); f r = rc, w = 1; if (rt > r) { r = rt; w = 2; } if (rs > r) { r = rs; w = 3; } O[m * 2] = r; O[m * 2 + 1] = w; if (r > mx) mx = r; }
  return mx;
}
