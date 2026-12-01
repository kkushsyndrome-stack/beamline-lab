"""Independent re-derivation of the numerical items and worked problems of package c_protection_a (reviewer script).
Run: py -3 tools/rv_c_protection_a.py   (prints every recomputed value; exits 1 if a stated key or answer differs)."""
import json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
bank = {q['id']: q for q in json.load(open(os.path.join(HERE, '..', 'bank', 'q_c_protection_a.json'), encoding='utf-8'))}
bad = []

def chk(name, got, want, tol=1e-9):
    ok = abs(got - want) <= tol * max(1.0, abs(want))
    print(('ok   ' if ok else 'FAIL ') + name, got, 'expected', want)
    if not ok:
        bad.append(name)

G = 0.111  # uGy m2 MBq-1 h-1, typical Ir-192 air-kerma-rate constant (4.69 R cm2 mCi-1 h-1 x 8.76 mGy/R / 37 MBq/mCi gives the same)
chk('G from exposure-rate constant 4.69 R cm2/(mCi h)', 4.69 * 8760 * 1e-4 / 37, 0.111, 2e-3)
rate = lambda A_MBq, r: G * A_MBq / r ** 2 / 1000  # mGy/h

print('--- lesson regulation')
chk('five-year mean 18,25,12,22,15', sum([18, 25, 12, 22, 15]) / 5, 18.4)
chk('0.5 uSv/h x 2000 h in mSv', 0.5 * 2000 / 1000, 1.0)
chk('1 mSv x 5%/Sv = 1 in 20 000', 1 / (0.001 * 0.05), 20000)
chk('0.02 mSv/wk x 50 wk', 0.02 * 50, 1.0)
chk('0.1 mSv/wk x 50 wk', 0.1 * 50, 5.0)
chk('30 uSv/h limit: beam-on minutes in the hour that just meets 20 uSv', 20 / 30 * 60, 40.0)
chk('10% of 5 mSv fetal limit (20.1502(a)(2))', 0.1 * 5, 0.5)

print('--- lesson protectionpractice')
chk('Ir 370 GBq rate at 1 m mGy/h', rate(370000, 1), 41.07, 1e-4)
chk('Ir 370 GBq rate at 2 m', rate(370000, 2), 10.2675, 1e-4)
chk('2 min at 1 m mGy', rate(370000, 1) * 2 / 60, 1.369, 1e-3)
chk('apron 2^(-0.5/3)', 2 ** (-0.5 / 3), 0.8909, 1e-3)
chk('apron 2^(-0.5/2) (HVL 2 mm)', 2 ** (-0.5 / 2), 0.8409, 1e-3)
chk('20 mSv x 5%/Sv in per cent', 20e-3 * 0.05 * 100, 0.1)
tot = sum(2 * 20 * 2 ** (-n / 8.02) for n in range(7))
chk('I-131 carer lesson example, days 0 to 6 (uSv)', tot, 219.3, 1e-3)
chk('0.05 mSv x 9 months', 0.05 * 9, 0.45)

print('--- lesson incidents')
chk('296 GBq at 1 m', rate(296000, 1), 32.856, 1e-4)
chk('296 GBq at 0.5 m', rate(296000, 0.5), 131.424, 1e-4)
chk('296 GBq 90 s at 0.5 m (mGy)', rate(296000, 0.5) * 90 / 3600, 3.2856, 1e-4)
eqd2 = lambda D, d, ab: D * (d + ab) / (2 + ab)
chk('EQD2 3 Gy, ab 3', eqd2(3, 3, 3), 3.6)
chk('EQD2 3 Gy, ab 10', eqd2(3, 3, 10), 3.25)
rpn = lambda o, s, d: o * s * d
chk('RPN (3,9,6)', rpn(3, 9, 6), 162); chk('RPN (5,7,4)', rpn(5, 7, 4), 140); chk('RPN (2,10,8)', rpn(2, 10, 8), 160); chk('RPN (3,9,3)', rpn(3, 9, 3), 81)
chk('Cs-137 at 1 m', 12 * 0.1 ** 2, 0.12)
chk('Cs-137 time to 1 mSv at 1 m (h)', 1 / 0.12, 8.3333, 1e-4)
chk('Cs-137 radius for 25 uSv/h (m)', 0.1 * math.sqrt(12000 / 25), 2.1909, 1e-4)
chk('10 mSv x 5%/Sv in per cent', 10e-3 * 0.05 * 100, 0.05)

