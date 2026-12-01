"""Independent review arithmetic for c_hp_instr (hpcounting, hpdetectors, hpsampling).
Recomputes every number in the MCQs, worked problems and lessons. Run: py -3 tools/rv_c_hp_instr.py"""
import math, re, json, sys

out = []
def p(label, v): out.append(f"{label}: {v}")

def chi2_sf(x, k):
    # upper tail of chi-square via regularised incomplete gamma (series / continued fraction)
    a, xx = k / 2.0, x / 2.0
    if xx < a + 1:
        s, term, n = 1.0 / a, 1.0 / a, 0
        while abs(term) > 1e-15 * abs(s):
            n += 1; term *= xx / (a + n); s += term
        P = s * math.exp(-xx + a * math.log(xx) - math.lgamma(a))
        return 1 - P
    b = xx + 1 - a; c = 1e300; d = 1 / b; h = d
    for i in range(1, 500):
        an = -i * (i - a); b += 2
        d = an * d + b; d = 1 / d if d else 1e300
        c = b + an / c
        h *= d * c
    return math.exp(-xx + a * math.log(xx) - math.lgamma(a)) * h

def chi2_ppf(q, k):
    lo, hi = 0.0, 200.0
    for _ in range(200):
        mid = (lo + hi) / 2
        if 1 - chi2_sf(mid, k) < q: lo = mid
        else: hi = mid
    return mid

# ---- MCQs
p("001 rel", 1 / math.sqrt(2500)); p("001 1/N", 1 / 2500)
p("004 net", (900 - 100) / 10); p("004 sig", math.sqrt(1000) / 10); p("004 sqrt net", math.sqrt(800) / 10)
p("005 rel A,B", (1 / math.sqrt(100), 1 / math.sqrt(1000)))
p("007 P(chi2<=2.1,9)", 1 - chi2_sf(2.1, 9)); p("chi2 9 df 5%,95%", (chi2_ppf(0.05, 9), chi2_ppf(0.95, 9)))
p("008 LC", 1.645 * math.sqrt(200)); p("008 1.645sqrtB", 1.645 * 10); p("008 3.29sqrtB", 3.29 * 10)
p("009 n", 3000 / (1 - 0.3)); p("009 first order", 3000 * 1.3)
p("010 z", (9690 - 10000) / 100)
p("017 30 keV Al 1 mm transmission (mu/rho 1.128, rho 2.699)", math.exp(-1.128 * 2.699 * 0.1))
p("018 m", 8000 / 1.4); p("018 approx", 8000 * (1 - 0.4))
p("019", (15 / (0.4 * 0.25 * 20), 15 / (0.4 * 20), 15 / (0.4 * 0.25), 15 * 0.4 * 0.25 / 20))
p("020", math.sqrt(20))
p("024 vol true, used, final", (90 * 60 / 1000, 6.0, 4.8)); p("024 under", 1 - 5.4 / 6.0); p("024 over(final)", 5.4 / 4.8 - 1)
p("027", (16 / 60 / 0.28 / 0.1 / 100, 16 / 60 / 0.28 / 100, 16 / 60 / 0.28 / 0.1, 16 / 60 / 0.28))
p("028 m3/h", 0.5 * 0.9 * 0.5 * 3600); p("028 at 0.1 m/s", 0.1 * 0.45 * 3600)
p("029 1% min, 10% min, 0.77h misread", (math.log(100) / 6 * 60, math.log(10) / 6 * 60, math.log(100) / 6))

# ---- worked problems
s = math.sqrt(1450 / 25 + 380 / 100)
p("p01 net, sig, rel", (290 - 38, s, s / 252)); p("p01 A Bq, sigA, 95%", (252 / 0.25 / 60, s / 0.25 / 60, 1.96 * s / 0.25 / 60))
p("p01 gross rel", 1 / math.sqrt(1450)); p("lesson quad", math.sqrt((s / 252 * 100) ** 2 + 9))
s0 = math.sqrt(120)
p("p02 s0, LC, LD", (s0, 1.645 * s0, 2.71 + 3.29 * s0)); p("p02 MDA", (2.71 + 3.29 * s0) / 180)
p("p02 A, sig, rel", (22 / 180, math.sqrt(142) / 180, math.sqrt(142) / 22))
r = math.sqrt(320 / 20); tb = 45 / (r + 1)
p("p03 tg,tb", (45 - tb, tb)); p("p03 sig opt, eq", (math.sqrt(320 / 36 + 20 / 9), math.sqrt(320 / 22.5 + 20 / 22.5)))
p("lesson split", (math.sqrt(180 / 40 + 45 / 20), math.sqrt(180 / 30 + 45 / 30)))
x = [4012, 3965, 4047, 3960, 4070, 3990, 3935, 4021]
m = sum(x) / 8; ss = sum((v - m) ** 2 for v in x)
p("p04 mean, ss, s, poisson, chi2, P", (m, ss, math.sqrt(ss / 7), math.sqrt(m), ss / m, chi2_sf(ss / m, 7)))
p("p04 7df 5/95", (chi2_ppf(0.05, 7), chi2_ppf(0.95, 7))); p("p04 limits", (m - 2 * math.sqrt(m), m + 2 * math.sqrt(m), m - 3 * math.sqrt(m), m + 3 * math.sqrt(m)))
k = 0.35 * 0.5 * 15.5
p("p05 As, LD, DL", (38 / k, 2.71 + 3.29 * math.sqrt(60), (2.71 + 3.29 * math.sqrt(60)) / 10 / k))
m1, m2, m12 = 2400, 1900, 4000
X = m1 * m2; Y = X * m12; Z = Y * (m1 + m2 - m12) / X ** 2; tau = X * (1 - math.sqrt(1 - Z)) / Y
n = lambda mm: mm / (1 - mm * tau)
p("p06 Z, tau us, n1+n2, n12, loss, approx us", (Z, tau * 1e6, n(m1) + n(m2), n(m12), m12 * tau, (m1 + m2 - m12) / (2 * m1 * m2) * 1e6))
lo, hi = 1e-7, 1e-4
for _ in range(200):
    t = (lo + hi) / 2
    f = m1 / (1 - m1 * t) + m2 / (1 - m2 * t) - m12 / (1 - m12 * t)
    if f > 0: lo = t
    else: hi = t
