"""Independent reviewer recomputation for package c_protection_b (modules linacshielding and roomshielding).
Every number in the multiple-choice items, the worked problems and the lesson worked examples is recomputed here
from the data in the stem, with units in the comments. Run from the lab folder:  py -3 tools/rv_c_protection_b.py
"""
import math

L = math.log10


def show(label, v, fmt='{:.4g}'):
    print(f'{label:<58s}', fmt.format(v))


def B_pri(P, d, W, U, T):      # P Sv/week, d m, W Gy/week at 1 m -> transmission
    return P * d ** 2 / (W * U * T)


def B_leak(P, d, W, T):        # leakage 0.1 % at 1 m, U = 1
    return P * d ** 2 / (1e-3 * W * T)


def B_scat(P, a, W, T, dsca, dsec, F):
    return P / (a * W * T) * dsca ** 2 * dsec ** 2 * 400 / F


def n(B): return L(1 / B)


print('--- MCQ')
show('prb-006 key n (P=2e-5,d=6,W=500,U=.25,T=1)', n(B_pri(2e-5, 6, 500, .25, 1)))
show('prb-006 no d^2', n(2e-5 / (500 * .25)))
show('prb-006 P=1e-4', n(B_pri(1e-4, 6, 500, .25, 1)))
show('prb-006 no U', n(B_pri(2e-5, 6, 500, 1, 1)))
beam_h = 600 * .25 / (6 * 60)                      # h per week at that angle
show('prb-008 weekly uSv with T', 10 * beam_h * .2)
show('prb-008 weekly uSv no T', 10 * beam_h)
K1 = 296e3 * 0.111 / 1000                          # mGy/h at 1 m (MBq * uGy m2/MBq/h -> mGy)
show('prb-015 mGy/h at 1 m', K1)
Kw = K1 * 5 / 2.5 ** 2
show('prb-015 n key', n(0.02 / Kw))
show('prb-015 no distance', n(0.02 / (K1 * 5)))
show('prb-015 divide by d', n(0.02 / (K1 * 5 / 2.5)))
show('prb-015 P=0.1', n(0.1 / Kw))
k1 = 90 * 650 * 1.2e-4
show('prb-016 kerma at 1 m mGy', k1)
show('prb-016 at 3 m (key)', k1 / 9)
show('prb-016 /3', k1 / 3)
show('prb-016 /81', k1 / 81)
show('prb-018 key uSv/week', 0.6 * 370 / 150 * 400 / 60)
show('prb-018 unscaled', 0.6 * 400 / 60)
show('prb-018 1 h per treatment', 0.6 * 370 / 150 * 40)

print('--- worked problems')
b = B_pri(2e-5, 6.2, 450, .25, .2); show('p01 B', b); show('p01 n', n(b))
show('p01 t 6 MV cm', 37 + (n(b) - 1) * 33); show('p01 t 10 MV cm', 41 + (n(b) - 1) * 37)
bps = B_scat(2e-5, 4.3e-4, 450, .2, 1.0, 5.5, 1600); show('p02 Bps', bps); show('p02 tps mm', n(bps) * 171)
bl = B_leak(2e-5, 5.5, 450, .2); show('p02 BL', bl); show('p02 n L', n(bl)); show('p02 tL mm', n(bl) * 279)
show('p02 difference mm', n(bl) * 279 - n(bps) * 171); show('p02 HVL mm', 0.301 * 279)
show('p02 total mm', n(bl) * 279 + 0.301 * 279)
WL = 0.4 * 400 + 5 * 0.6 * 400; show('p03 WL Gy/week', WL)
b0 = B_leak(2e-5, 5, 400, .2); b1 = B_leak(2e-5, 5, WL, .2)
show('p03 B before', b0); show('p03 t before mm', n(b0) * 279); show('p03 B after', b1); show('p03 t after mm', n(b1) * 279)
show('p03 extra mm', (n(b1) - n(b0)) * 279)
nw = 1 + (160 - 41) / 37; Bw = 10 ** -nw; H = 600 * .25 * .2 * Bw / 6.5 ** 2
show('p04 n wall', nw); show('p04 B wall', Bw); show('p04 H Gy/week', H); show('p04 ratio to goal', H / 2e-5)
br = B_pri(2e-5, 6.5, 600, .25, .2); show('p04 B req', br); show('p04 n req', n(br)); show('p04 t req cm', 41 + (n(br) - 1) * 37)
phiA = 1.22e12 * (1 / (4 * math.pi * 6.4 ** 2) + 6.66 / (2 * math.pi * 236)); show('p05 phiA n/m2/Gy', phiA)
TVD = 2.06 * math.sqrt(8.76); show('p05 TVD m', TVD); show('p05 sqrt(S0/S1)', math.sqrt(10.2 / 8.76))
Hn = 2.4e-15 * phiA * math.sqrt(10.2 / 8.76) * (1.64 * 10 ** (-8.5 / 1.9) + 10 ** (-8.5 / TVD)); show('p05 Hn Sv/Gy', Hn)
show('p05 weekly mSv no layer', 450 * Hn * 1e3); f = 10 ** (-100 / 45); show('p05 layer factor', f)
show('p05 weekly mSv layer', 450 * Hn * f * 1e3); show('p05 with T=1/8 mSv', 450 * Hn * f * 1e3 / 8)
show('p05 goal / dose', 0.02 / (450 * Hn * f * 1e3 / 8))
D0 = 10 * 60; show('p06 Rh uSv', 500 * 60 * .25 / D0); show('p06 Rw uSv no T', 500 * 450 * .25 / D0)
show('p06 Rw uSv T', 500 * 450 * .25 / D0 * .2)


