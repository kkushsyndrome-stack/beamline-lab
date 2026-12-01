"""Independent re-derivation of the numbers in bank/q_c_professional_b.json and src/content/c_professional_b.js (review script).
Run: py -3 tools/rv_c_professional_b.py"""
import math
from statistics import NormalDist, mean, stdev
N = NormalDist()
def p(*a): print(*a)
# MCQ
p('001 sd/rate', math.sqrt(2500), 2500/10, math.sqrt(2500)/10, 100*50/2500)
p('005 PPV', .9*.1/(.9*.1+.2*.9), ' at 50%:', .45/(.45+.1))
p('007 R2', .81)
p('008', .95**20, 1-.95**20, .05/20)
p('010 quad', math.hypot(1, 1))
p('011 Nyq', 1/(2*.5))
p('019', 400*8/(.8*1000))
p('022', 512*512*2*150/1e6, 512*512*150/1e6, 512*512*4*150/1e6)
p('026 Dice', 2*32/(36+40), 32/(36+40-32))
p('029 acc', 380/400, 'NPV', 380/400)
# p01
Rg, Rb = 1800/60, 400/200
var = Rg/60+Rb/200
p('p01 net', Rg-Rb, var, math.sqrt(var), math.sqrt(var)/(Rg-Rb)*100)
r = math.sqrt(Rg/Rb); tg = 250*r/(1+r); tb = 250-tg
p('p01 split', r, tg, tb, math.sqrt(Rg/tg+Rb/tb), math.sqrt(Rg/tg+Rb/tb)/28*100, math.sqrt(Rg/125+Rb/125))
# brute force the optimum
best = min(((math.sqrt(Rg/t+Rb/(250-t)), t) for t in [x/10 for x in range(10, 2490)]))
p('p01 brute', best)
# p02
sens, spec = 40/50, 42/50
p('p02', sens, spec, 40/48, 82/100, sens*.1/(sens*.1+(1-spec)*.9))
d = N.inv_cdf(sens)-N.inv_cdf(1-spec); p('p02 dprime', N.inv_cdf(.8), N.inv_cdf(.16), d, N.cdf(d/math.sqrt(2)))
# p03
z = 1.96+.842
n = z**2*(.7*.3+.8*.2)/.1**2; p('p03', z, z*z, n, math.ceil(n), math.ceil(n)/.9, math.ceil(math.ceil(n)/.9), 4*z*z/math.log(.7)**2)
# exact z
z2 = N.inv_cdf(.975)+N.inv_cdf(.8); p('p03 exact z', z2, z2**2*.37/.01, 4*z2**2/math.log(.7)**2)
# p04
sem = .006/math.sqrt(10); t = .012/sem; hw = 2.262*sem
p('p04', sem, t, hw, 1.012-hw, 1.012+hw)
# fraction of individual daily readings above 1.020 if Gaussian mean 1.012 sd .006
p('p04 individual >1.02', 1-N.cdf((1.02-1.012)/.006), (1.02-1.012)/.006)
# p05
p('p05', -250+300*.977, -250+200*.977, 87.5+40*2.5, 120*2.5, 100*2.5, 80*2.5, 120*100*80, 120*100*80*4/1e6, 52300*.0012, 72.4/.0012, 72.4/65535, 72.4/.001)
# p06
p('p06', 4*9*3, 3*7*6, 5*8*2, 3*7*2, 4*9*1)
# p07
TP, FP, FN = 21, 19, 7; TN = 400-TP-FP-FN
p('p07', TN, TP/28, TN/372, TP/40, (TP+TN)/400, 372/400, 360/400)
# p08
dd = [0.91, 0.88, 0.85, 0.90, 0.79, 0.92, 0.87, 0.84, 0.89, 0.93, 0.81, 0.88]
m, s = mean(dd), stdev(dd); se = s/math.sqrt(12)
p('p08', sum(dd), m, s, se, 2.201*se, m-2.201*se, m+2.201*se, 'one-sided 95% lower bound (t=1.796):', m-1.796*se)
# lessons
p('L HVL', math.log(2)/.05, math.exp(-.5))
p('L PPV1%', .9*.01/(.9*.01+.1*.99))
p('L net', 900/100-100/100, math.sqrt(900/100**2+100/100**2), math.sqrt(900/100**2+100/100**2)/8*100)
p('L SEM', .5/3)
p('L 2x2', (18/60)/(9/60), (18/42)/(9/51))
E = [[60*27/120, 60*93/120]]*2
chi = sum((o-e)**2/e for row_o, row_e in zip([[18, 42], [9, 51]], E) for o, e in zip(row_o, row_e)); p('L chi2', chi, math.erfc(math.sqrt(chi/2)))
# Yates
chiy = sum((abs(o-e)-.5)**2/e for row_o, row_e in zip([[18, 42], [9, 51]], E) for o, e in zip(row_o, row_e)); p('L chi2 Yates', chiy, math.erfc(math.sqrt(chiy/2)))
p('L events', 4*(1.96+.842)**2/math.log(.7)**2, 'MiB', 2**20/1e6, 'ctset', 512*512*2*150/1e6)
p('L transfer', 1.2e9*8/(.7*1e9), 'x', -250+300*.977)
pp = 80+.2*1200+150+20*150; p('L storage', pp, 1500*pp/1e6, 1500*pp/2e6, 1500*pp/2e6*10, 1500*pp/2e6*30, 4*8)
p('L grad', .8-.1*.5, (3*3*16+1)*32, 300*.7, 300*.15, 2*38/95, 38/57)
p('L chi-tail t crit', 'Bayes 8.3', 'Poisson>20')
