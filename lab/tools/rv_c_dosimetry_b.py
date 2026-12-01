"""Independent review arithmetic for package c_dosimetry_b (bank/q_c_dosimetry_b.json and src/content/c_dosimetry_b.js).
Written by the reviewer without reference to tools/t_c_dosimetry_b.py. Run from the lab folder:
    py -3 tools/rv_c_dosimetry_b.py
Every check prints the value used in the text and fails (exit 1) when the text value does not round from it."""
import sys
from math import exp, log, sqrt, erf, pi

bad = 0
def chk(label, value, text, tol):
    global bad
    ok = abs(value - text) <= tol
    bad += not ok
    print(f"{'ok ' if ok else 'BAD'} {label}: computed {value:.5g}, text {text}")

def phi(z): return 0.5 * (1 + erf(z / sqrt(2)))
def gauss_mean(fwhm, w):          # 1D mean of a unit-peak Gaussian over a centred width w
    s = fwhm / (2 * sqrt(2 * log(2)))
    return s * sqrt(2 * pi) * erf(w / (2 * s * sqrt(2))) / w
def gauss_at(fwhm, x):
    s = fwhm / (2 * sqrt(2 * log(2)))
    return exp(-x * x / (2 * s * s))

# ---------------- reldosimetry
# dsb-009, dsb-p01, lesson: Mayneord F (cm)
F = ((120 + 1.5) / (120 + 10)) ** 2 / ((100 + 1.5) / (100 + 10)) ** 2
chk("p01 ratio SSD120", 121.5 / 130, 0.9346, 5e-5); chk("p01 ratio SSD100", 101.5 / 110, 0.9227, 5e-5)
chk("p01 squares", (121.5 / 130) ** 2, 0.8735, 5e-5); chk("p01 squares b", (101.5 / 110) ** 2, 0.8514, 5e-5)
chk("F", F, 1.0259, 5e-5); chk("PDD at SSD 120 (%)", 66.8 * F, 68.5, 0.05)
chk("009 inverse F", 66.8 / F, 65.1, 0.05); chk("009 IS only", 66.8 * (130 / 110) ** 2, 93.3, 0.05)
chk("p01 rise (points)", 66.8 * F - 66.8, 1.7, 0.05)
# field size at depth: SSD 100 vs 120 (Mayneord direction)
print("    field at 10 cm, 10 cm surface field: SSD100", 10 * 110 / 100, "SSD120", round(10 * 130 / 120, 3))
# dsb-010, lesson
chk("Sp", 1.042 / 1.028, 1.014, 5e-4); chk("010 product", 1.042 * 1.028, 1.071, 5e-4)
chk("010 inverse", 1.028 / 1.042, 0.987, 5e-4)
# dsb-011, p02, p03, lesson: mean attenuation between 5 and 10 cm
mu = log(86.0 / 67.0) / 5.0
chk("mu (1/cm)", mu, 0.0499, 5e-5)
chk("011 zero 2 mm (%)", (1 - exp(-mu * 0.2)) * 100, 1.0, 0.05)
chk("011 zero 1 mm (%)", (1 - exp(-mu * 0.1)) * 100, 0.5, 0.05)
chk("011 shift for 2%", -log(0.98) / mu * 10, 4.0, 0.1)
chk("p02 photon factor", exp(mu * 0.18), 1.0090, 5e-5); chk("p02 photon error (%)", (exp(mu * 0.18) - 1) * 100, 0.90, 0.005)
g = (80 - 50) / (4.8 - 4.1)
chk("p02 electron gradient (%/cm)", g, 42.9, 0.05); chk("p02 electron error (points)", g * 0.15, 6.4, 0.05)
print("    photon gradient at 10 cm, points per cm:", round(67.0 * mu, 2), "ratio electron/photon", round(g / (67.0 * mu), 1))
chk("p03 thickness (cm)", 10 / 1.04, 9.62, 0.005)
chk("p03 factor", exp(-mu * 0.4), 0.9802, 5e-5); chk("p03 error (%)", (1 - exp(-mu * 0.4)) * 100, 2.0, 0.05)
print("    10 cm x 1.04 mistake: plastic 10.4 cm is", round(10.4 * 1.04 - 10, 3), "cm too deep")

