"""Fresh MC cases. From repo root: python lab/validation/runs/2026-12-26/layers/run_mc.py"""
from pathlib import Path
import json, time
import numpy as np
import transport as mc

OUT = Path(__file__).resolve().parent
CASES = [('lead',.468,2.,20.,1000000),('tungsten',.468,2.,20.,1000000)]
CASES += [(m,.468,2.,c,200000) for m in ('lead','tungsten') for c in (10.,30.)]
CASES += [(m,.316,.5,10.,200000) for m in ('lead','tungsten')]
with (OUT/'fresh_batches.jsonl').open('w') as batches, (OUT/'fresh_mc.jsonl').open('w') as results:
    for case,(mat,E,cm,concrete,N) in enumerate(CASES):
        means=[]; variances=[]; start=time.perf_counter(); batch_n=50000
        seeds=[]
        for batch in range(N//batch_n):
            seed=261226800+100*case+batch; seeds.append(seed)
            a,s=mc.shells(E,[(mat,cm),('concrete',concrete)],batch_n,np.random.default_rng(seed))
            means.append(float(a[0])); variances.append(float(s[0]**2))
            row=dict(case=case,batch=batch,seed=seed,N=batch_n,mean=means[-1],SE=float(s[0]))
            batches.write(json.dumps(row)+'\n'); batches.flush()
        mean=float(np.mean(means)); se=float(np.sqrt(sum(variances))/len(means))
        row=dict(case=case,inner=mat,E=E,cm=cm,concrete_cm=concrete,N=N,batch_N=batch_n,seeds=seeds,mean=mean,SE=se,CI95=[mean-1.96*se,mean+1.96*se],batch_mean_SE=float(np.std(means,ddof=1)/np.sqrt(len(means))),seconds=time.perf_counter()-start)
        results.write(json.dumps(row)+'\n'); results.flush(); print(json.dumps(row),flush=True)
