"""Arithmetic checks for package c_dm_flmam (fluoroscopy and mammography). Prints each result and asserts it
against the number used in the lesson, a question or a worked solution. It writes no files."""
import math

ok = True
def chk(name, value, expected, tol=0.006):
    global ok
    rel = abs(value - expected) / abs(expected) if expected else abs(value)
    flag = 'ok ' if rel <= tol else 'BAD'
    if rel > tol: ok = False
    print(f'{flag} {name}: {value:.5g} (used {expected})')

tan = lambda d: math.tan(math.radians(d))

# ---- fluoroscopy lesson
chk('II magnification 23->15 cm entrance rate factor', (23/15)**2, 2.35)
chk('II magnification 23->15 fourth power (wrong option)', (23/15)**4, 5.5, 0.02)
chk('SID 100->120 cm, same detector rate, fixed FSD', (120/100)**2, 1.44)
chk('SID 100->125 cm', (125/100)**2, 1.5625)
chk('pulse rate 30 -> 7.5 dose rate fraction', 7.5/30, 0.25)
chk('lesson: field 30 cm at SID 100, PERP 63 cm from focus', 30*63/100, 18.9)
chk('lesson: area at PERP', (30*63/100)**2, 357.2)
chk('lesson: KAP 60 Gy cm2 / area = Ka (Gy)', 60/357.21, 0.168)
chk('lesson: half-width field area ratio', 1/4, 0.25)
# log subtraction (lesson): 2 cm of iodine-containing vessel, mu_t of background changes
# kerma per pulse lesson example: 0.030 mGy x 15 /s x 60 s
chk('lesson: rate mGy/min at 0.030 mGy/pulse, 15 /s', 0.030*15*60, 27.0)
chk('lesson: grid removal factor 1/2 at Bucky 2', 1/2, 0.5)
# IRP
chk('lesson: PERP 15 cm from isocentre, isocentre 75 cm -> focus to PERP', 75-15, 60)

# ---- MCQ 10 (PSD simple)
chk('MCQ PSD = 2.0 x 1.3 x 0.8', 2.0*1.3*0.8, 2.08)
chk('MCQ PSD no table = 2.0 x 1.3', 2.0*1.3, 2.6)
chk('MCQ PSD no BSF = 2.0 x 0.8', 2.0*0.8, 1.6)
chk('MCQ PSD = 2.0 x 0.8 / 1.3?', 2.0*0.8/1.3, 1.23)

# ---- worked fluoro p01: peak skin dose
Ka = 3.20; cal = 1.08; d_perp = 63.0; d_skin = 58.0; t_table = 0.85; bsf = 1.35; f_hot = 0.65
isl = (d_perp/d_skin)**2
psd = Ka*cal*isl*t_table*bsf*f_hot
chk('p01 inverse square factor', isl, 1.18)
chk('p01 corrected Ka,r', Ka*cal, 3.456)
chk('p01 after distance', Ka*cal*isl, 4.077)
chk('p01 after table', Ka*cal*isl*t_table, 3.466)
chk('p01 after backscatter', Ka*cal*isl*t_table*bsf, 4.679)
chk('p01 PSD (hot-spot fraction 0.65)', psd, 3.04)
chk('p01 no hot-spot fraction (single field) upper bound', Ka*cal*isl*t_table*bsf, 4.68)
# uncertainty +-30 % -> range
print('   p01 range at +-30%:', psd*0.7, psd*1.3)

# ---- worked fluoro p02: KAP and fields
fieldA = 12.0**2; fieldB = 24.0**2
KAP = 100.0
chk('p02 Ka A', KAP/fieldA, 0.694)
chk('p02 Ka B', KAP/fieldB, 0.1736)
chk('p02 ratio', fieldB/fieldA, 4.0)
chk('p02 skin A with BSF 1.3', KAP/fieldA*1.3, 0.903)
chk('p02 skin B with BSF 1.3', KAP/fieldB*1.3, 0.2257)
# ratio of area at PERP to area at detector for 12 cm at PERP when PERP is 60 cm from focus, SID 100
chk('p02 detector field side for 12 cm at PERP 60 cm, SID 100', 12.0*100/60, 20.0)
# KAP independence of distance: Ka ~ 1/d^2, area ~ d^2
for d in (40.0, 60.0, 100.0):
    print('   KAP at d', d, ' = ', (0.005*(60.0/d)**2) * (12.0*d/60.0)**2)