p("p06 tau by bisection us", t * 1e6)
p("p07", (10 / 11.5, 62 * 10 / 11.5, 62 * 10 / 11.5 / 1.6))
df = math.exp(-math.log(2) * 5 / 13.2); A0 = 2.5 / 0.12 / df
p("p08 decay, A, C, intake, rel", (df, A0, A0 / 5.7, A0 / 5.7 * 9.6, 1 / math.sqrt(1500)))
lam = math.log(2) / 13.2
p("p08 decay during 1 h sampling factor", (1 - math.exp(-lam)) / lam); p("p08 decay during 10 min count", 1 - math.exp(-lam / 6))
sg = math.sqrt(205 / 25 + 250 / 100)
p("p09 net, sig, rel", (16.0, sg, sg / 16)); p("p09 As", 16 / 60 / 0.28 / 10)
B = 125
s0e = math.sqrt(2 * B); s0u = math.sqrt(B * (1 + 5 / 10))
p("p09 equal-time s0,LC,LD,DL", (s0e, 1.645 * s0e, 2.71 + 3.29 * s0e, (2.71 + 3.29 * s0e) / 300 / 0.28 / 10))
p("p09 actual-times s0,LC,LD,DL", (s0u, 1.645 * s0u, 2.71 + 3.29 * s0u, (2.71 + 3.29 * s0u) / 300 / 0.28 / 10))
p("p09 criterion ratios", (0.4 / (16 / 60 / 0.28 / 10), 0.4 / ((2.71 + 3.29 * s0u) / 840)))

# ---- lessons
y = [10120, 9950, 10310, 9880, 10050, 10200, 9760, 10090, 10430, 9810]
my = sum(y) / 10; ssy = sum((v - my) ** 2 for v in y)
p("chi2 lesson mean, s, chi2, P", (my, math.sqrt(ssy / 9), ssy / my, chi2_sf(ssy / my, 9)))
p("dead time lesson", (5000 / 0.5, 5000 * 1.5)); p("I-123 5 h", df)
p("Gauss 1,2,3 sigma", [math.erf(k / math.sqrt(2)) for k in (1, 2, 3)]); p("outside 2s, 3s", (1 - math.erf(2 / math.sqrt(2)), 1 - math.erf(3 / math.sqrt(2))))
p("-ln 0.05", -math.log(0.05)); p("5000 cpm sigma", math.sqrt(5000))
p("ion current A", 10e-6 / 3600 * 1.2e-3 / 33.97); p("power J/s", 10e-6 / 3600 * 1.2e-3)
p("alpha 5 MeV range cm (0.318 E^1.5)", 0.318 * 5 ** 1.5)
kp = lambda E: 0.412 * E ** (1.265 - 0.0954 * math.log(E))
p("Katz-Penfold range g/cm2 0.7, 2.28 MeV; mm Al", (kp(0.7), kp(2.28), kp(0.7) / 2.699 * 10, kp(2.28) / 2.699 * 10))
p("Cs-137 HVL Pb narrow mm (mu/rho 0.1101)", math.log(2) / (0.1101 * 11.35) * 10)
p("inverse square exponent", math.log(48 / 12) / math.log(2))
p("Pb-214 4h, Pb-212 4h, Pb-212 24h more", (2 ** (-240 / 26.8), 2 ** (-4 / 10.6), 2 ** (-24 / 10.6)))
p("HEPA two stages", 0.0003 ** 2); p("stack release", 0.5 * 2 * 3600 * 12)
p("Y-90 ingrowth 64 h, 14 d", (1 - 2 ** (-64 / 64.0), 1 - 2 ** (-14 * 24 / 64.0)))
p("stay time min", 0.5 / 2 * 60)
p("intake dose Sv (45.6 Bq x 1e-9)", 45.6 * 1e-9)
p("milk dose Sv", 0.5 * 200 * 2e-8)
p("RPD", abs(105 - 95) / 100); p("bias", (96 - 100) / 100)
p("frisk", 0)

for line in out: print(line)

# ---- lesson section word counts (tags stripped, entities kept as words)
src = open(sys.argv[1] if len(sys.argv) > 1 else "src/content/c_hp_instr.js", encoding="utf8").read()
for mod in re.split(r"BL\.addModule\(", src)[1:]:
    mid = re.search(r"id: '(\w+)'", mod).group(1)
    secs = re.findall(r"\['([^']+)', `(.*?)`\]", mod, re.S)
    print(mid, len(secs), "sections")
    for h, body in secs:
        txt = re.sub(r"<[^>]+>", " ", body)
        print(f"  {len(txt.split()):4d}  {h}")
