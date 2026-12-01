"""Reviewer's independent recomputation of every number in package c_dm_iq (lessons and bank).
Run: py -3 tools/rv_c_dm_iq.py   (prints a table; writes nothing)."""
import math
from statistics import NormalDist

N = NormalDist()
out = []
def chk(name, got, stated, tol):
    ok = abs(got - stated) <= tol
    out.append(f"{'ok ' if ok else 'BAD'} {name}: computed {got:.6g}, stated {stated}")

# --- GSDF (DICOM PS3.14 Annex B); coefficients as printed in Annex B (checked against the table)
a, b, c, d, e, f, g, h, k, m = (-1.3011877, -2.5840191e-2, 8.0242636e-2, -1.0320229e-1, 1.3646699e-1,
                                2.8745620e-2, -2.5468404e-2, -3.1978977e-3, 1.2992634e-4, 1.3635334e-3)
def L_of_j(j):
    x = math.log(j)
    num = a + c*x + e*x**2 + g*x**3 + m*x**4
    den = 1 + b*x + d*x**2 + f*x**3 + h*x**4 + k*x**5
    return 10 ** (num / den)
A_, B_, C_, D_, E_, F_, G_, H_, I_ = (71.498068, 94.593053, 41.912053, 9.8247004, 0.28175407,
                                      -1.1878455, -0.18014349, 0.14710899, -0.017046845)
def j_of_L(L):
    y = math.log10(L)
    return A_ + B_*y + C_*y**2 + D_*y**3 + E_*y**4 + F_*y**5 + G_*y**6 + H_*y**7 + I_*y**8

# iqmetrics lesson
chk('contrast 20/100', 20/100, 0.20, 1e-9)
chk('CNR 20/8', 20/8, 2.5, 1e-9)
chk('CNR doubled dose', 2.5*math.sqrt(2), 3.5, 0.05)
chk('1/sqrt(1e4)', 1/math.sqrt(1e4), 0.01, 1e-9)
chk('1/sqrt(400)', 1/math.sqrt(400), 0.05, 1e-9)
chk('1/sqrt2', 1/math.sqrt(2), 0.71, 0.005)
chk('CT 10 HU at 200 -> 120 mAs', 10*math.sqrt(200/120), 12.9, 0.05)
chk('CT mAs for 7 HU', 200*(10/7)**2, 408, 0.5)
s = 0.2
chk('FWHM', 2*math.sqrt(2*math.log(2))*s, 0.47, 0.005)
chk('MTF 0.5 freq', math.sqrt(math.log(2)/(2*math.pi**2))/s, 0.94, 0.005)
chk('MTF 0.1 freq', math.sqrt(math.log(10)/(2*math.pi**2))/s, 1.71, 0.005)
chk('1/FWHM', 1/(2.3548*s), 2.1, 0.05)
chk('MTF at 1/(2 pi s)', math.exp(-2*math.pi**2*s**2*(1/(2*math.pi*s))**2), 0.61, 0.005)
chk('1/(2 pi s)', 1/(2*math.pi*s), 0.80, 0.005)
chk('Nyquist 0.2', 1/(2*0.2), 2.5, 1e-9)
chk('Nyquist 0.15', 1/(2*0.15), 3.33, 0.005)
chk('NPS white', 12**2*0.15**2, 3.24, 1e-9)
chk('band area', (1/0.15)**2, 44.4, 0.05)
chk('integral', 3.24*(1/0.15)**2, 144, 1e-6)
neq = 0.45**2/7.0e-6
chk('NEQ', neq, 28900, 50)
chk('DQE', neq/(30000*2.5), 0.39, 0.005)
chk('NEQ half kerma', neq/2, 1.45e4, 100)
chk('NEQ step DQE*qKa half (corrected text 1.45e4; original 0.39*3.75e4 = 1.46e4 was printed 1.4e4)', (neq/75000)*3.75e4, 1.45e4, 100)
chk('disc area 4 mm', math.pi*2**2, 12.6, 0.05)
chk('Rose fluence', (5/(0.05*math.sqrt(math.pi*4)))**2, 800, 5)
chk('AUC d1', N.cdf(1/math.sqrt(2)), 0.76, 0.005)
chk('AUC d2', N.cdf(2/math.sqrt(2)), 0.92, 0.005)
z = N.inv_cdf(0.84)
chk('z(0.84)', z, 0.994, 0.0006)
chk('dprime', 2*z, 1.99, 0.005)
chk('AUC 1.406', N.cdf(1.406), 0.920, 0.0005)
pts = [(0, 0), (0.10, 0.55), (0.30, 0.80), (0.60, 0.95), (1, 1)]
chk('trapezoid AUC', sum((x2-x1)*(y1+y2)/2 for (x1, y1), (x2, y2) in zip(pts, pts[1:])), 0.815, 1e-9)
chk('sens', 45/50, 0.90, 1e-9); chk('spec', 80/100, 0.80, 1e-9); chk('PPV sample', 45/65, 0.69, 0.005)
chk('PPV 5% (0.9,0.8)', 0.9*50/(0.9*50+0.2*950), 0.19, 0.005)
chk('prevalence sample', 50/150, 0.33, 0.005)
chk('PPV 5% (0.84,0.84)', 42/(42+152), 0.22, 0.005)
chk('wp01 factor', (5/3)**2, 2.78, 0.005)
chk('wp01 kerma', 2*(5/3)**2, 5.6, 0.05)
chk('wp01 linear mistake', 2*5/3, 3.3, 0.05)
chk('wp01 b factor', (10/7)**2, 2.04, 0.005)

