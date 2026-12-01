"""Independent review arithmetic for package c_dm_ct (ctphysics, ctdosimetry).
Recomputes every number in the questions and lessons; prints value, package value and a flag.
Reads nothing and writes nothing. Run: py -3 tools/rv_c_dm_ct.py"""
import math

bad = 0
def chk(label, got, want, tol=0.01):
    global bad
    ok = abs(got - want) <= tol * max(1.0, abs(want))
    if not ok:
        bad += 1
    print(('ok   ' if ok else 'DIFF ') + label + ': computed %.5g, package %.5g' % (got, want))

f32 = lambda d: 3.704369 * math.exp(-0.03671937 * d)   # AAPM Report 204 eq A-1, 32 cm (confirmed in Report 220 appendix)
f16 = lambda d: 1.874799 * math.exp(-0.03871313 * d)   # 16 cm

# ---- multiple choice
chk('dct-009 (10/8)^2', (10 / 8) ** 2, 1.56)
chk('dct-009 sigma at 2x mAs', 10 / math.sqrt(2), 7.1)
chk('dct-010 T/2 ms', 350 / 2, 175); chk('dct-010 T/3', 350 / 3, 117); chk('dct-010 T/4', 350 / 4, 87.5)
chk('dct-011 new CTDIvol', 20 * 0.8 / 1.2, 13.3); chk('dct-011 20/1.2', 20 / 1.2, 16.7); chk('dct-011 inverse', 20 * 1.2 / 0.8, 30)
chk('dct-016 SSDE neonate 12 cm', 3.0 * f32(12), 7.1, 0.03); chk('dct-016 f32(12)', f32(12), 2.38)
chk('dct-020 SSDE', 12 * 1.32, 15.8); chk('dct-020 /f', 12 / 1.32, 9.1); chk('dct-020 f32(21)', f32(21), 1.71); chk('dct-020 wrong row', 12 * f32(21), 20, 0.03)
chk('dct-020 f32(28)', f32(28), 1.32)
for k, v in [(0.014, 9.1), (0.0021, 1.4), (0.015, 9.8), (0.039, 25)]:
    chk('dct-021 E k=%g' % k, k * 650, v, 0.03)   # 1.365 is quoted as 1.4
chk('dct-022 DLP', 4.0 * 30, 120)
for k, v in [(0.018, 2.2), (0.0018, 0.22), (0.014, 1.7), (0.039, 4.7)]:
    chk('dct-022 E k=%g' % k, k * 120, v, 0.03)
chk('dct-022 adult low by', 1 - 0.014 / 0.018, 0.22, 0.02)

