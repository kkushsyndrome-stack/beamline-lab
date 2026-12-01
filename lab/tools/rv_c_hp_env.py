"""Independent reviewer recomputation for package c_hp_env (modules hpwastetrans, hpenviron, hpexisting).
Every number in the multiple-choice items, worked problems and lesson worked examples is recomputed from the data in the
stem. A2 and A1 values were read from IAEA SSR-6 (Rev. 1) Table 2 during the review. Run from the lab folder:  py -3 tools/rv_c_hp_env.py
"""
import math

def show(label, v, fmt='{:.5g}'):
    print(f'{label:<62s}', fmt.format(v))

pi = math.pi
print('--- hpwastetrans')
show('hen-007 TI 0.062 mSv/h x100', 0.062 * 100)
show('hen-008 sum 0.1/0.4+0.3/0.6', 0.1 / 0.4 + 0.3 / 0.6)
show('hen-008 distractor 1.25 = 0.25+1.0 ? (Cs A2 taken 0.3)', 0.1 / 0.4 + 0.3 / 0.3)
show('hen-009 half-lives 800->100', math.log2(8)); show('hen-009 days', 8.02 * math.log2(8))
show('p01 I-131 0.20/0.7', 0.20 / 0.7); show('p01 Mo-99 0.10/0.6', 0.10 / 0.6); show('p01 Lu-177 0.15/0.7', 0.15 / 0.7)
S = 0.20 / 0.7 + 0.10 / 0.6 + 0.15 / 0.7
show('p01 sum', S); show('p01 extra I-131 TBq', (1 - S) * 0.7)
show('p01 distractor total activity', 0.2 + 0.1 + 0.15)
show('p02 TI', 0.043 * 100); show('p02 overpack TI 6 x 4.3', 6 * 4.3)
c0 = 50e6 / 20000.0
show('p03 C0 Bq/g', c0); show('p03 log2(25)', math.log2(c0 / 100)); show('p03 t d', 8.02 * math.log2(c0 / 100))
show('p03 half-lives at 80 d', 80 / 8.02); show('p03 2^9.975', 2 ** (80 / 8.02)); show('p03 C(80 d) Bq/g', c0 * 2 ** -(80 / 8.02))
show('lesson sewer Bq/m3', 400e6 / (250 * 6000)); show('lesson sewer Bq/L', 400e6 / (250 * 6000) / 1000)
show('lesson Ra-228 after 20 y', 1.5 * 2 ** (-20 / 5.75))
show('lesson wipe Bq/cm2', 1200 / 300.0)
print('--- hpenviron')
show('hen-017 chi', 5e5 / (pi * 20 * 10 * 2)); show('hen-017 with 2pi', 5e5 / (2 * pi * 20 * 10 * 2)); show('hen-017 no pi', 5e5 / (20 * 10 * 2))
show('hen-018 uSv/h at 20 m', 8.0 / 400); show('hen-018 annual uSv', 8.0 / 400 * 4000); show('hen-018 wrong /20', 8.0 / 20 * 4000)
show('hen-019 L_D B=100', 2.71 + 4.65 * 10); show('hen-019 2.33 sqrt(B) (decision level)', 2.33 * 10); show('hen-019 B in 2nd term', 2.71 + 4.65 * 100)
show('lesson L_D B=400', 2.71 + 4.65 * 20); show('lesson activity limit Bq', (2.71 + 4.65 * 20) / (0.25 * 3600)); show('lesson mBq/m3', (2.71 + 4.65 * 20) / (0.25 * 3600) / 60 * 1000)
den = pi * 36 * 18 * 4
show('lesson disp denominator', den); show('lesson exp', math.exp(-900 / 648)); chi = 2e6 / den * math.exp(-900 / 648)
show('lesson chi', chi); show('lesson chi/Q', chi / 2e6)
intake = chi * 1.2 * 2; show('lesson intake Bq', intake); show('lesson dose uSv', intake * 7.4e-9 * 1e6)
chi4 = 3e5 / (pi * 30 * 15 * 5); show('p04 denominator', pi * 30 * 15 * 5); show('p04 chi', chi4)
show('p04 intake', chi4 * 1.8); show('p04 dose uSv', chi4 * 1.8 * 7.4e-9 * 1e6)
Q = 0.55 / 3.06e-5; show('p05 Q', Q); show('p05 total', Q * 10800)
mi = 6 * 0.8 * 365; show('p06 milk intake Bq', mi); show('p06 milk mSv', mi * 1.8e-7 * 1e3)
show('p06 total', 0.12 + 0.05 + 0.20 + mi * 1.8e-7 * 1e3); show('p06 total (rounded milk .32)', 0.12 + 0.05 + 0.20 + 0.32)
show('lesson comp sum', 0.12 + 0.05 + 0.31 + 0.20); show('lesson milk 4 Bq/L Bq', 4 * 0.5 * 365); show('lesson milk mSv', 4 * 0.5 * 365 * 1.8e-7 * 1e3)
show('lesson boundary uSv/h', 3.0 * (2 / 25) ** 2); show('lesson boundary annual uSv', 3.0 * (2 / 25) ** 2 * 2000)
show('lesson constraint 0.068/0.3 %', 0.068 / 0.3 * 100)
print('--- hpexisting')
show('hen-026 EEC exposure', 0.4 * 200 * 7000); show('hen-026 no F', 200 * 7000)
show('hen-027 I', 150 / 300 + 100 / 200 + 900 / 3000)
show('hen-028 mSv', 3.5 * 750 / 1000)
cf = 10e-3 / (300 * 0.4 * 7000)
show('conversion nSv per Bq h m-3', cf * 1e9)
show('lesson 250 Bq/m3 mSv', 250 * 0.4 * 7000 * cf * 1e3)
show('workplace 1000 Bq/m3 2000 h EEC exposure', 1000 * 0.4 * 2000); show('workplace dose mSv at same conversion', 1000 * 0.4 * 2000 * cf * 1e3)
show('WL Bq/m3 EEC (2.08e-5 / 5.56e-9)', 2.08e-5 / 5.56e-9); show('WLM mJ h/m3', 2.08e-5 * 170 * 1e3)
show('p07 before', 200 * 0.4 * 6000); show('p07 dose before mSv', 200 * 0.4 * 6000 * cf * 1e3)
show('p07 after', 60 * 0.4 * 6000); show('p07 dose after mSv', 60 * 0.4 * 6000 * cf * 1e3); show('p07 averted', (200 - 60) * 0.4 * 6000 * cf * 1e3)
show('Rn-222 remaining after 7.6 d', 2 ** (-7.6 / 3.82)); show('school reduction %', (1 - 85 / 420) * 100)
show('remediation person-mSv', 50 * 0.4 * 30); show('remediation $/person-mSv', 800000 / (50 * 0.4 * 30))
show('flight mSv/yr 800 h at 4', 800 * 4 / 1000); show('flight 12 h', 12 * 4)
air = 5 * 2e-3; show('lesson dust air Bq/m3', air); show('lesson dust volume', 1.2 * 8 * 220); show('lesson dust intake', air * 1.2 * 8 * 220); show('lesson dust mSv', air * 1.2 * 8 * 220 * 5e-6 * 1e3)
air = 8 * 1.5e-3; show('p08 air', air); show('p08 volume', 1.2 * 8 * 230); show('p08 intake', air * 1.2 * 8 * 230); show('p08 mSv', air * 1.2 * 8 * 230 * 5e-6 * 1e3)