def archer_x(B, a, b_, g): return math.log((B ** (-g) + b_ / a) / (1 + b_ / a)) / (a * g)


K = 80 * 900 * 1.4e-4; show('p07 K at 1 m mGy', K); K32 = K / 3.2 ** 2; show('p07 K at 3.2 m', K32)
B7 = 0.02 / (K32 * .2); show('p07 B', B7); show('p07 B^-g', B7 ** -0.55); show('p07 x mm', archer_x(B7, 2.2, 7.9, .55))
show('p07 x doubled mm', archer_x(B7 / 2, 2.2, 7.9, .55)); show('p07 B/2 ^-g', (B7 / 2) ** -0.55)
W8 = 0.8 * 60; b8 = B_pri(2e-5, 3.5, W8, .25, 1); show('p08 W', W8); show('p08 B', b8); show('p08 n', n(b8))
show('p08 t mm', 3.5 + (n(b8) - 1) * 3.0); show('p08 doubled t mm', 3.5 + (n(b8 / 2) - 1) * 3.0)
K9 = 370e3 * .111 / 1000; show('p09 mGy/h at 1 m', K9); show('p09 week at 1 m', K9 * 8); Kw9 = K9 * 8 / 9
show('p09 at 3 m', Kw9); b9 = 0.02 / (Kw9 * .2); show('p09 B', b9); show('p09 n', n(b9))
show('p09 concrete cm', n(b9) * 15); show('p09 lead cm', n(b9) * 2); b9b = 0.02 / Kw9; show('p09 T=1 n', n(b9b))
show('p09 T=1 concrete cm', n(b9b) * 15)
a = K9 / 9 * 20 / 3600; bb = K9 * 4 * 60 / 3600; show('p10 3 m 20 s mGy', a); show('p10 0.5 m 60 s', bb)
show('p10 total', a + bb); c = K9 / .09 * 20 / 3600; show('p10 tongs', c); show('p10 tongs/retraction', c / bb)
show('p10 fraction of 20 mSv', (a + bb) / 20)

print('--- lesson worked examples')
b = B_pri(2e-5, 6, 450, .25, .2); show('linac primary B', b); show('n', n(b)); show('t cm', 37 + (n(b) - 1) * 33)
b = B_leak(2e-5, 6, 450, .2); show('linac leakage B', b); show('n', n(b)); show('t mm', n(b) * 279)
show('survey Rw uSv', 500 * 450 * .25 / 600 * .2)
show('steel equal to 37 cm concrete (IAEA slide TVLs)', 10.0)
show('CT unshielded at 3 m mGy', 90 * 650 * 1.2e-4 / 9); show('CT B', 0.02 / (90 * 650 * 1.2e-4 / 9 * .2))
show('HDR 370 GBq mGy/h', 370e3 * .111 / 1000); show('HDR 40 x 10 min h', 40 * 10 / 60)
k = 296e3 * .111 / 1000; show('HDR ex mGy/h', k); show('HDR ex at 1 m week', k * 5); show('at 2.5 m', k * 5 / 6.25)
bh = 0.02 / (k * 5 / 6.25); show('HDR B', bh); show('n', n(bh)); show('cm', n(bh) * 15)
print('--- added paragraph (PET uptake room, typical values)')
# 370 MBq F-18 patient, 0.092 uSv m2/MBq/h (typical, body-attenuated), 1 h uptake, 2 m: dose per patient
dec = (1 - math.exp(-math.log(2) / 1.8289 * 1)) / (math.log(2) / 1.8289)   # integral of decay over 1 h, h
show('F-18 decay-integrated hours in first hour', dec)
show('uSv per patient at 2 m, 1 h uptake', 370 * 0.092 * dec / 4)
show('per week, 40 patients, uSv', 40 * 370 * 0.092 * dec / 4)
show('B for 20 uSv/week, T=1', 20 / (40 * 370 * 0.092 * dec / 4))
show('n', n(20 / (40 * 370 * 0.092 * dec / 4)))
print('duty cycle check: 4 us x 360 pps =', 4e-6 * 360, '-> peak/mean about', round(1 / (4e-6 * 360)))
