# Independent reviewer recomputation for the c_physics package (bank/q_c_physics.json and src/content/c_physics.js).
# Run from the lab folder:  py -3 tools/rv_c_physics.py     Prints every value; no file is changed.
import math

ln2 = math.log(2); MEV = 1.602177e-13; EV = 1.602177e-19; NA = 6.02214e23; ME = 0.511; YR = 365.25 * 86400

def p(name, v, unit=''):
    print(f'{name:40s} {v:.6g} {unit}')

def bisect(f, a, b):
    for _ in range(200):
        m = 0.5 * (a + b)
        if (f(a) < 0) == (f(m) < 0): a = m
        else: b = m
    return 0.5 * (a + b)

print('--- atomnuc')
dm = 2 * 1.007825 + 2 * 1.008665 - 4.002602
p('He-4 mass defect', dm, 'u'); p('He-4 B', dm * 931.494, 'MeV'); p('He-4 B/A', dm * 931.494 / 4, 'MeV')
p('proton-mass error 2 m_e', 2 * 0.000548580 * 931.494, 'MeV')
for nm, T, M in [('Co-60', 5.27 * YR, 60), ('Cs-137', 30.05 * YR, 137), ('Ir-192', 73.8 * 86400, 192)]:
    p('specific activity ' + nm, ln2 / T * NA / M, 'Bq/g')
lam = ln2 / 73.8
p('Ir lambda', lam, '/d'); p('Ir A(85 d)', 380 * math.exp(-lam * 85), 'GBq'); p('Ir t(150)', math.log(380 / 150) / lam, 'd')
p('Ir tau', 1 / lam, 'd'); N0 = 380e9 * (1 / lam) * 86400; p('Ir N0', N0); p('Ir mass', N0 * 192 / NA * 1e3, 'mg')
p('Ir mass with T1/2 in place of tau / correct', 0.6931, '')
p('phy-005 correct', 220 * 2 ** (-3.5 / 5.27), 'TBq'); p('phy-005 lambda=1/T', 220 * math.exp(-3.5 / 5.27), 'TBq')
p('phy-005 linear interp', 220 - 110 * 3.5 / 5.27, 'TBq'); p('phy-004 e^-1', math.exp(-1)); p('e^-2', math.exp(-2))
l1, l2 = ln2 / 66, ln2 / 6
A2 = lambda t: 10 * l2 / (l2 - l1) * (math.exp(-l1 * t) - math.exp(-l2 * t))
tm = math.log(l2 / l1) / (l2 - l1)
p('Mo ratio', l2 / (l2 - l1)); p('Mo tmax', tm, 'h'); p('Mo A1(tmax)', 10 * math.exp(-l1 * tm)); p('Tc A2(tmax)', A2(tm))
p('Tc 6 h', A2(6)); p('Tc 24 h', A2(24)); p('Mo 24 h', 10 * math.exp(-l1 * 24))
N = 10 * NA / 58.933; R = 1e13 * 37e-24 * N
p('Co-59 atoms', N); p('R = A_sat', R, 'Bq'); p('1 y fraction', 1 - 2 ** (-1 / 5.27)); p('A(1 y)', R * (1 - 2 ** (-1 / 5.27)) / 1e12, 'TBq')
p('2 half-lives fraction', 1 - 0.25); p('6 half-lives', 1 - 2 ** -6)
p('Co-60 10 TBq at 1 m (0.31 mGy m2/GBq/h)', 0.31 * 1e4 / 1e3, 'Gy/h'); p('at 2 m', 0.31 * 1e4 / 1e3 / 4, 'Gy/h')