print('--- multiple choice, numerical items')
chk('pra-009 total', 22 + 24 + 10 + 8 + 19, 83); chk('pra-009 mean', 83 / 5, 16.6)
chk('pra-010 dose in the hour (uSv)', 35 * 0.5, 17.5)
chk('pra-011 1 mSv risk', 0.001 * 0.05, 5e-5)
chk('pra-020 dose uSv', 0.4 * (0.5 / 2) ** 2 * 0.25 * 1000, 6.25)
chk('pra-020 distractor 25 = hourly rate in uSv', 0.4 * (0.5 / 2) ** 2 * 1000, 25)
chk('pra-020 distractor 100 = no distance correction', 0.4 * 0.25 * 1000, 100)
chk('pra-020 distractor 1.56', 6.25 / 4, 1.5625)
chk('pra-021 transmission 12 mm / 3 mm HVL', 2 ** (-12 / 3), 0.0625)
chk('pra-021 8 HVL', 2 ** -8, 0.00390625, 1e-6)
chk('pra-022 4 mSv risk', 0.004 * 0.05, 2e-4)
chk('pra-030 dose 296 GBq 0.5 m 90 s (mGy)', rate(296000, 0.5) * 0.025, 3.2856, 1e-4)
chk('pra-030 distractor 0.82', rate(296000, 0.5) * 0.025 / 4, 0.8214, 1e-3)
chk('pra-030 distractor 13.1', rate(296000, 1) * 16 * 0.025, 13.14, 1e-3)
chk('pra-030 distractor 197', rate(296000, 0.5) * 1.5, 197.1, 1e-3)
chk('pra-031 EQD2 excess', eqd2(3, 3, 3) - 2, 1.6)
# 35.3045 style screen for pra-032: excess >0.5 Sv AND (single fraction >= 50% or total >= 20%)
def medical_event(presc, deliv, fractions_single=True, total_pct=None):
    exc = deliv - presc
    pct = exc / presc * 100
    return exc > 0.5 and ((fractions_single and pct >= 50) or (total_pct is not None and total_pct >= 20))
print('pra-032 A', medical_event(2.0, 2.2), 'B(total 15%, 0.3 Gy)', False, 'C', medical_event(2.0, 3.2), 'D', medical_event(2.0, 2.4))
if medical_event(2.0, 2.2) or medical_event(2.0, 2.4) or not medical_event(2.0, 3.2):
    bad.append('pra-032')

print('--- worked problems')
# pra-p01
y = [14, 27, 21, 9, 16]
chk('p01 total', sum(y), 87); chk('p01 mean', sum(y) / 5, 17.4); chk('p01 years 2-5', sum(y[1:]), 73); chk('p01 year-6 maximum', 100 - sum(y[1:]), 27)
# pra-p02
w = 12 * 6 * 0.25
chk('p02 weekly uSv', w, 18); chk('p02 annual uSv', w * 50, 900); chk('p02 one hour uSv', 12 * 40 / 60, 8)
chk('p02 max beam-on h/week', 20 / (12 * 0.25), 6.6667, 1e-4)
chk('p02 at 7 h/week uSv', 12 * 7 * 0.25, 21)
# pra-p03
chk('p03 1 m', rate(370000, 1), 41.07, 1e-4); chk('p03 2 m', rate(370000, 2), 10.2675, 1e-4)
b = rate(370000, 2) * 5 / 60
chk('p03 b', b, 0.8556, 1e-3); chk('p03 c', b * 2 ** (-0.5 / 3), 0.7623, 1e-3)
chk('p03 d minutes', 60 / rate(370000, 1), 1.4607, 1e-3)
# pra-p04
d = [25 * 3 * 2 ** (-n / 8.02) for n in range(5)]
print('p04 daily', [round(v, 1) for v in d])
chk('p04 sum uSv', sum(d), 317.8, 1e-3); chk('p04 fraction of 5 mSv %', sum(d) / 5000 * 100, 6.36, 1e-2)
# pra-p05
r = [0.12, 0.08, 0.45, 0.10]; net = [round(x - 0.02, 2) for x in r]
print('p05 net', net); chk('p05 year', sum(net), 0.67); chk('p05 % of 20', sum(net) / 20 * 100, 3.35); chk('p05 risk', sum(net) / 1000 * 0.05, 3.35e-5, 1e-6)
# pra-p06
chk('p06 A', rpn(3, 9, 6), 162); chk('p06 B', rpn(5, 7, 4), 140); chk('p06 C', rpn(2, 10, 8), 160); chk('p06 D', rpn(4, 5, 5), 100)
chk('p06 A new', rpn(3, 9, 3), 81); chk('p06 C new', rpn(2, 10, 4), 80)
# pra-p07
chk('p07 a', 12 * (0.1 / 1) ** 2, 0.12); chk('p07 b 10 cm min', 60 / 12, 5); chk('p07 b 1 m h', 1 / 0.12, 8.3333, 1e-4)
chk('p07 c', 0.12 * 20 / 60, 0.04); chk('p07 d', 0.1 * math.sqrt(12000 / 25), 2.1909, 1e-4)

print('--- Ir-192 mean photon energy from the LNHB gamma lines in the notes (keV)')
L = [(205.7943, 3.34), (283.2668, .266), (295.9565, 28.72), (308.45507, 29.68), (316.50618, 82.75), (374.4852, .726), (416.4688, .669),
     (468.0688, 47.81), (484.5751, 3.189), (588.581, 4.517), (604.41105, 8.2), (612.4621, 5.34), (884.5365, .291), (136.3426, .199)]
print('gamma lines only', sum(e * p for e, p in L) / sum(p for e, p in L))

print('FAILED: ' + ', '.join(bad) if bad else 'all checks passed')
sys.exit(1 if bad else 0)