# ---- worked problems
chk('p01 (a)', 8 * math.sqrt(5 / 1.25), 16); chk('p01 (b)', 200 * 4, 800); chk('p01 (c)', 200 * (16 / 12) ** 2, 356, 0.003)
chk('p01 averaging', 16 / math.sqrt(4), 8)
rr = 60 / 75
chk('p02 RR', rr * 1000, 800); chk('p02 single %', 0.14 / rr * 100, 17.5); chk('p02 dual %', 0.07 / rr * 100, 8.75)
chk('p02 blur 1', 50 * 0.14, 7.0); chk('p02 blur 2', 50 * 0.07, 3.5); chk('p02 ratio 1', 7 / 3, 2.3, 0.02); chk('p02 ratio 2', 3.5 / 3, 1.2, 0.03)
chk('p02 CTDIvol', 25 / 0.2, 125)
co = 6000 / 60
chk('p03 (a) C', 300 * 3 / co, 9.0); chk('p03 (a) HU', 300 * 3 / co * 25, 225)
chk('p03 (b) rate', 300 / 25 * co / 300, 4.0); chk('p03 (c) mL', 4 * 20, 80); chk('p03 (c) g', 80 * 300 / 1000, 24)
co2 = 4000 / 60
chk('p03 (d) rate', 12 * co2 / 300, 2.67, 0.003); chk('p03 (d) mL', 12 * co2 / 300 * 20, 53, 0.01)
c = 6.8 * 2.5; p = (12.6 + 12.0 + 12.8 + 12.2) / 4 * 2.5; w = c / 3 + 2 * p / 3
chk('p04 c', c, 17.0); chk('p04 p', p, 31.0); chk('p04 w', w, 26.3, 0.002); chk('p04 vol', w / 0.9, 29.3, 0.002)
chk('p04 DLP', w / 0.9 * 42, 1229, 0.001); chk('p04 share', (2 * p / 3) / w, 0.78, 0.01)
dw = 2 * math.sqrt(0.69 * 760 / math.pi); de = 2 * math.sqrt(760 / math.pi)
chk('p05 Dw', dw, 25.8, 0.002); chk('p05 Deff', de, 31.1, 0.002); chk('p05 f(Dw)', f32(dw), 1.43, 0.004); chk('p05 SSDE', 8 * f32(dw), 11.5, 0.004)
chk('p05 f(Deff)', f32(de), 1.18, 0.004); chk('p05 SSDE geo', 8 * f32(de), 9.5, 0.006)
chk('p05 under', (8 * f32(dw) - 8 * f32(de)) / (8 * f32(dw)), 0.18, 0.02)
d6 = math.sqrt(19 * 14)
chk('p06 Deff', d6, 16.3, 0.003); chk('p06 DLP', 6 * 22, 132); chk('p06 E', 0.020 * 132, 2.6, 0.02)
chk('p06 f16', f16(d6), 1.00, 0.005); chk('p06 SSDE16', 6 * f16(d6), 6.0, 0.01); chk('p06 f32', f32(d6), 2.04, 0.003); chk('p06 SSDE32', 6 * f32(d6), 12.2, 0.003)
chk('p07 one', 0.8 * 14, 11.2); chk('p07 two', 2 * 0.8 * 14, 22.4); chk('p07 chest', 0.01 * 9, 0.09); chk('p07 cum', 22.4 + 0.09, 22.5, 0.003)
chk('p07 add %', 0.09 / 22.4 * 100, 0.4, 0.01); chk('p07 lo', 22.4 * 0.7, 15.7, 0.003); chk('p07 hi', 22.4 * 1.3, 29.1, 0.003)

# ---- lessons
chk('L1 nT', 64 * 0.625, 40); chk('L1 feed', 0.9 * 40, 36); chk('L1 speed', 36 / 0.5, 72); chk('L1 time', 600 / 72, 8.3, 0.005)
chk('L3 Nyquist', 0.5 / 0.06, 8.3, 0.005)
chk('L5 1/sqrt2', 1 / math.sqrt(2), 0.71); chk('L5 sqrt2', math.sqrt(2), 1.41); chk('L5 1/0.8^2', 1 / 0.64, 1.56)
chk('L5 CNR', 40 / 8, 5); chk('L5 CNR half dose', 40 / (8 * math.sqrt(2)), 3.5, 0.02)
chk('L6 e^1.9', math.exp(0.19 * 10), 6.7, 0.005); chk('L6 doubling cm', math.log(2) / 0.19, 3.6, 0.02)
chk('L7 delivery', 300 * 4, 1200); chk('L7 C', 1200 / 100, 12); chk('L7 HU', 12 * 25, 300)
chk('L8 retro factor', 1 / 0.2, 5)
cw = 16 / 3 + 2 * 30 / 3
chk('D1 CTDIw', cw, 25.3, 0.003); chk('D1 vol', cw / 0.8, 31.7, 0.003); chk('D1 DLP', cw / 0.8 * 40, 1267, 0.001)
for d, v in [(16, 2.06), (20, 1.78), (28, 1.32), (40, 0.85), (26, 1.43), (31, 1.19), (11, 2.47), (12, 2.38)]:
    chk('Table 1D f32(%g) vs fit' % d, f32(d), v, 0.006)
chk('D3 report example', 5.40 * 2.50, 13.5, 0.001)
chk('D5 chest E', 0.014 * 650, 9.1); chk('D5 abdo E', 0.015 * 650, 9.75); chk('D5 head E', 0.0021 * 650, 1.4, 0.03)
chk('D8 ratio f(11)/f(40)', f32(11) / f32(40), 2.9, 0.01)
chk('D8 child E', 0.018 * 120, 2.16); chk('D8 adult E', 0.014 * 120, 1.68)
chk('D9 fetal', 0.8 * 14, 11.2)
chk('D10 R96 Table 1a chest CTDIvol*L', 12.0 * 40, 480); chk('D10 R96 head', 55.0 * 15, 825)
print('differences:', bad)
