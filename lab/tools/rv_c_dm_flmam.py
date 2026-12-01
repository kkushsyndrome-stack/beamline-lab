"""Independent recomputation of every number in package c_dm_flmam (examiner's check; writes nothing)."""
import math

ok = True


def chk(name, value, expect, tol=0.006):
    global ok
    good = abs(value - expect) <= tol * max(1.0, abs(expect))
    ok &= good
    print(('ok   ' if good else 'FAIL ') + name + ': computed %.5g, text %.5g' % (value, expect))


t = math.tan
rad = math.radians

# ---- fluoroscopy lesson ----
chk('magnification SID/SOD', 100 / 70, 1.43)
chk('table moved 60 to 50 cm', (60 / 50) ** 2, 1.44)
chk('pulse energy J', 80e3 * 0.100 * 8e-3, 64.0)
chk('mean power kW at 15 pps', 64 * 15 / 1e3, 0.96)
chk('heat in 18 min MJ', 64 * 15 * 18 * 60 / 1e6, 1.0, 0.05)
chk('II minification gain', (230 / 25) ** 2, 85, 0.01)
chk('II brightness gain', (230 / 25) ** 2 * 50, 4200, 0.02)
chk('30 to 7.5 pps', 7.5 / 30, 0.25)
chk('II 23 to 15 cm', (23 / 15) ** 2, 2.35)
chk('SID 100 to 125', (125 / 100) ** 2, 1.56)
w = 0.5
chk('recursive variance ratio', (1 - w) / (1 + w), 1 / 3)
chk('recursive noise ratio', math.sqrt((1 - w) / (1 + w)), 0.58)
chk('recursive tau s at 15 pps', -(1 / 15) / math.log(w), 0.096)
chk('cone beam frame rate', 300 / 5, 60)
chk('cone beam step deg', 200 / 300, 0.67)
chk('KAP field at 60 cm', 30 * 60 / 100, 18)
chk('KAP area at 60 cm', (30 * 60 / 100) ** 2, 324)
chk('KAP 60 / area', 60 / 324, 0.185)
chk('PSD worked', 2.0 * 1.05 * 1.0 * 0.85 * 1.3 * 0.8, 1.86)

# ---- mammography lesson ----
chk('photoelectric 35 to 20 keV', (35 / 20) ** 3, 5.4, 0.01)
chk('Ug 0.3 mm M=1.8', 0.3 * 0.8, 0.24)
chk('Ug 0.1 mm M=1.8', 0.1 * 0.8, 0.08)
chk('Nyquist 70 um', 1 / (2 * 0.070), 7.1, 0.01)
chk('Nyquist 100 um', 1 / (2 * 0.100), 5.0)
chk('pixels 24x30 at 70 um', (240 / 0.07) * (300 / 0.07) / 1e6, 14.7, 0.01)
chk('MGD worked', 4.4 * 0.25 * 1.00 * 1.017, 1.12, 0.01)
chk('FOM A', 5.0 ** 2 / 1.3, 19.2, 0.01)
chk('FOM B', 4.2 ** 2 / 0.9, 19.6, 0.01)
chk('DBT blur 4 mm, 7.5 deg', 2 * 4 * t(rad(7.5)), 1.05, 0.01)
chk('DBT blur 4 mm, 25 deg', 2 * 4 * t(rad(25)), 3.7, 0.01)
chk('DBT sharp range 7.5 deg', 1 / (2 * t(rad(7.5))), 3.8, 0.01)
chk('DBT sharp range 25 deg', 1 / (2 * t(rad(25))), 1.1, 0.03)
chk('DBT 15 x 0.095', 15 * 0.095, 1.425)
chk('DBT / 2D', 1.425 / 1.45, 0.98, 0.01)
chk('2D + DBT', 1.425 + 1.45, 2.875)
chk('combined ratio', 2.875 / 1.45, 1.98, 0.01)
chk('stereo z for 12.0 mm', 12.0 / (2 * t(rad(15))), 22.4, 0.01)

