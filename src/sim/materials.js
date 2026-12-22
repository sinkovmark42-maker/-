import { L } from '../shared/util.js';
// tough — Дж/м³: радиус разрушения R = ∛(E/tough), одна формула для ракеты, кувалды, шара и падения
// vBreak — скорость соударения, ниже которой материал не страдает
// sigma — минимальная прочность на сжатие, Па (игровая)
// keep — во сколько раз крепче осколок целого элемента; arch — разгрузка свода (тангенс угла)
// span/hang — какой вылет/подвес (м) материал держит без опоры; sf — запас прочности сверх рабочей нагрузки
export const MATS = {
  concrete: { id: 0, E: 1, T: 1.9, C: 13, S: 2.6, jt: .6, sigma: 0.42e6, dens: 2400, tough: 30000, vBreak: 3.4, span: 6.8, hang: 6, sf: 1.8, keep: 1.1, arch: 0.38, inner: 17, far: 2.2, rough: 0.16, fric: 0.8, raw: L.CONCRETE_RAW, pulv: 0.35, dust: 1.0, brickie: 0 },
  brick:    { id: 1, E: .45, T: .32, C: 4.5, S: .5, jt: .7, sigma: 0.5e6, dens: 1850, tough: 20000, vBreak: 3.0, span: 2.8, hang: 1.1, sf: 2.3, inner: 24, far: 1.7, rough: 0.2, fric: 0.8, raw: L.BRICK_RAW, pulv: 0.55, dust: 1.1, brickie: 1 },
  plaster:  { id: 2, E: .2, T: .3, C: 1.6, S: .35, jt: .5, sigma: 0.12e6, dens: 900, tough: 9000, vBreak: 2.4, span: 2.8, hang: 1.8, sf: 2.4, inner: 14, far: 1.6, rough: 0.1, fric: 0.7, raw: L.PLASTER, pulv: 0.7, dust: 1.3, brickie: 0 },
  glass:    { id: 3, E: .6, T: 6, C: 30, S: 6, jt: .3, sigma: 2e6, dens: 2500, tough: 500, vBreak: 0.9, span: 9, hang: 9, sf: 6, inner: 9, far: 0.8, rough: 0, fric: 0.35, raw: L.GLASS, pulv: 0.8, dust: 0, brickie: 0 },
  wood:     { id: 4, E: .4, T: 5, C: 9, S: 2.4, jt: .35, sigma: 0.5e6, dens: 560, tough: 13000, vBreak: 4.2, span: 5.5, hang: 4, sf: 3.2, inner: 17, far: 2.4, rough: 0.05, fric: 0.6, raw: L.WOOD_RAW, pulv: 0.22, dust: 0.35, brickie: 0 },
  metal:    { id: 5, E: 2, T: 60, C: 90, S: 40, jt: .5, sigma: 9e6, dens: 1500, tough: 4e5, vBreak: 30, span: 9, hang: 9, sf: 6, inner: 3, far: 5, rough: 0, fric: 0.5, raw: L.METAL, pulv: 0, dust: 0, brickie: 0, whole: true },
  paving:   { id: 6, E: 1, T: 9, C: 30, S: 9, jt: .5, sigma: 9e6, dens: 2300, tough: 26000, vBreak: 5, span: 99, hang: 99, sf: 99, inner: 12, far: 2, rough: 0.15, fric: 0.9, raw: L.CONCRETE_RAW, pulv: 0.3, dust: 0.8, brickie: 0 },
  shingle:  { id: 7, E: .3, T: 3, C: 6, S: 1.6, jt: .4, sigma: 1e6, dens: 700, tough: 11000, vBreak: 3, span: 5, hang: 3, sf: 3, inner: 16, far: 1.8, rough: 0.08, fric: 0.7, raw: L.WOOD_RAW, pulv: 0.3, dust: 0.5, brickie: 0 },
  leaves:   { id: 8, E: .3, T: 9, C: 9, S: 9, jt: 1, sigma: 9e6, dens: 14, tough: 4e5, vBreak: 99, span: 9, hang: 9, sf: 6, inner: 3, far: 5, rough: 0, fric: 0.9, raw: L.BARK, pulv: 0, dust: 0, brickie: 0, whole: true },
};