print('--- quantities')
p('fluence from 5 J/m2 at 1.25 MeV', 5.0 / (1.25 * 1.602e-13), 'm^-2')
Kc = 3.0e10 * 1.25 * 0.0297 * 1.602e-13 * 1e3; p('K_col (phy-012)', Kc, 'Gy'); p('with mu/rho', 3.0e10 * 1.25 * 0.0632 * 1.602e-13 * 1e3, 'Gy')
p('mu_en/mu at 1.25 MeV', 0.0297 / 0.0632)
Ka = 5.0 * 2.67e-3; p('K_col,air', Ka, 'Gy'); X = Ka / 33.97; p('X', X, 'C/kg'); p('X in R', X / 2.58e-4, 'R')
p('D_w', 5.0 * 2.97e-3, 'Gy'); p('ratio', 2.97 / 2.67)
b = math.exp(0.045 * 0.9); p('beta', b); p('Kcol', 1 / b); p('K', 1 / b / 0.988); p('D/K', b * 0.988); p('K surface', 1 / b / 0.988 * math.exp(0.45))
m = 0.600 * 1.205e-6; Dair = 10e-9 / m * 33.97; p('0.6 cc air mass', m * 1e6, 'mg'); p('D_air', Dair); p('D_w', Dair * 1.12)
m = 0.125 * 1.205e-6; Dair = 12e-9 / m * 33.97; p('phy-015 D_air', Dair); p('D_w', Dair * 1.12); p('divided', Dair / 1.12); p('no W', 12e-9 / m * 1.12)
lbar = 2 / 3; ms = 1000 * math.pi / 6 * 1e-18; z = 2.5e3 * EV / ms
p('lbar', lbar, 'um'); p('y', 2.5 / lbar); p('site mass', ms, 'kg'); p('z', z, 'Gy'); p('events per Gy', 1 / z)
ys = [1, 1, 2, 4, 12]; yF = sum(ys) / 5; yD = sum(y * y for y in ys) / sum(ys); p('yF', yF); p('yD', yD)
zF_b = yF * lbar * 1e3 * EV / ms; p('z per event with yF of part (b)', zF_b, 'Gy'); p('events per Gy for (b) set', 1 / zF_b)

print('--- photons')
p('brems efficiency 100 kV W', 9e-10 * 74 * 1e5)
mu = -math.log(0.31) / 2; p('mu', mu); p('HVL', ln2 / mu); p('TVL', math.log(10) / mu); p('mfp', 1 / mu); p('x 5%', math.log(20) / mu)
p('TVL/HVL', math.log(10) / ln2); p('mfp/HVL', 1 / ln2); p('log2 1000', math.log2(1000)); p('x for 1/1000 HVL 8 mm', 8 * math.log2(1000), 'mm')
T = lambda x: 0.5 * math.exp(-0.5 * x) + 0.5 * math.exp(-0.1 * x)
h1 = bisect(lambda x: T(x) - 0.5, 0, 20); h2 = bisect(lambda x: T(x) - 0.25, 0, 40)
p('HVL1', h1); p('x(0.25)', h2); p('HVL2', h2 - h1); p('ratio', (h2 - h1) / h1); p('T(10)', T(10)); p('B fraction at 10', 0.5 * math.exp(-1) / T(10))
p('mu_eff 1', ln2 / h1); p('mu_eff 2', ln2 / (h2 - h1)); p('HVL with mean mu 0.30', ln2 / 0.3)
for E, th in [(1.25, 60), (1.25, 90), (1.25, 180), (6.0, 90)]:
    a = E / ME; Ep = E / (1 + a * (1 - math.cos(math.radians(th))))
    p(f'Compton E={E} th={th} hv\'', Ep); p('   T', E - Ep)
    if 0 < th < 180: p('   phi deg', math.degrees(math.atan(1 / ((1 + a) * math.tan(math.radians(th / 2))))))
p('alpha 1.25', 1.25 / ME); p('backscatter limit', ME / 2); p('Tmax frac 1.25', 2 * (1.25 / ME) / (1 + 2 * 1.25 / ME))
re = 2.8179403e-13
def kn(E):  # mean fraction of energy to electron, Klein-Nishina, numerical integration
    a = E / ME; s = st = 0; n = 20000
    for i in range(n):
        c = -1 + (i + 0.5) * 2 / n; r = 1 / (1 + a * (1 - c))
        d = r * r * (r + 1 / r - (1 - c * c))
        s += d; st += d * (1 - r)
    return st / s
