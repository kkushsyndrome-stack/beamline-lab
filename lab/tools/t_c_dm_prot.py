"""Arithmetic checks for the package c_dm_prot (dxshielding, staffdose, imagingclinical).
Run: py -3 tools/t_c_dm_prot.py   It prints every number used in the lessons and questions and asserts the key ones.
It does not write the question bank.
Archer model (NCRP 147, Appendix A, Eq. A.2): B(x) = [(1 + b/a) exp(a g x) - b/a]^(-1/g), x in mm.
x(B) = 1/(a g) ln[(B^-g + b/a) / (1 + b/a)].   Parameters for lead, workload distribution 'Rad Room (chest bucky)',
primary beam, as read in Table B.1 of the report: a = 2.264 per mm, b = 13.08 per mm, g = 0.5600.
"""
import math

def archer_x(B, a, b, g):
    return 1.0 / (a * g) * math.log((B ** (-g) + b / a) / (1 + b / a))

def archer_B(x, a, b, g):
    return ((1 + b / a) * math.exp(a * g * x) - b / a) ** (-1 / g)

def close(x, y, tol):
    assert abs(x - y) <= tol, (x, y)

PB_CHEST = (2.264, 13.08, 0.5600)
CONC_CHEST = (3.552e-2, 1.177e-1, 6.007e-1)

out = {}

# ---- dxshielding ----
# inverse square
out['is_3m'] = 0.28 / 9
print('0.28 mGy at 1 m -> at 3 m', round(0.28 / 9, 4))
# MCQ: 0.5 mGy/h at 1.5 m -> 4 m
print('0.5 mGy/h at 1.5 m -> at 4 m', 0.5 * (1.5 / 4) ** 2)
# MCQ required B: P=0.02, T=1/5, d=4 m, K1 N = 20 mGy/week at 1 m
P, T, d, KN = 0.02, 0.2, 4.0, 20.0
B = P / T * d * d / KN
print('MCQ B', B)
# P1: chest bucky wall
P, T, U, N, K1, dP = 0.02, 1.0, 1.0, 120, 2.3, 3.2
B1 = P / T * dP ** 2 / (K1 * U * N)
x_tot = archer_x(B1, *PB_CHEST)
x_net = x_tot - 0.85
print('P1 B', B1, 'x total Pb mm', x_tot, 'net after 0.85 preshield', x_net)
# check inverse
close(archer_B(x_tot, *PB_CHEST), B1, 1e-9)
# alternative: without preshield and with a controlled area (P=0.1, T=1)
B1c = 0.1 / 1 * dP ** 2 / (K1 * U * N)
print('P1 controlled B', B1c, 'x', archer_x(B1c, *PB_CHEST))
# concrete
xc = archer_x(B1, *CONC_CHEST)
print('P1 concrete mm total', xc, 'net after 72 mm preshield', xc - 72)
# unshielded weekly kerma
K0 = K1 * U * N / dP ** 2
print('P1 K unshielded weekly mGy', K0, 'at P/T 0.02 -> B', 0.02 / K0)
# number of patients allowed with 1.59 mm lead + 0.85 preshield (total 2.44 mm)
Bs = archer_B(1.59 + 0.85, *PB_CHEST)
Nmax = 0.02 / 1 * dP ** 2 / (K1 * U * Bs)
print('P1 with 1.59 mm Pb (1/16 in) + preshield: B', Bs, 'N max/week', Nmax)

# P2: CT secondary, DLP method
DLPb, DLPh = 550, 1200
f = 1.4
Kb = 1.2 * 3e-4 * DLPb * f
Kh = 9e-5 * DLPh * f
print('P2 K_sec1 body', Kb, 'head', Kh)
nb, nh, dd = 100, 20, 4.0
Kw = (1 / dd) ** 2 * (nb * Kb + nh * Kh)
print('P2 weekly unshielded at 4 m', Kw)
Pc = 0.1  # controlled
Bc = Pc / 1 / Kw
print('P2 controlled T=1 B', Bc)
Bu = 0.02 / (1 / 5) / Kw
print('P2 uncontrolled corridor T=1/5 B', Bu)
# NCRP worked example reproduction (check of method)
Kb2 = 1.2 * 3e-4 * 550 * 1.4
Kh2 = 9e-5 * 1200 * 1.4
Kw2 = (1 / 3) ** 2 * (150 * Kb2 + 30 * Kh2)
print('check vs report example: body', round(Kb2, 2), 'head', round(Kh2, 2), 'weekly', round(Kw2, 1), 'B', round(0.02 / Kw2, 4))
close(Kw2, 5.2, 0.1)
# P2 with lead barrier B=2.0e-3 at 1.59 mm
for Bb in (2.0e-3,):
    print('P2 barrier B', Bb, 'weekly after barrier', Kw * Bb, 'vs P/T', 0.02 / 0.2)
Nfactor = (0.02 / 0.2) / (Kw * 2.0e-3)
print('P2 scaling factor on workload before limit', Nfactor)

