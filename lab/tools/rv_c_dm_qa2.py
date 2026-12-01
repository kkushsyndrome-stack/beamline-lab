# Independent recomputation for c_dm_qa2 (examiner's check). Does not read or write the bank.
import math, statistics as st
L2 = math.log(2)
print('Cs-137 per year', 0.5**(1/30.018), 0.5**(1/30.1))
a = 185*0.5**(100/271.74); print('Co-57 (271.74 d)', a, 185*0.5**(100/272), (140.9-185*0.5**(100/272))/(185*0.5**(100/272))*100)
T = 6.0067
for t, r in ((12,252),(24,59.2),(48,3.90)):
    e = 1000*0.5**(t/T); print('lin', t, t/T, e, (r-e)/e*100)
xbar = 10180; chi = 15.47; print('chi s', math.sqrt(chi*xbar/9), math.sqrt(xbar))
try:
    from scipy.stats import chi2
    print('chi2 9dof 5/95', chi2.ppf(.05,9), chi2.ppf(.95,9), 'p', chi2.sf(chi,9))
except Exception as e: print('no scipy', e)
print('window15', 140.5*.925, 140.5*1.075, 'w20', 140.5*.9, 140.5*1.1, 'w30', 140.5*.85, 140.5*1.15, 'w10', 140.5*.95, 140.5*1.05)
print('IU', 100*200/2100, 100*100/2100, 200/1050*100, 200/1150*100, 100*200/4200)
print('COR', 0.8*4.8)
# PET
Tf = 109.734; print('F18 min from LNHB 1.8289 h', 1.8289*60)
f = 0.5**(45/Tf); A = 62.5*f; c = A/6000*1000; print('PET', 45/Tf, f, A, c, 7.55/c, (7.55/c-1)*100)
print('5 min', 1-0.5**(5/Tf), 'true 50 min', c*0.5**(5/Tf), 7.55/(c*0.5**(5/Tf)))
Tt,S,R=200,80,60; print('SF', S/(Tt+S), 'NEC1', Tt**2/(Tt+S+R), 'NEC2', Tt**2/(Tt+S+2*R), 'T-R', Tt-R)
# qaprogram
print('hours', 10*250/60)
b = [2.51,2.49,2.52,2.50,2.48,2.51,2.50,2.53,2.49,2.50]; m = st.mean(b); s = st.stdev(b); print('chart', m, s, st.pstdev(b))
print(' 2s', m-2*s, m+2*s, '3s', m-3*s, m+3*s, 'tol', m*.95, m*1.05)
for x in (2.52,2.54,2.58): print(' z', x, (x-m)/s, (x/m-1)*100)
def tail(z): return 2*(1-0.5*(1+math.erf(z/math.sqrt(2))))
print(' p3', tail(3), 1/tail(3), 'p2', tail(2), 1/tail(2))
# 'lesson' baseline stated as mean 2.503, s 0.0149
print('kV', 80*1.05, 85/80, 85*.99, 85*1.01, 85*(1-.015), 85*1.015)
r = [1.02,1.00,1.03,0.99,1.01]; print('CV', st.mean(r), st.stdev(r), st.stdev(r)/st.mean(r)*100)
print('n', 1.96**2*.25/.1**2)
d = sorted([48,52,55,50,58,61,47,53,66,49,57,54,51,63,56,52,59,50,68,55]); print(d, len(d))
print('median', st.median(d), 'mean', st.mean(d), 'sd', st.stdev(d), 'se', st.stdev(d)/math.sqrt(20))
pos = .75*19; i = int(pos); print('p75', d[i]+(pos-i)*(d[i+1]-d[i]), 'pos', pos, 'midrange', (d[0]+d[-1])/2, '>60', sum(x>60 for x in d), 54.5/60)
print('dose', 420*.014, 600*.0057, 420*.014+600*.0057, 600*.014, 650*.015, 250*.019, 250*.019*1)
print('range of NM', 600*.0057, 800*.0057, 250*.019, 370*.019)
# additions after review
print('uptake', 100*(8700-1200)/(30200-1200), 'sigma net', math.sqrt(8700+1200), math.sqrt(8700+1200)/7500*100)
print('1 cm at 25 cm', ((26/25)**2-1)*100, (1-(25/26)**2)*100, '1 cm at 25', ((25/24)**2-1)*100)
print('iu noise only: +/-4 sigma at 1%', 100*0.04)
print('n round up', math.ceil(1.96**2*.25/.1**2))