# imageproc
chk('8 bit', 2**8, 256, 0); chk('12 bit', 2**12, 4096, 0); chk('14 bit', 2**14, 16384, 0)
p = 400/512
chk('ray spacing', p, 0.78, 0.005); chk('fs', 1/p, 1.28, 1e-9); chk('fN', 1/(2*p), 0.64, 1e-9)
chk('alias', abs(1.2 - 1/p), 0.08, 1e-9); chk('alias period', 1/abs(1.2-1/p), 12.5, 1e-6)
chk('grey 180 HU', (180+135)/350*255, 230, 0.5)
chk('grey from level', (180-40)/350*255, 102, 0.5)
chk('grey 60 HU', (60+135)/350*255, 142, 0.5)
chk('HU per grey', 350/256, 1.37, 0.005)
chk('zoom pixel', 400/1024, 0.39, 0.005)
chk('views', math.pi/2*512, 804, 0.5)
chk('OSEM', 8*3, 24, 0)
chk('lum ratio dark', 400/0.4, 1000, 0); chk('lum ratio amb', 400.8/1.2, 334, 0.5)
chk('distractor 500', 400/0.8, 500, 0); chk('distractor 250', 400/1.6, 250, 0)
for jj, Ls in ((1, 0.0500), (100, 1.8508), (500, 119.13), (1023, 3993.4)):
    chk(f'GSDF L({jj})', L_of_j(jj), Ls, 0.0006*Ls)
for Lv, js in ((0.5, 46.5), (0.75, 60.3), (450, 690.2), (450.25, 690.3)):
    chk(f'GSDF j({Lv})', j_of_L(Lv), js, 0.06)
chk('span dark', j_of_L(450)-j_of_L(0.5), 643.7, 0.1)
chk('span room', j_of_L(450.25)-j_of_L(0.75), 630.0, 0.1)
chk('JND/step room', (j_of_L(450.25)-j_of_L(0.75))/255, 2.5, 0.05)
chk('JND/step dark', (j_of_L(450)-j_of_L(0.5))/255, 2.5, 0.05)
chk('ratio dark', 450/0.5, 900, 0); chk('ratio room', 450.25/0.75, 600, 0.5)
chk('JND loss fraction', 1-(j_of_L(450.25)-j_of_L(0.75))/(j_of_L(450)-j_of_L(0.5)), 0.02, 0.003)

# imageoptim
chk('FOM A', 4/100, 0.040, 1e-9); chk('FOM B', 3.24/70, 0.046, 0.0005)
chk('FOM ratio', (3.24/70)/(4/100), 1.16, 0.005)
chk('B at CNR 2', 70*(2/1.8)**2, 86, 0.5)
chk('noise 25% target', 1/math.sqrt(1.25), 0.89, 0.005)
chk('CT 12->9', (12/9)**2, 1.78, 0.005)
chk('40% cut', 1/math.sqrt(0.6), 1.29, 0.005)
chk('half slice', math.sqrt(2), 1.41, 0.005)
chk('paed exp(2)', math.exp(0.2*10), 7.4, 0.05)
chk('NM dose 370', 370*0.02, 7.4, 1e-9); chk('NM dose 185', 185*0.02, 3.7, 1e-9)
chk('0.7 activity time', 1/0.7, 1.43, 0.005)
chk('TOF dx cm', 2.998e10*500e-12/2, 7.5, 0.05)
chk('TOF gain', 35/7.5, 4.7, 0.05)
chk('paed 25 kg', 3.0*25, 75, 0)
chk('10 min noise +', math.sqrt(2)-1, 0.41, 0.005)
chk('wp06 a', 12*0.6, 7.2, 1e-9); chk('wp06 b', 11*math.sqrt(12/7.2), 14.2, 0.05)
chk('wp06 c', 12*(11/10.5)**2, 13.2, 0.05); chk('wp06 d', 12*(11/10.5)**2/7.2, 1.83, 0.005)
chk('wp07 adult', 2.5*math.exp(4), 136, 0.6); chk('wp07 child', 2.5*math.exp(2), 18.5, 0.05)
chk('wp07 ratio', math.exp(2), 7.4, 0.05); chk('wp07 noise', 1/math.sqrt(math.exp(2)), 0.37, 0.005)
# added by review: geometric unsharpness and air-gap example
chk('Ug 0.6 mm focal spot, OID 10, SID 100', 0.6*10/90, 0.067, 0.0005)
chk('magnification 100/90', 100/90, 1.11, 0.005)
print('\n'.join(out))
print(f"{sum(1 for o in out if o.startswith('BAD'))} discrepancies in {len(out)} checks")
