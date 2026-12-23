# D-17: the dose near the skin against a second photon code (23 December 2026)

Quantity: Ir-192 line source along z, 1 cm under a flat surface; kerma with the surface over kerma without it, in the top 5 mm by
distance sideways ("side") and straight below the source ("down"). The rule, the histories and the seeds were written down before
the confirming runs. Commands are run in lab/; R is ref_bench_engine.txt, N is ref_bench_nist.txt.

| File | Command | Role |
|---|---|---|
| ref_test.txt | `node tools/ref_line_photon.mjs test` | the second code checked by itself |
| ref_zehtabian.txt | `node tools/ref_line_photon.mjs zehtabian 1920000 231223` | the second code against print; rule: V(28,2), 2 to 5 cm, each within 0.3 percentage points |
| ref_bench_engine.txt | `node tools/ref_line_photon.mjs bench 2400000 231224 engine cone` | the reference R |
| ref_bench_nist.txt | `node tools/ref_line_photon.mjs bench 2400000 231225 nist cone` | the same with NIST mu_en |
| ref_bench_nist_thomson.txt | `node tools/ref_line_photon.mjs bench 2400000 231228 nist thomson` | the same with free-electron coherent angles |
| skin_paired.txt | `node tools/skin_paired.mjs 12000000 231226 R N` | the engine; rule: within 0.004 at 2 cm sideways, chi-squared below 26 |
| skin_paired_nocoh.txt | `node tools/skin_paired.mjs 12000000 231227 R N nocoh` | deliberate fault: must fail to be of use |
| ref_bench_engine_absorb.txt | `node tools/ref_line_photon.mjs bench 2400000 231229 engine absorb` | the second code with the same fault, run afterwards |
| skin_paired_seed2.txt | `node tools/skin_paired.mjs 12000000 241224 R N` | the engine again, 24 December 2026, same rule; this is also the seed of the one repeat allowed after a change of the engine |
| skin_paired_cohforward.txt | `... 241225 R N cohforward` | fault: a coherent event changes nothing |
| skin_paired_thomson.txt | `... 241226 R N thomson` | fault: free-electron angles for coherent scattering |
| skin_paired_bound.txt | `... 241227 R N bound` | no fault: the option boundIncoh (D-16) |
| skin_paired_mu102.txt | `... 241228 R N mu102` | fault: attenuation 2 % high |
| skin_paired_kn095.txt | `... 241229 R N kn095` | fault: Compton share 5 % low |

- The second code passed on Zehtabian et al. 2013, Table 4b. The engine passed. The deliberate fault failed both parts of the rule.
- After the confirming runs the meaning of the option `absorb` in ref_line_photon.mjs was corrected (the energy of a coherent
  event is left behind, as in the engine before 14 December 2026). A repeat of the reference R gave the same output, line for line.
- Surface over water at 2 cm sideways: 0.910 in the 14 cm bench. With unlimited water on the other sides 0.882 (deposit as the
  engine), 0.876 (NIST mu_en), 0.874 (NIST mu_en, free-electron coherent angles).
- 24 December 2026: the second seed gives 0.9110 +- 0.0007, chi-squared 10.8. The recorded run, repeated after the variants were
  added to skin_paired.mjs, gave the same output apart from the time.
- What the rule sees (difference at 2 cm, chi-squared against R): nocoh -0.0057, 285; kn095 +0.0041, 121; mu102 -0.0007, 46: all
  fail. cohforward +0.0015, 19 and thomson -0.0003, 19 pass: the coherent angles are hardly tested. bound -0.0028, 70 fails although
  it is nearer to NIST mu_en; against N it gives chi-squared 48, so NIST mu_en alone does not make a matching reference for it: the
  interaction shares differ. At 60 keV the option absorbs 0.073 of mu, the reference (Klein-Nishina share) 0.047. The Compton angles
  hardly matter. Trial versions of the second code (not kept here, so not evidence for the register) gave chi-squared 7 to 14 with
  the XCOM incoherent share, its own deposit and Klein-Nishina angles, 4 to 13 with S(x,Z) angles as well, and 25 to 50 with S(x,Z)
  angles and its own deposit but Klein-Nishina shares.
- The two codes share no file, but the Klein-Nishina and coherent routines of the second are the engine's formulas written out again.