# ---- worked fluoro p03: pulse rate
fl_time = 18.0*60; pr = 15.0; kpp = 0.030
fl = fl_time*pr*kpp
cine_runs = 6; cine_s = 8.0; cine_fps = 30.0; cine_k = 0.15
ci = cine_runs*cine_s*cine_fps*cine_k
chk('p03 fluoro mGy', fl, 486.0)
chk('p03 cine mGy', ci, 216.0)
chk('p03 total mGy', fl+ci, 702.0)
fl2 = fl_time*7.5*kpp
chk('p03 fluoro at 7.5/s', fl2, 243.0)
chk('p03 new total', fl2+ci, 459.0)
chk('p03 saving %', (1-(fl2+ci)/(fl+ci))*100, 34.6)
chk('p03 cine fraction of original total', ci/(fl+ci), 0.308)

# ---- fluoro written / lesson extras
chk('lesson: Compton-limited: 1 mGy x 0.5 backscatter', 1.0*1.4, 1.4)

# ---- mammography lesson
chk('Ug f=0.3 M=1.0 (contact) -> 0', 0.3*(1.0-1), 0.0, 1)
chk('Ug f=0.1 M=1.8', 0.1*(1.8-1), 0.08)
chk('Ug f=0.3 M=1.8', 0.3*(1.8-1), 0.24)
chk('Ug f=0.3 M=1.5', 0.3*(1.5-1), 0.15)
chk('inverse square 50 -> 60 cm', (50/60)**2, 0.6944)
# typical contrast illustration: Mo K edge energy attenuation not computed
# ---- MCQ lv3 AEC: mu_eff 0.80 per cm, 4 -> 6 cm
chk('AEC exposure ratio exp(0.8*2)', math.exp(0.8*2), 4.953)
chk('AEC exposure ratio exp(0.8*1) (wrong)', math.exp(0.8), 2.2255)
chk('AEC thickness ratio 6/4 squared wrong', 1.5**2, 2.25)
# MCQ MGD
K = 6.0; g = 0.20; c = 1.05; s = 1.0
chk('MCQ MGD = Kgcs', K*g*c*s, 1.26)
chk('MCQ MGD without c', K*g, 1.2)
chk('MCQ MGD K x g x c x s with swapped', K*c, 6.3)
# ---- worked mammo p04
Y50 = 0.100; mAs = 85.0; d_ref = 50.0; d_top = 60.0
Yt = Y50*(d_ref/d_top)**2
Kt = Yt*mAs
g4, c4, s4 = 0.200, 1.060, 1.017
mgd = Kt*g4*c4*s4
chk('p04 output at breast top (mGy/mAs)', Yt, 0.06944)
chk('p04 K at top (mGy)', Kt, 5.903)
chk('p04 MGD', mgd, 1.2727)
chk('p04 MGD/K', mgd/Kt, 0.2156)
mgd_two = (mgd + 1.31)/2
chk('p04 two-view mean (second view 1.31)', mgd_two, 1.29, 0.01)
# ratio if thickness grows and K doubles
chk('p04 MGD if K x 1.8', mgd*1.8, 2.29)
# ---- worked mammo p05: DBT
for th in (7.5, 25.0):
    print('   2 tan', th, 2*tan(th))
chk('p05 blur 4 mm out of plane, +-7.5', 2*4.0*tan(7.5), 1.053)
chk('p05 blur 4 mm out of plane, +-25', 2*4.0*tan(25.0), 3.731)
chk('p05 z for 1 mm blur +-7.5', 1.0/(2*tan(7.5)), 3.80, 0.01)
chk('p05 z for 1 mm blur +-25', 1.0/(2*tan(25.0)), 1.072)
chk('p05 per projection MGD (15 proj, 1.425 total)', 1.425/15, 0.095)
chk('p05 DBT vs 2D MGD', 1.425/1.45, 0.983)
chk('p05 combined', 1.425+1.45, 2.875)
chk('p05 combined / 2D', (1.425+1.45)/1.45, 1.983)
chk('p05 slices: 50 mm / 1 mm', 50/1.0, 50)
# ---- worked mammo p06: stereotactic
sep = 9.6
z = sep/(2*tan(15.0))
chk('p06 z above detector', z, 17.91)
chk('p06 depth from paddle for 45 mm', 45-z, 27.09)
dsep = math.sqrt(2)*0.3
chk('p06 sep uncertainty', dsep, 0.4243)
chk('p06 z uncertainty', dsep/(2*tan(15.0)), 0.792)
chk('MCQ parallax 12 mm, +-15', 12.0/(2*tan(15.0)), 22.39)
chk('MCQ parallax wrong tan: 12/(tan15)', 12.0/tan(15.0), 44.8)
chk('MCQ parallax wrong sin: 12/(2 sin15)', 12.0/(2*math.sin(math.radians(15))), 23.18)
chk('MCQ parallax wrong x2: 12*2*tan15', 12.0*2*tan(15.0), 6.43)

