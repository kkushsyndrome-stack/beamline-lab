"""Independent recomputation for the c_hp_reg review (examiner's own script)."""
import math
ok = True
def eq(name, a, b, tol=1e-6):
    global ok
    good = abs(a - b) <= tol * max(1, abs(b))
    ok &= good
    print(('ok   ' if good else 'FAIL ') + name, a, b)
# five-year rules
eq('lesson mean', sum([12,18,25,20,22])/5, 19.4)
eq('lesson alt mean', sum([16,18,25,20,24])/5, 20.6)
eq('lesson 9 mean', sum([30,22,18,16,12])/5, 19.6); eq('allow', 100-(22+18+16+12), 32)
eq('hrg-007 mean', sum([18,20,21,19,24])/5, 20.4)
# K-40
NA=6.02214076e23; yr=365.2422*86400; lam=math.log(2)/(1.248e9*yr)
a=1.17e-4*NA/39.0983*lam; eq('K40 Bq/g K', a, 31.7, 0.01)
w=39.0983/(39.0983+35.453); eq('K frac KCl', w, 0.524, 0.002); eq('KCl Bq/g', a*w, 16.6, 0.01)
eq('0.3 constraint', 4e-3*50, 0.2)
# records
eq('rec 2070', 2040+30, 2070); eq('rec 75', 1985+75, 2060); eq('rec les', max(2030+30,1980+75), 2060)
# distance
eq('alara', 2*0.5, 1.0); eq('alara far', 2*(0.5/1.0)**2*0.5, 0.25)
eq('hrg-018', 4*(0.5/1.5)**2*0.25, 0.1111, 1e-3); eq('lin', 4/3*0.25, 0.3333,1e-3); eq('cube', 4/27*.25, 0.0370,1e-2)
eq('hrg-019', 4.8*4, 19.2); eq('pct', 19.2/20*100, 96)
eq('preg les', 0.25*6.5, 1.625)
# p02
rem=26; proj=0.35/4*rem; eq('p02 proj', proj, 2.275); eq('p02 allowed wk', 1/rem, 0.03846,1e-3); eq('p02 4wk', 4/rem, 0.1538,1e-3)
eq('p02 fall %', (1-(1/rem)/(0.35/4))*100, 56.04, 1e-3)
# p03
b=1.2*40/60; f=1.2/9*40/60; eq('p03 b', b, 0.8); eq('p03 f', f, 0.08889,1e-3); eq('p03 annual', 12*b, 9.6); eq('p03 annual far', 12*f, 1.0667,1e-3)
eq('p03 48%', 12*b/20*100, 48); eq('p03 44%', f/0.2*100, 44.4,1e-2)
print('ALL OK' if ok else 'FAILURES')
