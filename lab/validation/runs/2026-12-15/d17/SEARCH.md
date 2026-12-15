# D-17 source search, 15 Dec 2026

Target: Ir-192 point source 1 cm under a water/air surface; dose in the top 5 mm of water at 2 cm sideways, as a ratio to unbounded water (engine: 0.922 +- 0.010). One web search, then five pages opened (abstract or free full text). No number is from memory.

| Source (opened) | Geometry | Number given | Match? |
|---|---|---|---|
| Limitations of the TG-43 formalism for skin HDR brachytherapy dose calculations (OSTI 22251193, abstract) | Superficial mould, 0.5 cm prescription depth; catheter on the skin; interstitial implant at 0.5 cm | Monte Carlo vs TG-43: about -3% (mould), under -1% (source on skin), -0.6% (implant, skin surface), Ir-192 | No. Depths differ, no lateral distance, skin surface value rather than a top-5 mm layer at 2 cm sideways |
| Fotina et al., J Contemp Brachytherapy 2018;10(1):73-84 (PMC5881600) | Patient plans (breast case); skin = 5 mm contraction of the contour | Skin D2cc TG-43 over MC: median 6% for Ir-192, up to 19%; local up to 20% away from the implant; MC type A under 1% within 5 cm | No. Patient geometry, no fixed source depth or lateral distance |
| Rossi et al., Phys Imaging Radiat Oncol 2024;32:100673 (PMC11616074) | Scalp mould, dwell points 10 mm from the surface of interest | TG-43 over MCNP: CTV median +9.6%, 10% to 23% across structures; MC type A at most 2% (k=1) | No. Mould and bone, not water/air with a single source |
| Amoush et al., Med Dosim 2013;38(2) (OSTI 22262807) | Near-catheter dose, 0.5 mm to 1 cm, no surface | Differences within 3% beyond 1.5 mm | No. Not a surface geometry |
| Fulkerson, Micka, DeWerd, Med Phys 2014;41(2):022103 (PMC3987645) | 50 kV electronic source, applicator at surface | Part I is not Ir-192 | No |

Notes: the published skin deficits are of the same sign as the engine's (TG-43 overestimates near the surface), but none states a ratio for a source 1 cm deep scored in a 5 mm layer 2 cm out. Nothing found tests the 0.93 gate either way.

Verdict: no matching reference found.