# ---- contrast-enhanced mammography
print('   iodine K-edge 33.2 keV; low-energy Rh/Ag typical 26-32 kV; high-energy 45-49 kV with Cu filter (typical)')
# ---- magnification, dose
chk('magnification geometric: SID 65, SOD 40 (M)', 65/40, 1.625)
chk('magnification factor 1.8 field area ratio', 1.8**2, 3.24)

# ---- lesson numbers added after the lesson text was written
chk('lesson: SID 100 SOD 70 magnification', 100/70, 1.43)
chk('lesson: 60 to 50 cm skin distance', (60/50)**2, 1.44)
chk('lesson: pulse energy 80 kV x 100 mA x 8 ms (J)', 80e3*0.100*0.008, 64.0)
chk('lesson: mean power at 15 /s (kW)', 64.0*15/1000, 0.96)
chk('lesson: heat in 18 min (MJ)', 0.96e3*18*60/1e6, 1.04)
chk('lesson: II minification gain (230/25)^2', (230/25)**2, 84.6)
chk('lesson: II total gain 50 x 84.6', 50*(230/25)**2, 4230, 0.02)
chk('lesson: recursive variance factor w=0.5', (1-0.5)/(1+0.5), 1/3)
chk('lesson: recursive noise factor', math.sqrt(1/3), 0.577)
chk('lesson: tau at 15/s, w=0.5 (s)', -(1/15)/math.log(0.5), 0.096)
chk('lesson: CBCT 300 proj in 5 s (per s)', 300/5.0, 60.0)
chk('lesson: CBCT spacing deg', 200/300, 0.667)
chk('lesson: field at PERP 60 cm, SID 100, 30 cm receptor', 30*60/100, 18.0)
chk('lesson: area at PERP', 18.0**2, 324.0)
chk('lesson: Ka,r for 60 Gy cm2', 60/324.0, 0.185)
chk('lesson: PSD 2.0 x 1.05 x 1.0 x 0.85 x 1.3 x 0.8', 2.0*1.05*1.0*0.85*1.3*0.8, 1.86)
chk('lesson mammo: photoelectric (35/20)^3', (35/20)**3, 5.4, 0.01)
chk('lesson mammo: Nyquist 70 um (lp/mm)', 1/(2*0.07), 7.14)
chk('lesson mammo: Nyquist 100 um', 1/(2*0.10), 5.0)
chk('lesson mammo: pixels 240/0.07 x 300/0.07 (millions)', (240/0.07)*(300/0.07)/1e6, 14.7)
chk('lesson mammo: MGD 4.4 x 0.25 x 1.0 x 1.017', 4.4*0.25*1.0*1.017, 1.12)
chk('lesson mammo: FOM A', 5.0**2/1.3, 19.2)
chk('lesson mammo: FOM B', 4.2**2/0.9, 19.6)
chk('lesson mammo: DBT blur 4 mm at 7.5 deg', 2*4*tan(7.5), 1.05)
chk('lesson mammo: DBT blur 4 mm at 25 deg', 2*4*tan(25), 3.7, 0.01)
chk('lesson mammo: 1/(2 tan 7.5)', 1/(2*tan(7.5)), 3.8, 0.01)
chk('lesson mammo: 1/(2 tan 25)', 1/(2*tan(25)), 1.1, 0.03)
chk('lesson mammo: DBT 15 x 0.095', 15*0.095, 1.425)
chk('lesson mammo: 2D+DBT', 1.425+1.45, 2.875)
chk('lesson mammo: ratio to 2D', 2.875/1.45, 1.98, 0.01)
chk('lesson mammo: parallax 12 mm', 12.0/(2*tan(15)), 22.4, 0.01)
chk('MCQ AEC exp(0.8 x 3) wrong option', math.exp(0.8*3), 11.0, 0.01)
chk('MCQ MGD wrong option K x (c+g)', K*(c+g), 7.5)
chk('MCQ Ug wrong f/M', 0.1/1.8, 0.056, 0.01)
chk('MCQ Ug wrong f x M', 0.1*1.8, 0.18)

print('ALL OK' if ok else 'SOME CHECKS FAILED')
raise SystemExit(0 if ok else 1)