# ---------------- smallfields
chk("sigma FWHM 1 cm", 1 / (2 * sqrt(2 * log(2))), 0.4247, 5e-5)
va = gauss_mean(1.0, 0.6); chk("020 mean 0.6 cm", va, 0.9227, 5e-5); chk("020 deficit (%)", (1 - va) * 100, 7.7, 0.05)
chk("020 halving", (1 - va) * 50, 3.9, 0.05); chk("020 FWHM 0.5 cm deficit", (1 - gauss_mean(0.5, 0.6)) * 100, 25.3, 0.05)
print("    2D square average 0.6 x 0.6 cm:", round(va * va, 4))
off = gauss_at(1.0, 0.1); chk("021 1 mm", off, 0.9727, 5e-5); chk("021 fall (%)", (1 - off) * 100, 2.7, 0.05)
chk("021 x10 distractor", (1 - off) * 10, 0.27, 0.005); chk("021 x5 distractor", (1 - off) * 500, 14, 0.5)
chk("021 2 mm fall (%)", (1 - gauss_at(1.0, 0.2)) * 100, 10.5, 0.05); chk("021 3 mm fall (%)", (1 - gauss_at(1.0, 0.3)) * 100, 22.1, 0.05)
od, oc = 0.652 * 0.962, 0.589 * 1.065
chk("022 diode", od, 0.6272, 5e-5); chk("022 chamber", oc, 0.6273, 5e-5)
chk("022 diff (%)", (od - oc) / oc * 100, -0.01, 0.005); chk("022 raw diff (%)", (0.652 - 0.589) / 0.589 * 100, 11, 0.5)
chk("022 divide by k", 0.652 / 0.962, 0.678, 5e-4); chk("022 k twice", 0.652 * 0.962 ** 2, 0.603, 5e-4)
chk("022 divide vs chamber (%)", (0.652 / 0.962 / oc - 1) * 100, 8, 0.5)
m = (od + oc) / 2; chk("p04 mean", m, 0.6273, 5e-5)
chk("p04 diode over (%)", (0.652 / m - 1) * 100, 3.9, 0.05); chk("p04 chamber under (%)", (1 - 0.589 / m) * 100, 6.1, 0.05)
# p05 profile
def cross(x1, y1, x2, y2, lv=0.5): return x1 + (x2 - x1) * (lv - y1) / (y2 - y1)
xl = cross(-6, 0.22, -4, 0.62); xr = cross(4, 0.58, 6, 0.20)
chk("p05 xL (mm)", xl, -4.60, 0.005); chk("p05 xR (mm)", xr, 4.42, 0.005)
fw = xr - xl; chk("p05 FWHM (mm)", fw, 9.02, 0.005); chk("p05 centre (mm)", (xl + xr) / 2, -0.09, 0.005)
s5 = fw / 10 / (2 * sqrt(2 * log(2))); chk("p05 sigma (cm)", s5, 0.3831, 5e-5)
chk("p05 mean 0.6 cm", gauss_mean(fw / 10, 0.6), 0.9065, 5e-5)
print("    author's extrapolation 2..4 mm gives xR =", round(cross(2, 0.95, 4, 0.58), 3))
# p06 and lesson budget
c6 = [0.3, 0.3, 0.8, 0.7, 1.0, 0.2]
chk("p06 sum sq", sum(c * c for c in c6), 2.35, 1e-9); chk("p06 combined", sqrt(sum(c * c for c in c6)), 1.53, 0.005)
chk("p06 expanded", 2 * sqrt(sum(c * c for c in c6)), 3.07, 0.005); chk("p06 linear", sum(c6), 3.3, 1e-9)
chk("p06 top three share", (1 + 0.64 + 0.49) / 2.35, 0.906, 5e-4)
c4 = [0.3, 0.8, 0.7, 1.0]
chk("lesson combined", sqrt(sum(c * c for c in c4)), 1.5, 0.05); chk("lesson expanded", 2 * sqrt(sum(c * c for c in c4)), 3.0, 0.05)

# ---------------- invivo
Ft = 1 / (1 + 0.003 * 7); chk("FT", Ft, 0.9794, 5e-5)
prod = 1.012 * 0.985 * 0.996 * Ft; chk("p07 product", prod, 0.9724, 5e-5)
D = 2.043 * 98.4 * prod; chk("entrance dose (cGy)", D, 195.5, 0.05); chk("deviation (%)", (D / 200 - 1) * 100, -2.26, 0.005)
chk("031 no FT (%)", (D / Ft / 200 - 1) * 100, -0.2, 0.05)
chk("031 cal only (%)", (2.043 * 98.4 / 200 - 1) * 100, 0.5, 0.05)
chk("031 FT multiplied (%)", (D / Ft * 1.021 / 200 - 1) * 100, 1.9, 0.05)
p2 = 2 * (1 - phi(2)); chk("032 outside 2 SD (%)", p2 * 100, 4.6, 0.05); chk("032 one in", 1 / p2, 22, 0.5)
chk("032 one tail", (1 - phi(2)) * 100, 2.3, 0.05); chk("032 1 SD", 2 * (1 - phi(1)) * 100, 31.7, 0.05)
chk("032 3 SD", 2 * (1 - phi(3)) * 100, 0.3, 0.05)
chk("028 outside +-1% at SD 2.5 (%)", 2 * (1 - phi(0.4)) * 100, 69, 0.5)
se = 2.6 / sqrt(24); chk("p08 SE", se, 0.531, 5e-4); chk("p08 t", -1.8 / se, -3.39, 0.005)
chk("p08 CI low", -1.8 - 1.96 * se, -2.84, 0.005); chk("p08 CI high", -1.8 + 1.96 * se, -0.76, 0.005)
zl, zh = (-5 + 1.8) / 2.6, (5 + 1.8) / 2.6
chk("p08 z low", zl, -1.231, 5e-4); chk("p08 z high", zh, 2.615, 5e-4)
chk("p08 low tail (%)", phi(zl) * 100, 10.92, 0.005); chk("p08 high tail (%)", (1 - phi(zh)) * 100, 0.45, 0.005)
chk("p08 total (%)", (phi(zl) + 1 - phi(zh)) * 100, 11.37, 0.005)
chk("p08 no offset, SD 2.6 (%)", 2 * (1 - phi(5 / 2.6)) * 100, 5.4, 0.05)

print("all checks pass" if not bad else f"{bad} check(s) FAILED")
sys.exit(1 if bad else 0)
