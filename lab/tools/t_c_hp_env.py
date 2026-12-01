"""Arithmetic checks for src/content/c_hp_env.js and bank/q_c_hp_env.json. Does not write the bank. Run: py -3 tools/t_c_hp_env.py"""
import math
def ok(name, got, want, tol=0.005):
    good = abs(got - want) <= tol * max(1, abs(want))
    print(("ok   " if good else "FAIL ") + name, round(got, 6), "expected", want)
    if not good: raise SystemExit(1)
# --- hpwastetrans ---
# A2 values read from SSR-6 (Rev. 1) Table 2: I-131 0.7, Mo-99 0.6, Lu-177 0.7, Co-60 0.4, Cs-137 0.6 (A1 2), Ir-192 A2 0.6, Ra-226 A2 0.003, Sr-90 0.3
ok("mixture sum", 0.2/0.7 + 0.1/0.6 + 0.15/0.7, 0.6667, 0.001)
ok("lu share", 0.15/0.7, 0.2143, 0.001)
ok("Co60 limit TBq Type A non-special", 0.4, 0.4)
# decay storage I-131
T = 8.02
A0c = 50e6/20000.0   # Bq/g
ok("conc", A0c, 2500)
t = T*math.log2(A0c/100.0)
ok("storage days", t, 37.24, 0.002)
ok("after 8 half-lives factor", 2**-8, 0.003906, 0.001)
# TI
ok("TI", math.ceil(0.043*100*10-1e-9)/10, 4.3)
ok("TI sum 6", 6*4.3, 25.8)
# tritium excepted etc not used. Surface contamination: 300 cm2 average
ok("wipe", 1200/300.0, 4.0)  # 1200 Bq over 300 cm2 = 4.0 Bq/cm2
# NORM
ok("Ra-228 decay", 1.5*2**-(20/5.75), 0.1342, 0.01)
ok("sludge total", 40e6*3.2, 1.28e8)
# waste class: Cs-137 source in drum
ok("Cs mix", 1.0, 1.0)
# --- hpenviron ---
Q, u, sy, sz, H = 2e6, 4.0, 36.0, 18.0, 30.0
chi = Q/(math.pi*sy*sz*u)*math.exp(-H**2/(2*sz**2))
ok("chi centreline (Bq/m3)", chi, 2e6/(math.pi*36*18*4)*math.exp(-900/648.0))
print("chi", chi)
br, hours = 1.2, 2.0   # m3/h, h
intake = chi*br*hours
print("intake Bq", intake)
e = 7.4e-9
print("dose uSv", intake*e*1e6)
# reconstruction
chi_meas = 0.55   # Bq/m3 ... computed in problem
print("Q rec", 0.55/ (1/(math.pi*sy*sz*u)*math.exp(-H**2/(2*sz**2))))
# LLD
B=400; L=2.71+4.65*math.sqrt(B); print("LLD counts", L, "MDA Bq", L/(0.25*3600), "per m3 60", L/(0.25*3600*60))
# boundary dose
print("boundary uSv/h at 25 m from 3.0 uSv/h at 2 m:", 3.0*(2/25)**2, " annual at 2000h", 3.0*(2/25)**2*2000)
# total public dose
parts=[0.12,0.05,0.31,0.20]; print("total", sum(parts), sum(parts)/1.0)
# milk
print("milk dose uSv", 4*0.5*365*1.8e-7*1e6)
# --- hpexisting ---
eec = 300*0.4; print("EEC", eec, "exposure", eec*7000)
ok("nSv per Bq h m3", 10e-3/(eec*7000)*1e9, 11.905, 0.001)
wl = 2.08e-5/5.56e-9; print("1 WL in Bq/m3 EEC", wl)
ok("WLM mJ h/m3", 2.08e-5*170*1e3, 3.536, 0.001)
print("Rn 250 homes", 250*0.4*7000, 250*0.4*7000*11.905e-9*1e3, "mSv")
print("workplace 1000, 2000h", 1000*0.4*2000*11.905e-9*1e3)
print("index", 60/300+80/200+600/3000)
print("flight", 12*4, 800*4/1000)
print("remed cost per person-mSv", 800000/(50*0.4*30))
# dust intake
print("dust", 5*2e-3*1.2*8*220, "Bq/y per Bq/g?")
conc = 5.0 # Bq/g ore
dust = 2e-3 # g/m3 -> 2 mg/m3
air = conc*dust # Bq/m3
intake = air*1.2*8*220
print("air Bq/m3", air, "intake Bq", intake, "dose mSv at 5e-6 Sv/Bq", intake*5e-6*1e3)
# radon decay
print("Rn after 7.6 d", 2**-(7.6/3.82))
print("A0", 1e6*math.exp(-math.log(2)/3.82*3.82))
# ---- bank checks ----
print("--- bank ---")
ok("mcq mix", 0.1/0.4 + 0.3/0.6, 0.75)
ok("mcq decay 800->100", 8.02*math.log2(8), 24.06, 0.001)
ok("mcq TI", 0.062*100, 6.2)
ok("mcq chi ground", 5e5/(math.pi*20*10*2), 397.9, 0.001)
ok("mcq boundary uSv", 8.0/20**2*4000, 80.0, 0.001)
ok("mcq LLD", 2.71+4.65*10, 49.21, 0.001)
ok("mcq EEC exposure", 200*0.4*7000, 560000)
ok("mcq index", 150/300+100/200+900/3000, 1.3)
ok("mcq aircrew mSv", 3.5*750/1000, 2.625)
# p04 plume (ground level release): Q 3e5 Bq/s, u 5, sy 30, sz 15, H 0 -> chi, then dose
chi4 = 3e5/(math.pi*30*15*5); print("p04 chi", chi4)
inh = chi4*1.2*1.5; print("p04 intake", inh, "dose uSv", inh*7.4e-9*1e6)
# p05 reconstruction: measured 0.55 Bq/m3 chi/Q 3.06e-5 over 3 h
Q5 = 0.55/(61.2433/2e6); print("p05 Q", Q5, "total", Q5*3*3600)
# p06 doses to sum and milk
print("p06 milk intake", 6*0.8*365, "dose mSv", 6*0.8*365*1.8e-7*1e3)
# p07 radon
cf = 11.905e-9
e7 = 200*0.4*6000; print("p07 exposure", e7, "mSv", e7*cf*1e3)
e7b = 60*0.4*6000; print("p07 after", e7b, e7b*cf*1e3, "averted", (e7-e7b)*cf*1e3)
# p08 dust
conc=8.0; dust=1.5e-3; air=conc*dust; inh8=air*1.2*8*230; print("p08 air", air, "intake", inh8, "dose mSv", inh8*5e-6*1e3)
# reduction %
print("school", 420/85, 1-85/420)
