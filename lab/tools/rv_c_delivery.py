"""Independent recomputation of every number in package c_delivery (review pass).
Run: py -3 tools/rv_c_delivery.py"""
import math, statistics as st, itertools
import numpy as np
R = math.radians
def p(*a): print(*a)

# --- MCQ numerics
p('del-008', math.sqrt(1+9+4))
p('del-009 factor', (100/103)**2, 'MU rise %', ((103/100)**2-1)*100, 'dose fall %', (1-(100/103)**2)*100, 'gap/Feff', 3/97*100)
p('del-010', 150*math.sin(R(1)), 'x', 150*0.01, 150*2*math.sin(R(1)))
p('del-019', 3/math.sqrt(4))
p('del-020', 120*math.sin(R(1.5)), 'dist for 1.9 mm:', 1.9/math.sin(R(1.5)))
p('del-021', 30*1.8, 7*1.8, 23*1.8)
p('del-030', math.sqrt(4+9+2.25), math.sqrt(4+2.25))
p('del-031', 2.5*2+0.7*3, 2*3+0.7*0, 2.5*(2+3), 0.7*2+2.5*3)
# gating: x=(A/2)(1-cos th) <= w
def duty(A, w):
    c = 1-2*w/A
    return 2*math.acos(c)/(2*math.pi)
p('del-032 duty', duty(20,5), 60/duty(20,5), 'p08 duty', duty(16,4))
# --- p01
fe, dm, g = 92.0, 2.0, 8.0
f = ((fe+dm)/(fe+dm+g))**2
Dmax = 300/0.9
p('p01 Dmax', Dmax, 'f', f, 'MU', Dmax/f, 'inc %', (1/f-1)*100)
# --- p02
T = 1.2093/1.2493; d = (120/360)*(1-T)
p('p02 T', T, 'deficit', d, 'dose', 78*(1-d), 'short', 78*d, 'MUscale', 1/(1-d))
# --- p03
sa_ = 3/math.sqrt(4); mb = 2.5*3+0.7*3; ma = 2.5*sa_+0.7*3
vb = 4/3*math.pi*(20+mb)**3/1000; va = 4/3*math.pi*(20+ma)**3/1000
p('p03', sa_, mb, ma, (mb-ma), (mb-ma)/mb, vb, va, va/vb)
# --- p04
per = (1.90+2.10+2.00+1.80)/4; w = 0.85/3+2*per/3
p('p04', per, w, 33*w, 33*w/6600*100, 7*w, 7*w/6600*100, 'equal-weight', (0.85+1.9+2.1+2.0+1.8)/5)
# --- p05
t = np.array([1.0,-2.0,0.5]); p('p05 trans', np.linalg.norm(t))
node = np.array([80.,120.,30.])
def Rx(a): c,s=math.cos(a),math.sin(a); return np.array([[1,0,0],[0,c,-s],[0,s,c]])  # about lateral
def Ry(a): c,s=math.cos(a),math.sin(a); return np.array([[c,0,s],[0,1,0],[-s,0,c]])  # about longitudinal (y)
def Rz(a): c,s=math.cos(a),math.sin(a); return np.array([[c,-s,0],[s,c,0],[0,0,1]])  # about vertical
yaw, roll = R(2.0), R(1.5)
p('yaw small', math.hypot(80,120)*yaw, 'roll small', math.hypot(80,30)*roll)
for sy, sr in itertools.product([1,-1],[1,-1]):
    for order in ('yaw then roll','roll then yaw'):
        if order=='yaw then roll': M = Ry(sr*roll) @ Rz(sy*yaw)
        else: M = Rz(sy*yaw) @ Ry(sr*roll)
        dv = M@node - node
        p(order, sy, sr, np.round(dv,2), round(np.linalg.norm(dv),2))
# --- p06
data = {'A':[1.0,2.5,0.5,3.0,1.5],'B':[-2.0,-0.5,-3.5,-1.0,-2.5],'C':[0.5,-1.5,1.0,-0.5,2.0],
        'D':[3.5,1.5,2.5,4.0,2.0],'E':[-1.0,0.5,-2.0,1.5,-0.5],'F':[0.0,1.0,-1.0,2.0,-2.0]}
means = {k: st.mean(v) for k,v in data.items()}
sds = {k: st.stdev(v) for k,v in data.items()}
M = st.mean(means.values()); Sig = st.stdev(means.values()); sig = math.sqrt(st.mean([s*s for s in sds.values()]))
p('p06 means', means); p('sds', {k: round(v,3) for k,v in sds.items()})
p('M', M, 'Sigma (n-1)', Sig, 'Sigma (pop)', st.pstdev(means.values()), 'sigma', sig, 'margin', 2.5*Sig+0.7*sig)
allv = [x for v in data.values() for x in v]; p('SD of all 30', st.stdev(allv))
# --- p07
S = math.sqrt(1.8**2+2.5**2+1.5**2); s = math.sqrt(2.0**2+2.5**2); sp = 3.2
p('p07', S, s, 2.5*S+0.7*s, 1.64*(math.sqrt(s*s+sp*sp)-sp), 2.5*S+1.64*(math.sqrt(s*s+sp*sp)-sp), 2.5**2/(1.8**2+2.5**2+1.5**2))
# --- p08
duty8 = duty(16,4); beam_on = 800/600*60; win = duty8*4.0; eff = win-0.2
p('p08', duty8, beam_on, win, eff, beam_on/eff, beam_on/eff*4.0, beam_on/eff*4.0/beam_on)
# --- p09
def ell(a,b,c): return 4/3*math.pi*a*b*c
gtv = ell(10,10,10); itv = ell(17,12,11.5); gat = ell(12,10.5,10.4)
p('p09', gtv, itv, itv/gtv, gat, gat/gtv, 1-gat/itv)
# --- lessons
p('L pos couch', 150*math.sin(R(1)))
p('L pos skin', math.sqrt(9+4+1), math.sqrt(16+4+1), 'sum 6')
p('L pos electron', (94/102)**2)
p('L igrt NAL', 3/2, 2.5*3+0.7*3, 2.5*1.5+0.7*3)
p('L igrt yaw', math.hypot(80,120)*math.tan(R(2.0)), math.hypot(80,120)*R(2.0))
p('L igrt CTDI', 0.85/3+2*1.95/3, 30*1.8, 7*1.8)
p('L motion', math.sqrt(4+9+2.25), 2.5*2+0.7*3, math.sqrt(1.8**2+2.5**2+1.5**2), math.sqrt(4+6.25), 2.5*3.4+0.7*3.2)
p('L interplay', 10/25, 10/25/4, math.pi*10/4)
p('L gating', duty(16,4), 80/(duty(16,4)*4-0.2)*4)
p('ITV', itv/gtv, gat/gtv)