# P3: survey
meas_beh = 0.35  # uGy behind barrier at 3 m from scatterer
meas_1m = 110.0  # uGy at 1 m, same exposure
dsurv = 3.0
unsh = meas_1m / dsurv ** 2
Bm = meas_beh / unsh
print('P3 unshielded at 3 m', unsh, 'B measured', Bm)
Ksec1 = 0.034
Pm, Tm = 0.02, 1 / 4
Nmax3 = Pm / Tm * dsurv ** 2 / (Ksec1 * Bm)
print('P3 N max per week', Nmax3)
N3b = (0.02 / 1) * 3.0 ** 2 / (Ksec1 * Bm)
print('P3 if T=1', N3b)

# MCQ CT contrast doubling
print('MCQ CT: 40% repeated -> factor', 1 + 0.4)
# occupancy 1/40 -> 1 h/wk in 40 h week
print('1/40 of a 40 h week', 40 / 40)
# transmission of 2 HVL... generic: number of TVL
print('B=6.5e-3 -> TVLs', math.log10(1 / 6.5e-3))

# ---- staffdose ----
# GM dead time
m, tau = 3000.0, 200e-6
nt = m / (1 - m * tau)
print('GM true rate', nt, 'loss', 1 - m / nt)
# inverse square operator
print('0.5 mGy/h at 0.8 m -> 1.6 m', 0.5 * (0.8 / 1.6) ** 2)
# pregnancy
print('preg 0.15 mSv per month * 5 =', 0.15 * 5)
# five year average
doses = [14.0, 18.0, 22.0, 9.0, 12.0]
print('5-y mean', sum(doses) / 5)
# two-badge algorithm example
Hu, Ho = 0.18, 3.2
E = 0.5 * Hu + 0.025 * Ho
print('two badge E', E, 'annualised', E * 4)
# p02 operator
procs, hours = 300, 12 / 60
head_rate = 0.45  # mGy/h
unprot = head_rate * hours * procs
print('p02 beam-on h', hours * procs, 'head unprotected mGy', unprot, 'with glasses T=0.10', unprot * 0.10)
torso_rate = 0.9  # mGy/h at chest
tor = torso_rate * hours * procs
print('p02 torso unprot', tor, 'under apron T=0.04', tor * 0.04)
# apron transmission example MCQ
print('collar 12 mSv; apron T=0.05 -> under', 12 * 0.05)
# low dose: GM etc
# TLD example: readings
# MCQ rate example
print('2.4 mGy over 8 h?', 2.4 / 8)

# ---- imagingclinical ----
T99 = 6.01
A = 740 * 2 ** (-3 / T99)
print('Tc99m 740 MBq after 3 h', A)
# contrast iodine
conc, rate, vol = 350, 4.0, 60
print('iodine rate g/s', conc * rate / 1000, 'iodine in 60 mL g', conc * vol / 1000, 'duration s', vol / rate)
# FDG
Thalf = 109.8
t = 75.0
frac = 2 ** (-t / Thalf)
need = 3.0 * 80
print('FDG decay fraction over 75 min', frac, 'activity at 08:00 needed', need / frac)
vial0, volv = 450.0, 5.0
conc_t = vial0 * frac / volv
print('vial conc at 09:15 MBq/mL', conc_t, 'volume for 240 MBq', need / conc_t)
print('effective dose', need * 0.019)
# PET: decay of F-18 across 2h
print('F-18 after 2 h', 2 ** (-120 / Thalf))
print('ok')
# ---- extra figures used in the bank ----
print('MCQ 4.5 mGy at 1 m -> 2.5 m', 4.5 / 2.5 ** 2)
print('MCQ B variants', 0.02/0.2*16/20, 0.02*16/20, 0.02*0.2*16/20, 0.02/0.2*4/20)
print('P2 public T=1 B', 0.02 / Kw, 'margin with B=2.0e-3', 0.02 / (Kw * 2.0e-3))
print('P2 body 100 + head 20 weekly at 1 m', 100 * Kb + 20 * Kh)
print('Tc99m wrong: linear', 740 * 0.5, 'e^-3/6.01', 740 * math.exp(-3 / 6.01), '1-0.5^(3/6.01)', 740 * (1 - 0.5 ** (3 / 6.01)))
print('CTPA 70 mL x 370', 70 * 370 / 1000, 'g; rate', 5 * 370 / 1000, 'g/s; time', 70 / 5)
print('GM wrong forms', m * (1 + m * tau), m / (m * tau) if False else None, 3000 / 0.6)
print('FDG vial conc at 09:15', conc_t, 'draw', need / conc_t, 'activity in vial at 09:15', vial0 * frac)
print('Pb 1/16 in total thick', 1.58 + 0.85, 'B', archer_B(1.58 + 0.85, *PB_CHEST))
print('P1 N max with 1.58', 0.02 * dP**2 / (K1 * archer_B(1.58 + 0.85, *PB_CHEST)))