for E in (0.1, 1.0, 10.0): p(f'KN mean T/hv at {E} MeV', kn(E))
p('electrons per g water', NA * 10 / 18.015); p('electrons per g carbon', NA * 6 / 12.011); p('hydrogen', NA / 1.008)
r60 = math.exp(-2 * (0.315 * 1.85 - 0.206)); r2 = math.exp(-2 * (0.0445 * 1.85 - 0.0494))
p('60 keV ratio', r60); p('2 MeV ratio', r2); p('tissue T 60', math.exp(-2.06)); p('tissue T 2', math.exp(-0.494))
p('pair KE 10 MeV', 10 - 1.022)
# Photonuclear share at the giant resonance, lead, about 13.5 MeV: sigma_GDR about 0.64 b (typical); mu/rho Pb at 13.5 MeV about 0.0497 cm2/g (typical)
sig_tot = 0.0497 * 207.2 / NA / 1e-24; p('Pb total sigma near GDR', sig_tot, 'b'); p('GDR share', 0.64 / sig_tot)

print('--- particleint')
r = 7.4 * 10 / 800; p('Srad/Scol', r); p('Srad', r * 1.968); p('Stot', 1.968 * (1 + r)); p('frac', r / (1 + r))
p('Ec water', 800 / 7.4); p('Ec lead', 800 / 82); rl = 82 * 10 / 800; p('lead ratio', rl); p('lead frac', rl / (1 + rl))
p('E at 4.55 cm', 17.4 * (1 - 4.55 / 9.1)); p('37% of 17.4', 0.37 * 17.4); p('75%', 0.75 * 17.4)
p('R150', 7.7 * 1.5 ** 1.77); p('1.5^1.77', 1.5 ** 1.77); p('linear', 7.7 * 1.5); p('E^2', 7.7 * 2.25); p('E^1.5', 7.7 * 1.5 ** 1.5)
W = 2 * 1.04 + 3 * 1.65 + 4 * 1.04; p('WET', W); E1 = 100 * (W / 7.7) ** (1 / 1.77); p('E', E1)
W2 = 9 * 1.04; p('WET soft', W2); E2 = 100 * (W2 / 7.7) ** (1 / 1.77); p('E soft', E2); p('dE', E1 - E2); p('physical 9 cm E', 100 * (9 / 7.7) ** (1 / 1.77))
for A in (1, 12, 16): p(f'max frac A={A}', 4 * A / (1 + A) ** 2)
xi = lambda A: 1 + (A - 1) ** 2 / (2 * A) * math.log((A - 1) / (A + 1))
p('xi C', xi(12)); p('xi O', xi(16)); L = math.log(2e6 / 0.025); p('lethargy', L); p('n C', L / xi(12)); p('n O', L / xi(16))
G = 15.6 / (100 * EV) / NA; p('G mol/J', G); p('per kg 40 Gy umol', G * 40 * 1e6); p('per L', G * 40 * 1e6 * 1.024); p('ions/L', G * 40 * 1.024 * NA); p('eV per ion', 100 / 15.6)
p('wR neutron 1 MeV (continuous function)', 2.5 + 18.2 * math.exp(-math.log(1.0) ** 2 / 6))

print('--- Ir-192 gamma lines (LNHB, notes), photon-weighted mean of gamma lines only')
L = [(205.79,3.34),(283.27,0.266),(295.96,28.72),(308.46,29.68),(316.51,82.75),(374.49,0.726),(416.47,0.669),(136.34,0.199),
     (468.07,47.81),(484.58,3.189),(588.58,4.517),(604.41,8.20),(612.46,5.34),(884.54,0.291)]
p('Ir-192 mean gamma energy', sum(e*i for e,i in L)/sum(i for e,i in L), 'keV')
X = [(65.12,2.66),(66.83,4.55),(61.49,1.211),(63.00,2.09),(75.0,1.58)]
LL = L + X; p('incl. K X-rays', sum(e*i for e,i in LL)/sum(i for e,i in LL), 'keV')