# ---- MCQ ----
chk('dfm-009 (23/15)^2', (23 / 15) ** 2, 2.35)
chk('dfm-009 cube (distractor 3.6)', (23 / 15) ** 3, 3.6, 0.01)
chk('dfm-009 4th power (distractor 5.5)', (23 / 15) ** 4, 5.5, 0.01)
chk('dfm-010 2.0*0.8*1.3', 2.0 * 0.8 * 1.3, 2.08)
chk('dfm-010 forgot backscatter', 2.0 * 0.8, 1.6)
chk('dfm-010 forgot table', 2.0 * 1.3, 2.6)
chk('dfm-010 divide by transmission', 2.0 * 1.3 / 0.8, 3.3, 0.02)
chk('dfm-011 (125/100)^2', 1.25 ** 2, 1.56)
chk('dfm-011 reciprocal', 1 / 1.5625, 0.64)
chk('dfm-020 Ug', 0.1 * (1.8 - 1), 0.08)
chk('dfm-020 f/M', 0.1 / 1.8, 0.056, 0.01)
chk('dfm-020 f*M', 0.1 * 1.8, 0.18)
chk('dfm-021 MGD', 6.0 * 0.20 * 1.05 * 1.00, 1.26)
chk('dfm-021 no c', 6.0 * 0.2, 1.20)
chk('dfm-021 no g', 6.0 * 1.05, 6.3)
chk('dfm-021 distractor 7.5 = K(g + c)', 6.0 * (0.20 + 1.05), 7.5)
chk('dfm-022 exp(1.6)', math.exp(0.8 * 2), 5.0, 0.01)
chk('dfm-022 exp(0.8)', math.exp(0.8), 2.2, 0.02)
chk('dfm-022 exp(2.4)', math.exp(2.4), 11, 0.01)

# ---- worked problems ----
# p01
ka = 3.20 * 1.08
isq = (63 / 58) ** 2
s = ka * isq
s2 = s * 0.85
s3 = s2 * 1.35
s4 = s3 * 0.65
chk('p01 corrected display', ka, 3.456)
chk('p01 inverse square', isq, 1.180)
chk('p01 at skin free air', s, 4.08)
chk('p01 table', s2, 3.47)
chk('p01 backscatter', s3, 4.68)
chk('p01 hot spot', s4, 3.04)
chk('p01 low', s4 * 0.7, 2.1, 0.02)
chk('p01 high', s4 * 1.3, 4.0, 0.02)
# p02
chk('p02 A kerma', 100 / 144, 0.694)
chk('p02 B kerma', 100 / 576, 0.174)
chk('p02 A skin', 100 / 144 * 1.3, 0.90, 0.01)
chk('p02 B skin', 100 / 576 * 1.3, 0.23, 0.02)
chk('p02 field at receptor', 12 * 100 / 60, 20.0)
# p03
flu = 18.0 * 60 * 15 * 0.030
cine = 6 * 8.0 * 30 * 0.15
chk('p03 fluoro mGy', flu, 486)
chk('p03 cine mGy', cine, 216)
chk('p03 total', flu + cine, 702)
chk('p03 new total', flu / 2 + cine, 459)
chk('p03 saving %', (702 - 459) / 702 * 100, 34.6, 0.01)
chk('p03 cine share %', 216 / 702 * 100, 31, 0.02)
# p04
k = 0.100 * (50 / 60) ** 2 * 85
chk('p04 output at 60 cm per mAs', 0.100 * (50 / 60) ** 2, 0.0694)
chk('p04 K', k, 5.90)
chk('p04 MGD', k * 0.200 * 1.060 * 1.017, 1.27)
chk('p04 MGD/K', 0.200 * 1.060 * 1.017, 0.216, 0.01)
chk('p04 mean', (1.27 + 1.31) / 2, 1.29)
chk('p04 ESAK', k * 1.1, 6.5, 0.01)
# p05
chk('p05 2tan7.5', 2 * t(rad(7.5)), 0.2633, 0.001)
chk('p05 2tan25', 2 * t(rad(25)), 0.9326, 0.001)
chk('p05 blur1', 4 * 2 * t(rad(7.5)), 1.05, 0.01)
chk('p05 blur2', 4 * 2 * t(rad(25)), 3.73, 0.01)
chk('p05 range1', 1 / (2 * t(rad(7.5))), 3.8, 0.01)
chk('p05 range2', 1 / (2 * t(rad(25))), 1.07, 0.01)
# p06
z = 9.6 / (2 * t(rad(15)))
chk('p06 tan15 x2', 2 * t(rad(15)), 0.5359, 0.001)
chk('p06 z', z, 17.9, 0.01)
chk('p06 depth from paddle', 45 - z, 27.1, 0.01)
chk('p06 dx err', math.hypot(0.3, 0.3), 0.42, 0.01)
chk('p06 dz err', math.hypot(0.3, 0.3) / (2 * t(rad(15))), 0.79, 0.01)

print('ALL OK' if ok else 'SOME FAILED')
