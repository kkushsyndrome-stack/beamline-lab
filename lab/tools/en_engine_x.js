/* Beamline engine: Monte Carlo transport of photons, electrons, positrons and protons on a 2D grid.
 *
 * Geometry: cells in (x, y), uniform along z. Directions are 3D, so scattering is 3D; the map is the
 * central plane of a beam that is uniform along z. Each cell holds a material, a magnetic field along z
 * and an optional scoring region.
 *
 * Physics, and where it is approximate:
 *   Photons   total attenuation from the NIST X-ray mass attenuation tables (read from physics.nist.gov
 *             on 28 and 29 Nov 2026); Compton from the Klein-Nishina formula for free electrons; pair
 *             production as the remainder above 1.022 MeV; everything else treated as photoelectric
 *             absorption (so Rayleigh scattering is absorbed, and fluorescence is not emitted).
 *   Electrons collision losses from the Bethe formula (ICRU 37 form) with the Sternheimer-Peierls density
 *             effect: collisions that give an atomic electron more than DCUT are followed one by one as
 *             delta rays (Moller cross-section) and the rest is a continuous loss at the restricted
 *             stopping power; discrete bremsstrahlung from the screened Bethe-Heitler cross-section with
 *             a Coulomb correction; Gaussian multiple scattering (Highland) with a path-length correction.
 *             No energy-loss straggling below DCUT.
 *   Positrons as electrons with the positron collision formula and the Bhabha cross-section; two
 *             0.511 MeV photons at rest (no annihilation in flight).
 *   Protons   continuous slowing down with the Bethe formula (no shell, Barkas or Bloch corrections),
 *             Gaussian energy straggling (Bohr), Highland multiple scattering, and a simple nuclear
 *             model: a constant inelastic interaction length per element, after which one secondary
 *             proton is followed and the rest of the energy is booked as neutrons and gammas that are
 *             not followed.
 *   Fields    charged particles turn about z in cells with a magnetic field; the step is the chord of
 *             the arc. Synchrotron radiation is ignored.
 */
(function (root) {
  'use strict';

  const ME = 0.51099895;                 // electron rest energy, MeV
  const MP = 938.27208816;               // proton rest energy, MeV
  const NA = 6.02214076e23;
  const RE = 2.8179403262e-13;           // classical electron radius, cm
  const ALPHA = 7.2973525693e-3;
  const K_COL = 2 * Math.PI * RE * RE * ME * NA;   // 0.1535 MeV cm2/mol
  const K_RAD = 4 * ALPHA * RE * RE;               // cm2 per atom
  const KAPPA = 2.99792458;              // turning rate, rad/cm, per tesla and per MeV/c of momentum

  const PCUT = 0.010;                    // photons below this are absorbed locally, MeV
  const ECUT = 0.030;                    // electrons below this stop locally, MeV
  const HCUT = 1.0;                      // protons below this stop locally, MeV
  const OPT = root.EN_OPTS || {};
  const KC = OPT.KC !== undefined ? OPT.KC : 0.010;                      // bremsstrahlung photons below this are a continuous loss, MeV
  const DCUT = OPT.DCUT !== undefined ? OPT.DCUT : 0.030;                    // collisions that transfer more than this make a delta ray, MeV
  const F_ELOSS = OPT.F_ELOSS !== undefined ? OPT.F_ELOSS : 0.08;                  // largest fractional energy loss in one electron step
  const TH_MAX = 0.30;                   // largest multiple-scattering width in one electron step, rad
  const DPHI = 0.08;                     // largest turn in a magnetic field in one step, rad
  const TURN_MAX = 60;                   // a particle that has turned this far (rad) is circling: stop following it
  const NUC_LOCAL = 0.1;                 // share of the energy not given to the secondary proton that stays in the cell

  const NG = 240, EMIN = 1e-3, EMAX = 30;
  const LOG0 = Math.log(EMIN), INV_DLOG = (NG - 1) / (Math.log(EMAX) - LOG0);
  const EGRID = new Float64Array(NG);
  for (let i = 0; i < NG; i++) EGRID[i] = Math.exp(LOG0 + i / INV_DLOG);

  const NP = 200, PMIN = HCUT, PMAX = 330;          // proton energy grid, MeV
  const LOGP0 = Math.log(PMIN), INV_DLOGP = (NP - 1) / (Math.log(PMAX) - LOGP0);
  const PGRID = new Float64Array(NP);
  for (let i = 0; i < NP; i++) PGRID[i] = Math.exp(LOGP0 + i / INV_DLOGP);

  // Scoring: regions 1..NREG are set by the caller in W.reg; region 0 collects what leaves the bench.
  // Channels per region: 0 total, 1..4 by particle (photon, electron, positron, proton), 5..8 by source tag,
  // 9.. by particle and tag together (9 + 4 * particle + tag).
  const NREG = 15, NTAG = 4, NCH = 5 + NTAG + 4 * NTAG, NSPEC = 120;
  const NCS = 100;                       // bins of the energy spectrum scored where particles reach a collector
  const BATCH = 500;

  // Z/A from the NIST X-ray mass attenuation tables, table 1.
  const Z_OVER_A = { 1: 0.99212, 6: 0.49954, 7: 0.49976, 8: 0.50002, 11: 0.47847, 12: 0.49373, 13: 0.48181,
    14: 0.49848, 15: 0.48428, 16: 0.49897, 17: 0.47951, 18: 0.45059, 19: 0.48595, 20: 0.49903, 26: 0.46556, 29: 0.45636, 32: 0.44071, 74: 0.40250,
    82: 0.39575, 83: 0.39717 };
  // Nuclear interaction lengths, g/cm2 (Particle Data Group values, recalled); other elements use 35 A^(1/3).
  // Hydrogen has no inelastic channel below the pion threshold.
  const LAMBDA_NUC = { 1: Infinity, 6: 85.8, 7: 89.7, 8: 90.2, 13: 107.2, 14: 108.4, 18: 119.7, 26: 132.1, 29: 137.3,
    74: 191.9, 82: 199.6 };

  // "energy(MeV) mu/rho(cm2/g)" pairs from the NIST tables, 10 keV to 20 MeV, absorption edges kept.
  const ELEMENT_MU = {
    8: '0.01 5.952;0.015 1.836;0.02 0.8651;0.03 0.3779;0.04 0.2585;0.05 0.2132;0.06 0.1907;0.08 0.1678;0.1 0.1551;0.15 0.1361;0.2 0.1237;0.3 0.107;0.4 0.09566;0.5 0.08729;0.6 0.0807;0.8 0.07087;1 0.06372;1.25 0.05697;1.5 0.05185;2 0.04459;3 0.03597;4 0.031;5 0.02777;6 0.02552;8 0.02263;10 0.02089;15 0.01866;20 0.0177',
    32: '0.01 37.42;0.0111031 28.11;0.0111031 198.1;0.015 91.52;0.02 42.22;0.03 13.85;0.04 6.207;0.05 3.335;0.06 2.023;0.08 0.9501;0.1 0.555;0.15 0.2491;0.2 0.1661;0.3 0.1131;0.4 0.09327;0.5 0.08212;0.6 0.07452;0.8 0.06426;1 0.05727;1.25 0.05101;1.5 0.04657;2 0.04086;3 0.03524;4 0.03275;5 0.03158;6 0.03107;8 0.03103;10 0.03156;15 0.0334;20 0.03528',
    83: '0.01 136;0.0134186 64.91;0.0134186 156;0.015 116;0.0157111 102.7;0.0157111 141.6;0.0160457 135.1;0.0163875 128.2;0.0163875 147.8;0.02 89.52;0.03 31.52;0.04 14.95;0.05 8.379;0.06 5.233;0.08 2.522;0.0905259 1.856;0.0905259 7.38;0.1 5.739;0.15 2.082;0.2 1.033;0.3 0.4163;0.4 0.2391;0.5 0.1656;0.6 0.1277;0.8 0.09036;1 0.07214;1.25 0.05955;1.5 0.05285;2 0.04659;3 0.04279;4 0.04242;5 0.04317;6 0.04437;8 0.04725;10 0.05025;15 0.05721;20 0.06276',
  };

  // Density (g/cm3), mean excitation energy (eV), <Z/A> and composition by weight: NIST tables 1 and 2,
  // and the NIST ESTAR composition page for bismuth germanate.
  const MATERIAL_DATA = [
    { key: 'vacuum', name: 'Vacuum', rho: 0 },
    { key: 'air', name: 'Air', rho: 1.205e-3, I: 85.7, zOverA: 0.49919, gas: true,
      comp: { 6: 0.000124, 7: 0.755268, 8: 0.231781, 18: 0.012827 },
      mu: '0.01 5.12;0.015 1.614;0.02 0.7779;0.03 0.3538;0.04 0.2485;0.05 0.208;0.06 0.1875;0.08 0.1662;0.1 0.1541;0.15 0.1356;0.2 0.1233;0.3 0.1067;0.4 0.09549;0.5 0.08712;0.6 0.08055;0.8 0.07074;1 0.06358;1.25 0.05687;1.5 0.05175;2 0.04447;3 0.03581;4 0.03079;5 0.02751;6 0.02522;8 0.02225;10 0.02045;15 0.0181;20 0.01705',
      en: '0.01 4.742;0.015 1.334;0.02 0.5389;0.03 0.1537;0.04 0.06833;0.05 0.04098;0.06 0.03041;0.08 0.02407;0.1 0.02325;0.15 0.02496;0.2 0.02672;0.3 0.02872;0.4 0.02949;0.5 0.02966;0.6 0.02953;0.8 0.02882;1 0.02789;1.25 0.02666;1.5 0.02547;2 0.02345;3 0.02057;4 0.0187;5 0.0174;6 0.01647;8 0.01525;10 0.0145;15 0.01353;20 0.01311' },
    { key: 'water', name: 'Water', rho: 1.0, I: 75.0, zOverA: 0.55508,
      comp: { 1: 0.111898, 8: 0.888102 },
      mu: '0.01 5.329;0.015 1.673;0.02 0.8096;0.03 0.3756;0.04 0.2683;0.05 0.2269;0.06 0.2059;0.08 0.1837;0.1 0.1707;0.15 0.1505;0.2 0.137;0.3 0.1186;0.4 0.1061;0.5 0.09687;0.6 0.08956;0.8 0.07865;1 0.07072;1.25 0.06323;1.5 0.05754;2 0.04942;3 0.03969;4 0.03403;5 0.03031;6 0.0277;8 0.02429;10 0.02219;15 0.01941;20 0.01813',
      en: '0.01 4.944;0.015 1.374;0.02 0.5503;0.03 0.1557;0.04 0.06947;0.05 0.04223;0.06 0.0319;0.08 0.02597;0.1 0.02546;0.15 0.02764;0.2 0.02967;0.3 0.03192;0.4 0.03279;0.5 0.03299;0.6 0.03284;0.8 0.03206;1 0.03103;1.25 0.02965;1.5 0.02833;2 0.02608;3 0.02281;4 0.02066;5 0.01915;6 0.01806;8 0.01658;10 0.01566;15 0.01441;20 0.01382' },
    { key: 'plastic', name: 'Plastic', rho: 1.032, I: 64.7, zOverA: 0.54141,
      comp: { 1: 0.085, 6: 0.915 },
      mu: '0.01 2.204;0.015 0.7705;0.02 0.4358;0.03 0.2647;0.04 0.2194;0.05 0.1997;0.06 0.1881;0.08 0.1736;0.1 0.1635;0.15 0.1458;0.2 0.1331;0.3 0.1155;0.4 0.1034;0.5 0.09443;0.6 0.08732;0.8 0.07668;1 0.06894;1.25 0.06166;1.5 0.05611;2 0.0481;3 0.03848;4 0.03282;5 0.02907;6 0.02641;8 0.0229;10 0.02069;15 0.0177;20 0.01624',
      en: '0.01 1.903;0.015 0.5158;0.02 0.2059;0.03 0.0621;0.04 0.03256;0.05 0.02424;0.06 0.0218;0.08 0.02172;0.1 0.0231;0.15 0.0265;0.2 0.02876;0.3 0.0311;0.4 0.03197;0.5 0.03218;0.6 0.03204;0.8 0.03128;1 0.03027;1.25 0.02894;1.5 0.02766;2 0.02542;3 0.02214;4 0.01992;5 0.01835;6 0.01718;8 0.01558;10 0.01455;15 0.01309;20 0.01236' },
    { key: 'graphite', name: 'Graphite', rho: 1.7, I: 78.0, zOverA: 0.49954, comp: { 6: 1 },
      mu: '0.01 2.373;0.015 0.8071;0.02 0.442;0.03 0.2562;0.04 0.2076;0.05 0.1871;0.06 0.1753;0.08 0.161;0.1 0.1514;0.15 0.1347;0.2 0.1229;0.3 0.1066;0.4 0.09546;0.5 0.08715;0.6 0.08058;0.8 0.07076;1 0.06361;1.25 0.0569;1.5 0.05179;2 0.04442;3 0.03562;4 0.03047;5 0.02708;6 0.02469;8 0.02154;10 0.01959;15 0.01698;20 0.01575',
      en: '0.01 2.078;0.015 0.5627;0.02 0.2238;0.03 0.06614;0.04 0.03343;0.05 0.02397;0.06 0.02098;0.08 0.02037;0.1 0.02147;0.15 0.02449;0.2 0.02655;0.3 0.0287;0.4 0.0295;0.5 0.02969;0.6 0.02956;0.8 0.02885;1 0.02792;1.25 0.02669;1.5 0.02551;2 0.02345;3 0.02048;4 0.01849;5 0.0171;6 0.01607;8 0.01468;10 0.0138;15 0.01258;20 0.01198' },
    { key: 'concrete', name: 'Concrete', rho: 2.3, I: 124.5, zOverA: 0.50932,
      comp: { 1: 0.0221, 6: 0.002484, 8: 0.57493, 11: 0.015208, 12: 0.001266, 13: 0.019953, 14: 0.304627, 19: 0.010045, 20: 0.042951, 26: 0.006435 },
      mu: '0.01 20.45;0.015 6.351;0.02 2.806;0.03 0.9601;0.04 0.5058;0.05 0.3412;0.06 0.266;0.08 0.2014;0.1 0.1738;0.15 0.1436;0.2 0.1282;0.3 0.1097;0.4 0.09783;0.5 0.08915;0.6 0.08236;0.8 0.07227;1 0.06495;1.25 0.05807;1.5 0.05288;2 0.04557;3 0.03701;4 0.03217;5 0.02908;6 0.02697;8 0.02432;10 0.02278;15 0.02096;20 0.0203',
      en: '0.01 19.37;0.015 5.855;0.02 2.462;0.03 0.7157;0.04 0.2995;0.05 0.1563;0.06 0.09554;0.08 0.0505;0.1 0.03649;0.15 0.02897;0.2 0.02868;0.3 0.02969;0.4 0.03024;0.5 0.03033;0.6 0.03015;0.8 0.0294;1 0.02843;1.25 0.02716;1.5 0.02595;2 0.02395;3 0.0212;4 0.01951;5 0.0184;6 0.01763;8 0.01669;10 0.01617;15 0.01559;20 0.01539' },
    { key: 'aluminium', name: 'Aluminium', rho: 2.699, I: 166.0, zOverA: 0.48181, comp: { 13: 1 },
      mu: '0.01 26.23;0.015 7.955;0.02 3.441;0.03 1.128;0.04 0.5685;0.05 0.3681;0.06 0.2778;0.08 0.2018;0.1 0.1704;0.15 0.1378;0.2 0.1223;0.3 0.1042;0.4 0.09276;0.5 0.08445;0.6 0.07802;0.8 0.06841;1 0.06146;1.25 0.05496;1.5 0.05006;2 0.04324;3 0.03541;4 0.03106;5 0.02836;6 0.02655;8 0.02437;10 0.02318;15 0.02195;20 0.02168',
      en: '0.01 25.43;0.015 7.487;0.02 3.094;0.03 0.8778;0.04 0.3601;0.05 0.184;0.06 0.1099;0.08 0.05511;0.1 0.03794;0.15 0.02827;0.2 0.02745;0.3 0.02816;0.4 0.02862;0.5 0.02868;0.6 0.02851;0.8 0.02778;1 0.02686;1.25 0.02565;1.5 0.02451;2 0.02266;3 0.02024;4 0.01882;5 0.01795;6 0.01739;8 0.01678;10 0.0165;15 0.01631;20 0.01633' },
    { key: 'iron', name: 'Iron', rho: 7.874, I: 286.0, zOverA: 0.46556, comp: { 26: 1 },
      mu: '0.01 170.6;0.015 57.08;0.02 25.68;0.03 8.176;0.04 3.629;0.05 1.958;0.06 1.205;0.08 0.5952;0.1 0.3717;0.15 0.1964;0.2 0.146;0.3 0.1099;0.4 0.094;0.5 0.08414;0.6 0.07704;0.8 0.06699;1 0.05995;1.25 0.0535;1.5 0.04883;2 0.04265;3 0.03621;4 0.03312;5 0.03146;6 0.03057;8 0.02991;10 0.02994;15 0.03092;20 0.03224',
      en: '0.01 136.9;0.015 48.96;0.02 22.6;0.03 7.251;0.04 3.155;0.05 1.638;0.06 0.9555;0.08 0.4104;0.1 0.2177;0.15 0.07961;0.2 0.04825;0.3 0.03361;0.4 0.03039;0.5 0.02914;0.6 0.02836;0.8 0.02714;1 0.02603;1.25 0.02472;1.5 0.0236;2 0.02199;3 0.02042;4 0.0199;5 0.01983;6 0.01997;8 0.0205;10 0.02108;15 0.02221;20 0.02292' },
    { key: 'copper', name: 'Copper', rho: 8.96, I: 322.0, zOverA: 0.45636, comp: { 29: 1 },
      mu: '0.01 215.9;0.015 74.05;0.02 33.79;0.03 10.92;0.04 4.862;0.05 2.613;0.06 1.593;0.08 0.763;0.1 0.4584;0.15 0.2217;0.2 0.1559;0.3 0.1119;0.4 0.09413;0.5 0.08362;0.6 0.07625;0.8 0.06605;1 0.05901;1.25 0.05261;1.5 0.04803;2 0.04205;3 0.03599;4 0.03318;5 0.03177;6 0.03108;8 0.03074;10 0.03103;15 0.03247;20 0.03408',
      en: '0.01 148.4;0.015 57.88;0.02 27.88;0.03 9.349;0.04 4.163;0.05 2.192;0.06 1.29;0.08 0.5581;0.1 0.2949;0.15 0.1027;0.2 0.05781;0.3 0.03617;0.4 0.03121;0.5 0.02933;0.6 0.02826;0.8 0.02681;1 0.02562;1.25 0.02428;1.5 0.02316;2 0.0216;3 0.02023;4 0.01989;5 0.01998;6 0.02027;8 0.021;10 0.02174;15 0.02309;20 0.02387' },
    { key: 'lead', name: 'Lead', rho: 11.35, I: 823.0, zOverA: 0.39575, comp: { 82: 1 },
      mu: '0.01 130.6;0.0130352 67.01;0.0130352 162.1;0.015 111.6;0.0152 107.8;0.0152 148.5;0.0155269 141.6;0.0158608 134.4;0.0158608 154.8;0.02 86.36;0.03 30.32;0.04 14.36;0.05 8.041;0.06 5.021;0.08 2.419;0.0880045 1.91;0.0880045 7.683;0.1 5.549;0.15 2.014;0.2 0.9985;0.3 0.4031;0.4 0.2323;0.5 0.1614;0.6 0.1248;0.8 0.0887;1 0.07102;1.25 0.05876;1.5 0.05222;2 0.04606;3 0.04234;4 0.04197;5 0.04272;6 0.04391;8 0.04675;10 0.04972;15 0.05658;20 0.06206',
      en: '0.01 124.7;0.0130352 62.7;0.0130352 129.1;0.015 91;0.0152 88.07;0.0152 113.1;0.0155269 108.3;0.0158608 103.2;0.0158608 118;0.02 68.99;0.03 25.36;0.04 12.11;0.05 6.74;0.06 4.149;0.08 1.916;0.0880045 1.482;0.0880045 2.16;0.1 1.976;0.15 1.056;0.2 0.587;0.3 0.2455;0.4 0.137;0.5 0.09128;0.6 0.06819;0.8 0.04644;1 0.03654;1.25 0.02988;1.5 0.0264;2 0.0236;3 0.02322;4 0.02449;5 0.026;6 0.02744;8 0.02989;10 0.03181;15 0.03478;20 0.03595' },
    { key: 'tungsten', name: 'Tungsten', rho: 19.3, I: 727.0, zOverA: 0.4025, comp: { 74: 1 },
      mu: '0.01 96.91;0.0102068 92.01;0.0102068 233.4;0.0108548 198.3;0.011544 168.9;0.011544 231.2;0.0118186 226.8;0.0120998 206.5;0.0120998 238.2;0.015 138.9;0.02 65.73;0.03 22.73;0.04 10.67;0.05 5.949;0.06 3.713;0.069525 2.552;0.069525 11.23;0.08 7.81;0.1 4.438;0.15 1.581;0.2 0.7844;0.3 0.3238;0.4 0.1925;0.5 0.1378;0.6 0.1093;0.8 0.08066;1 0.06618;1.25 0.05577;1.5 0.05;2 0.04433;3 0.04075;4 0.04038;5 0.04103;6 0.0421;8 0.04472;10 0.04747;15 0.05384;20 0.05893',
      en: '0.01 92.04;0.0102068 87.24;0.0102068 196.6;0.0108548 168.4;0.011544 144.4;0.011544 188.9;0.0118186 179.7;0.0120998 169.9;0.0120998 194.8;0.015 117.2;0.02 56.97;0.03 19.91;0.04 9.24;0.05 5.05;0.06 3.07;0.069525 2.049;0.069525 3.212;0.08 2.879;0.1 2.1;0.15 0.9378;0.2 0.4913;0.3 0.1973;0.4 0.11;0.5 0.0744;0.6 0.05673;0.8 0.04028;1 0.03276;1.25 0.02761;1.5 0.02484;2 0.02256;3 0.02236;4 0.02363;5 0.0251;6 0.02649;8 0.02886;10 0.03072;15 0.0336;20 0.03475' },
    // The detector is plastic scintillator; it is a separate entry so that it can be scored on its own.
    { key: 'detector', name: 'Detector', rho: 1.032, I: 64.7, zOverA: 0.54141, detector: true,
      comp: { 1: 0.085, 6: 0.915 }, muFrom: 'plastic' },
    // Bismuth germanate, a dense scintillator crystal. Attenuation by the mixture rule from its elements.
    { key: 'crystal', name: 'Crystal', rho: 7.13, I: 534.1, crystal: true,
      comp: { 8: 0.154126, 32: 0.17482, 83: 0.671054 }, mix: true },
    // An ideal counter: everything that reaches it is absorbed and scored. Not a real material.
    { key: 'collector', name: 'Collector', rho: 0, ideal: true },
    // Added for the teaching labs. Compositions, densities and mean excitation energies: NIST table 2 (ICRU 44).
    // Lung is lung tissue at the density of inflated lung; NIST lists the tissue itself at 1.05 g/cm3.
    { key: 'lung', name: 'Lung', rho: 0.26, I: 75.2, zOverA: 0.55048, note: 'lung tissue at 0.26 g/cm3',
      comp: { 1: 0.103, 6: 0.105, 7: 0.031, 8: 0.749, 11: 0.002, 15: 0.002, 16: 0.003, 17: 0.003, 19: 0.002 },
      mu: '0.01 5.459;0.015 1.721;0.02 0.8316;0.03 0.3815;0.04 0.2699;0.05 0.227;0.06 0.2053;0.08 0.1826;0.1 0.1695;0.15 0.1493;0.2 0.1359;0.3 0.1177;0.4 0.1053;0.5 0.09607;0.6 0.08882;0.8 0.078;1 0.07013;1.25 0.06271;1.5 0.05706;2 0.049;3 0.03935;4 0.03374;5 0.03005;6 0.02746;8 0.02407;10 0.02198;15 0.01922;20 0.01794',
      en: '0.01 5.067;0.015 1.423;0.02 0.574;0.03 0.1635;0.04 0.07286;0.05 0.04393;0.06 0.03282;0.08 0.02625;0.1 0.0255;0.15 0.02748;0.2 0.02945;0.3 0.03167;0.4 0.03252;0.5 0.03272;0.6 0.03257;0.8 0.03179;1 0.03077;1.25 0.0294;1.5 0.0281;2 0.02586;3 0.02262;4 0.02048;5 0.01898;6 0.01789;8 0.01643;10 0.01551;15 0.01427;20 0.01367' },
    { key: 'bone', name: 'Bone', rho: 1.92, I: 112.0, zOverA: 0.51478, note: 'cortical bone',
      comp: { 1: 0.034, 6: 0.155, 7: 0.042, 8: 0.435, 11: 0.001, 12: 0.002, 15: 0.103, 16: 0.003, 20: 0.225 },
      mu: '0.01 28.51;0.015 9.032;0.02 4.001;0.03 1.331;0.04 0.6655;0.05 0.4242;0.06 0.3148;0.08 0.2229;0.1 0.1855;0.15 0.148;0.2 0.1309;0.3 0.1113;0.4 0.09908;0.5 0.09022;0.6 0.08332;0.8 0.07308;1 0.06566;1.25 0.05871;1.5 0.05346;2 0.04607;3 0.03745;4 0.03257;5 0.02946;6 0.02734;8 0.02467;10 0.02314;15 0.02132;20 0.02068',
      en: '0.01 26.8;0.015 8.388;0.02 3.601;0.03 1.07;0.04 0.4507;0.05 0.2336;0.06 0.14;0.08 0.06896;0.1 0.04585;0.15 0.03183;0.2 0.03003;0.3 0.03032;0.4 0.03069;0.5 0.03073;0.6 0.03052;0.8 0.02973;1 0.02875;1.25 0.02745;1.5 0.02623;2 0.02421;3 0.02145;4 0.01975;5 0.01864;6 0.01788;8 0.01695;10 0.01644;15 0.01587;20 0.01568' },
    { key: 'pmma', name: 'PMMA', rho: 1.19, I: 74.0, zOverA: 0.53937, note: 'acrylic',
      comp: { 1: 0.080541, 6: 0.599846, 8: 0.319613 },
      mu: '0.01 3.357;0.015 1.101;0.02 0.5714;0.03 0.3032;0.04 0.235;0.05 0.2074;0.06 0.1924;0.08 0.1751;0.1 0.1641;0.15 0.1456;0.2 0.1328;0.3 0.1152;0.4 0.1031;0.5 0.0941;0.6 0.08701;0.8 0.07641;1 0.0687;1.25 0.06143;1.5 0.05591;2 0.04796;3 0.03844;4 0.03286;5 0.02919;6 0.02659;8 0.02317;10 0.02105;15 0.0182;20 0.01684',
      en: '0.01 3.026;0.015 0.8324;0.02 0.3328;0.03 0.09645;0.04 0.04599;0.05 0.03067;0.06 0.0253;0.08 0.02302;0.1 0.02368;0.15 0.02657;0.2 0.02872;0.3 0.03099;0.4 0.03185;0.5 0.03206;0.6 0.03191;0.8 0.03116;1 0.03015;1.25 0.02882;1.5 0.02755;2 0.02533;3 0.0221;4 0.01995;5 0.01843;6 0.01731;8 0.01579;10 0.01482;15 0.01348;20 0.01282' },
    // Water as a gas with the liquid's stopping power per gram: the cavity gas of a Fano test. Not a real material.
    { key: 'vapour', name: 'Water gas', rho: 1.205e-3, stRho: 1.0, I: 75.0, zOverA: 0.55508, gas: true, note: 'water at the density of air, for the Fano test',
      comp: { 1: 0.111898, 8: 0.888102 }, muFrom: 'water' },
  ];

  // ---------- random numbers (sfc32, seedable) ----------
  let ra = 0x9e3779b9 | 0, rb = 0x243f6a88 | 0, rc = 0xb7e15162 | 0, rd = 1;
  function seed(s) { ra = 0x9e3779b9 | 0; rb = (s | 0) ^ 0x243f6a88; rc = 0xb7e15162 | 0; rd = 1; for (let i = 0; i < 15; i++) rand(); }
  function rand() {
    ra |= 0; rb |= 0; rc |= 0; rd |= 0;
    const t = (ra + rb | 0) + rd | 0;
    rd = rd + 1 | 0; ra = rb ^ rb >>> 9; rb = rc + (rc << 3) | 0; rc = (rc << 21 | rc >>> 11); rc = rc + t | 0;
    return ((t >>> 0) + 0.5) / 4294967296;      // strictly inside (0, 1)
  }
  function gauss() { return Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand()); }

  // ---------- photon physics ----------
  function kleinNishina(E) {             // total cross-section per free electron, cm2
    const k = E / ME, a = 1 + 2 * k, l = Math.log(a);
    return 2 * Math.PI * RE * RE * ((1 + k) / (k * k) * (2 * (1 + k) / a - l / k) + l / (2 * k) - (1 + 3 * k) / (a * a));
  }
  function parseMu(s) { return s.split(';').map(p => p.split(' ').map(Number)); }
  function muAt(pts, E) {                // log-log interpolation; at an edge the upper branch is used
    if (E <= pts[0][0]) return pts[0][1];
    const n = pts.length;
    if (E >= pts[n - 1][0]) return pts[n - 1][1];
    let j = 0;
    while (j < n - 2 && pts[j + 1][0] <= E) j++;
    const a = pts[j], b = pts[j + 1];
    if (b[0] === a[0]) return b[1];
    return a[1] * Math.pow(b[1] / a[1], Math.log(E / a[0]) / Math.log(b[0] / a[0]));
  }

  // ---------- electron physics ----------
  function fCoulomb(Z) {
    const a2 = ALPHA * Z * ALPHA * Z;
    return a2 * (1 / (1 + a2) + 0.20206 - 0.0369 * a2 + 0.0083 * a2 * a2 - 0.002 * a2 * a2 * a2);
  }
  function radLogs(Z) {                  // Tsai's radiation logarithms
    if (Z === 1) return [5.31, 6.144];
    if (Z === 2) return [4.79, 5.621];
    if (Z === 3) return [4.74, 5.805];
    if (Z === 4) return [4.71, 5.924];
    return [Math.log(184.15 * Math.pow(Z, -1 / 3)), Math.log(1194 * Math.pow(Z, -2 / 3))];
  }
  function x0Element(Z, A) {             // radiation length, g/cm2
    const L = radLogs(Z);
    return 716.408 * A / (Z * Z * (L[0] - fCoulomb(Z)) + Z * L[1]);
  }
  function sternheimer(IeV, rho, zOverA, gas) {      // Sternheimer-Peierls general parameters
    const plasma = 28.816 * Math.sqrt(rho * zOverA);
    const C = 1 + 2 * Math.log(IeV / plasma);
    let X0, X1;
    if (!gas) {
      if (IeV < 100) { X1 = 2.0; X0 = C < 3.681 ? 0.2 : 0.326 * C - 1.0; }
      else { X1 = 3.0; X0 = C < 5.215 ? 0.2 : 0.326 * C - 1.5; }
    } else {
      X1 = 4.0;
      if (C < 10) X0 = 1.6; else if (C < 10.5) X0 = 1.7; else if (C < 11) X0 = 1.8; else if (C < 11.5) X0 = 1.9;
      else if (C < 12.25) X0 = 2.0; else if (C < 13.804) { X0 = 2.0; X1 = 5.0; } else { X0 = 0.326 * C - 2.5; X1 = 5.0; }
    }
    return { C: C, X0: X0, X1: X1, a: (C - 4.606 * X0) / Math.pow(X1 - X0, 3) };
  }
  function densityEffect(st, X) {
    if (X < st.X0) return 0;
    if (X < st.X1) return 4.606 * X - st.C + st.a * Math.pow(st.X1 - X, 3);
    return 4.606 * X - st.C;
  }
  function collisionStopping(T, m, positron) {       // MeV cm2/g
    const tau = T / ME, g = tau + 1, b2 = 1 - 1 / (g * g), Ir = m.I * 1e-6 / ME;
    let F;
    if (!positron) F = 1 - b2 + (tau * tau / 8 - (2 * tau + 1) * Math.LN2) / (g * g);
    else { const t2 = tau + 2; F = 2 * Math.LN2 - (b2 / 12) * (23 + 14 / t2 + 10 / (t2 * t2) + 4 / (t2 * t2 * t2)); }
    const X = Math.log10(Math.sqrt(tau * (tau + 2)));
    const v = K_COL * m.zOverA / b2 * (Math.log(tau * tau * (tau + 2) / (2 * Ir * Ir)) + F - densityEffect(m.st, X));
    return v > 0 ? v : 0;
  }
  // Bracket of the screened Bethe-Heitler bremsstrahlung cross-section: k dsigma/dk = K_RAD Z (Z + xi) B.
  function bremB(el, k, E0) {
    const E = E0 - k;
    if (E <= ME) return 0;
    const eps = E / E0, d = el.c136 * ME * k / (E0 * E);
    let p1, p2;
    if (d <= 1) { p1 = 20.867 - 3.242 * d + 0.625 * d * d; p2 = 20.209 - 1.930 * d - 0.086 * d * d; }
    else { p1 = p2 = 21.12 - 4.184 * Math.log(d + 0.952); }
    const b = (1 + eps * eps) * (p1 / 4 - el.lnZ3 - el.fc) - (2 / 3) * eps * (p2 / 4 - el.lnZ3 - el.fc);
    return b > 0 ? b : 0;
  }

  // ---------- proton physics ----------
  function protonStopping(T, m) {        // Bethe formula, MeV cm2/g
    const g = 1 + T / MP, bg2 = g * g - 1, b2 = bg2 / (g * g), r = ME / MP, I = m.I * 1e-6;
    const tmax = 2 * ME * bg2 / (1 + 2 * g * r + r * r);
    let L = 0.5 * Math.log(2 * ME * bg2 * tmax / (I * I)) - b2 - 0.5 * densityEffect(m.st, 0.5 * Math.log10(bg2));
    if (L < 0.2) L = 0.2;                // far below the range where the plain Bethe formula holds
    return 2 * K_COL * m.zOverA / b2 * L;
  }

  // ---------- material tables ----------
  const MATS = [];
  function buildMaterial(d, index) {
    const m = { index: index, key: d.key, name: d.name, rho: d.rho, detector: !!d.detector, crystal: !!d.crystal, ideal: !!d.ideal, gas: !!d.gas, note: d.note || '' };
    if (!d.rho) return m;
    m.I = d.I;
    m.zOverA = d.zOverA;
    if (!m.zOverA) { m.zOverA = 0; for (const zs of Object.keys(d.comp)) m.zOverA += d.comp[zs] * Z_OVER_A[+zs]; }
    m.st = sternheimer(d.I, d.stRho || d.rho, m.zOverA, !!d.gas && !d.stRho);

    // total photon attenuation, cm2/g
    let muRho;
    if (d.mix) {
      const parts = Object.keys(d.comp).map(zs => [d.comp[zs], parseMu(ELEMENT_MU[+zs])]);
      muRho = E => { let s = 0; for (const p of parts) s += p[0] * muAt(p[1], E); return s; };
      m.muSrc = Object.keys(d.comp).map(zs => ELEMENT_MU[+zs]);
    } else {
      const src = d.muFrom ? MATERIAL_DATA.find(x => x.key === d.muFrom) : d;
      const pts = parseMu(src.mu);
      muRho = E => muAt(pts, E);
      m.muSrc = [src.mu];
    }
    m.muRho = muRho;
    const enSrc = d.en || (d.muFrom ? (MATERIAL_DATA.find(x => x.key === d.muFrom) || {}).en : null);
    if (enSrc) { const ep = parseMu(enSrc); m.muEn = E => muAt(ep, E); m.enSrc = enSrc; }

    // elements
    m.elements = [];
    let invX0 = 0, wsum = 0, invNuc = 0;
    for (const zs of Object.keys(d.comp)) {
      const Z = +zs, w = d.comp[zs], A = Z / Z_OVER_A[Z], L = radLogs(Z), fc = fCoulomb(Z);
      const el = { Z: Z, A: A, w: w, fc: fc, lnZ3: Math.log(Z) / 3, c136: 136 * Math.pow(Z, -1 / 3), xi: L[1] / (L[0] - fc) };
      el.n = w * NA / A * K_RAD * Z * (Z + el.xi);          // cm2/g per unit of the bracket B
      el.bmax = new Float64Array(NG);
      invX0 += w / x0Element(Z, A);
      invNuc += w / (LAMBDA_NUC[Z] || 35 * Math.pow(A, 1 / 3));
      wsum += el.n;
      m.elements.push(el);
    }
    let acc = 0;
    for (const el of m.elements) { acc += el.n / wsum; el.cum = acc; }
    m.x0 = 1 / invX0;                                        // g/cm2
    m.x0cm = m.x0 / d.rho;
    m.lamNucG = 1 / invNuc;                                  // g/cm2
    m.lamNuc = m.lamNucG / d.rho;                            // cm

    // photons: total, Compton and pair on the common grid
    m.mu = new Float64Array(NG); m.pC = new Float64Array(NG); m.pP = new Float64Array(NG);
    const ne = NA * m.zOverA;
    const comp = E => kleinNishina(E) * ne;
    const absorb = E => Math.max(0, muRho(E) - comp(E));
    const a06 = absorb(0.6), a10 = absorb(1.0);
    const pePow = (a06 > 1e-6 && a10 > 1e-6) ? Math.log(a06 / a10) / Math.log(1 / 0.6) : 0;
    for (let i = 0; i < NG; i++) {
      const E = Math.max(EGRID[i], 0.01), tot = muRho(E), c = Math.min(tot, comp(E));
      let pair = 0;
      if (E > 2 * ME) pair = Math.max(0, tot - c - (pePow ? a10 * Math.pow(E, -pePow) : 0));
      m.mu[i] = tot * d.rho;                                 // cm-1
      m.pC[i] = c / tot;
      m.pP[i] = pair / tot;
    }

    // electrons and positrons
    m.sColE = new Float64Array(NG); m.sColP = new Float64Array(NG); m.sRad = new Float64Array(NG);
    m.sContE = new Float64Array(NG); m.sContP = new Float64Array(NG); m.sig = new Float64Array(NG);
    // restricted collision stopping power (MeV cm2/g) and the cross-section for delta rays (1/cm)
    m.lColE = new Float64Array(NG); m.lColP = new Float64Array(NG); m.sigDE = new Float64Array(NG); m.sigDP = new Float64Array(NG);
    for (let i = 0; i < NG; i++) {
      const T = EGRID[i], E0 = T + ME;
      let rad = 0, soft = 0, sig = 0;
      for (const el of m.elements) {
        // radiative stopping power: integral of B over 0..T (Simpson, 96 intervals)
        const n = 96, hk = T / n;
        let s = 0;
        for (let j = 1; j < n; j++) s += (j % 2 ? 4 : 2) * bremB(el, j * hk, E0);
        s += bremB(el, 1e-9, E0);
        const full = s * hk / 3;
        rad += el.n * full;
        if (T > KC) {
          // soft part 0..KC, and the discrete cross-section: integral of B dk/k over KC..T in ln k
          const ns = 8, hs = KC / ns;
          let ss = bremB(el, 1e-9, E0) + bremB(el, KC, E0);
          for (let j = 1; j < ns; j++) ss += (j % 2 ? 4 : 2) * bremB(el, j * hs, E0);
          soft += el.n * ss * hs / 3;
          const nl = 64, l0 = Math.log(KC), hl = (Math.log(T) - l0) / nl;
          let sl = 0, bm = 0;
          for (let j = 0; j <= nl; j++) {
            const b = bremB(el, Math.exp(l0 + j * hl), E0);
            if (b > bm) bm = b;
            sl += (j === 0 || j === nl ? 1 : (j % 2 ? 4 : 2)) * b;
          }
          sig += el.n * sl * hl / 3;
          el.bmax[i] = bm * 1.05;
        } else { soft += el.n * full; el.bmax[i] = 0; }
      }
      m.sColE[i] = collisionStopping(T, m, false);
      m.sColP[i] = collisionStopping(T, m, true);
      m.sRad[i] = rad;                                       // MeV cm2/g
      // Collisions that transfer more than DCUT: their share of the stopping power and their cross-section,
      // from the Moller (electron) and Bhabha (positron) formulas integrated in closed form.
      let hE = 0, hP = 0, xE = 0, xP = 0;
      {
        const tau = T / ME, g1 = tau + 1, b2 = 1 - 1 / (g1 * g1), eta = DCUT / T, kz = K_COL * m.zOverA;
        if (eta < 0.5) {
          const a = (tau / g1) * (tau / g1), b = (2 * tau + 1) / (g1 * g1);
          hE = kz / b2 * (2 - Math.log(4 * eta * (1 - eta)) - 1 / (1 - eta)
            + (1 - b2) * (tau * tau / 8 - tau * tau * eta * eta / 2 - (2 * tau + 1) * (Math.LN2 + Math.log(1 - eta))));
          xE = kz / (b2 * T) * (1 / eta - 1 / (1 - eta) + a * (0.5 - eta) + b * Math.log(eta / (1 - eta)));
        }
        if (eta < 1) {
          const y = 1 / (tau + 2), y12 = 1 - 2 * y, B1 = 2 - y * y, B2 = y12 * (3 + y * y), B3 = y12 * y12 * (1 + y12), B4 = y12 * y12 * y12;
          hP = kz * (-Math.log(eta) / b2 - B1 * (1 - eta) + B2 * (1 - eta * eta) / 2 - B3 * (1 - eta * eta * eta) / 3 + B4 * (1 - eta * eta * eta * eta) / 4);
          xP = kz / T * ((1 / eta - 1) / b2 + B1 * Math.log(eta) + B2 * (1 - eta) - B3 * (1 - eta * eta) / 2 + B4 * (1 - eta * eta * eta) / 3);
        }
        if (hE < 0) hE = 0; if (hP < 0) hP = 0; if (xE < 0) xE = 0; if (xP < 0) xP = 0;
      }
      m.lColE[i] = m.sColE[i] - hE; m.lColP[i] = m.sColP[i] - hP;
      m.sContE[i] = (m.lColE[i] + soft) * d.rho;             // MeV/cm, continuous part
      m.sContP[i] = (m.lColP[i] + soft) * d.rho;
      m.sig[i] = sig * d.rho;                                // cm-1
      m.sigDE[i] = xE * d.rho; m.sigDP[i] = xP * d.rho;
    }
    // residual range in cm (continuous slowing down with the total stopping power), for range rejection
    m.range = new Float64Array(NG);
    const sT = i => (m.sColE[i] + m.sRad[i]) * d.rho;
    m.range[0] = EGRID[0] / sT(0) / 2;
    for (let i = 1; i < NG; i++) m.range[i] = m.range[i - 1] + (EGRID[i] - EGRID[i - 1]) * 0.5 * (1 / sT(i) + 1 / sT(i - 1));

    // The longest path still possible (cm): continuous losses only, as if no delta ray or hard photon were emitted.
    // Range rejection must use this and not the mean range, or it would stop the few electrons that go furthest.
    m.rmaxE = new Float64Array(NG); m.rmaxP = new Float64Array(NG);
    m.rmaxE[0] = EGRID[0] / m.sContE[0] / 2; m.rmaxP[0] = EGRID[0] / m.sContP[0] / 2;
    for (let i = 1; i < NG; i++) {
      m.rmaxE[i] = m.rmaxE[i - 1] + (EGRID[i] - EGRID[i - 1]) * 0.5 * (1 / m.sContE[i] + 1 / m.sContE[i - 1]);
      m.rmaxP[i] = m.rmaxP[i - 1] + (EGRID[i] - EGRID[i - 1]) * 0.5 * (1 / m.sContP[i] + 1 / m.sContP[i - 1]);
    }

    // protons: stopping power (MeV/cm), residual range (cm) and the straggling constant (MeV2/cm)
    m.pS = new Float64Array(NP); m.pRange = new Float64Array(NP);
    for (let i = 0; i < NP; i++) m.pS[i] = protonStopping(PGRID[i], m) * d.rho;
    m.pRange[0] = 0.6 * PGRID[0] / m.pS[0];
    for (let i = 1; i < NP; i++) m.pRange[i] = m.pRange[i - 1] + (PGRID[i] - PGRID[i - 1]) * 0.5 * (1 / m.pS[i] + 1 / m.pS[i - 1]);
    m.strag = 2 * K_COL * ME * m.zOverA * d.rho;
    return m;
  }
  MATERIAL_DATA.forEach((d, i) => MATS.push(buildMaterial(d, i)));
  const NMAT = MATS.length;
  const DET = MATS.findIndex(m => m.detector), XTAL = MATS.findIndex(m => m.crystal), COL = MATS.findIndex(m => m.ideal);

  function gi(E) { let x = (Math.log(E) - LOG0) * INV_DLOG; if (x < 0) x = 0; else if (x > NG - 1.0001) x = NG - 1.0001; return x; }
  function tab(arr, E) { const x = gi(E), i = x | 0; return arr[i] + (x - i) * (arr[i + 1] - arr[i]); }
  function ptab(arr, E) {
    let x = (Math.log(E) - LOGP0) * INV_DLOGP;
    if (x < 0) x = 0; else if (x > NP - 1.0001) x = NP - 1.0001;
    const i = x | 0;
    return arr[i] + (x - i) * (arr[i + 1] - arr[i]);
  }
  function pinv(range, r) {              // proton energy that has residual range r
    if (r <= range[0]) return PGRID[0] * r / range[0];
    let lo = 0, hi = NP - 1;
    if (r >= range[hi]) return PGRID[hi];
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (range[mid] <= r) lo = mid; else hi = mid; }
    return PGRID[lo] + (PGRID[hi] - PGRID[lo]) * (r - range[lo]) / (range[hi] - range[lo]);
  }

  // ---------- world ----------
  /* Options: kerma (score kerma and the part of it radiated away, cell by cell), plane (score the photons that
   * reach each collector cell). Set afterwards as needed: W.pt = { x, y, ref } treats the bench as the central
   * slice of a beam from a point source, so intensity falls as 1/r2 and not 1/r; W.ecut is the energy below
   * which electrons stop; W.fluReg is the region whose fluence spectra are scored; W.cspecMax and W.cspecU set
   * the top of the collector spectra and the smallest direction cosine along +x that counts; W.mirrorY makes
   * the top and bottom edges of the bench mirrors, so a layered scene behaves as if it were infinitely wide
   * (not meaningful with a magnetic field). */
  function createWorld(nx, ny, h, opts) {
    const n = nx * ny, nc = (NREG + 1) * NCH, o = opts || {};
    return { nx: nx, ny: ny, h: h, mat: new Uint8Array(n), bz: new Float32Array(n), reg: new Uint8Array(n),
      pt: null, xp: null, near: null, diag: null, ecut: ECUT, thMax: TH_MAX, mirrorY: false, fanoCum: null, fluReg: 0, fluE: new Float64Array(NG), fluP: new Float64Array(NG),
      kerma: o.kerma ? new Float64Array(n) : null, krad: o.kerma ? new Float64Array(n) : null,
      colN: o.plane ? new Float64Array(n) : null, colE: o.plane ? new Float64Array(n) : null,
      cspec: new Float64Array((NREG + 1) * 2 * NCS), cspecMax: 0, cspecU: -1, colW: 0,
      edep: new Float64Array(n), matE: new Float64Array(NMAT), esc: new Float64Array(4),
      lost: 0, trapped: 0, nuc: 0, eIn: 0, nPrim: 0, pristine: 0,
      cur: new Float64Array(nc), sum: new Float64Array(nc), sum2: new Float64Array(nc), nb: 0, bCount: 0,
      hist: new Float64Array(NREG + 1), hits: new Float64Array(NREG + 1), full: new Float64Array(NREG + 1),
      spec: new Float32Array((NREG + 1) * NSPEC), specMax: 0,
      tagIn: new Float64Array(NTAG), tagN: new Float64Array(NTAG), trace: null };
  }
  function resetTallies(W) {
    W.edep.fill(0); W.matE.fill(0); W.esc.fill(0);
    W.lost = 0; W.trapped = 0; W.nuc = 0; W.eIn = 0; W.nPrim = 0; W.pristine = 0;
    W.cur.fill(0); W.sum.fill(0); W.sum2.fill(0); W.nb = 0; W.bCount = 0;
    W.hist.fill(0); W.hits.fill(0); W.full.fill(0); W.spec.fill(0); W.tagIn.fill(0); W.tagN.fill(0);
    W.fluE.fill(0); W.fluP.fill(0); W.cspec.fill(0);
    if (W.kerma) { W.kerma.fill(0); W.krad.fill(0); }
    if (W.colN) { W.colN.fill(0); W.colE.fill(0); }
  }

  function rotate(p, cosT, phi) {        // turn the direction of p by polar angle (cosine) and azimuth
    const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT)), cp = Math.cos(phi), sp = Math.sin(phi);
    const u = p.u, v = p.v, w = p.w;
    if (Math.abs(w) < 0.99999) {
      const s = Math.sqrt(1 - w * w);
      p.u = u * cosT + sinT * (u * w * cp - v * sp) / s;
      p.v = v * cosT + sinT * (v * w * cp + u * sp) / s;
      p.w = w * cosT - s * sinT * cp;
    } else { p.u = sinT * cp; p.v = sinT * sp; p.w = (w > 0 ? 1 : -1) * cosT; }
  }

  let curTag = 0;                        // source tag of the history being followed
  let wgt = 1;                           // statistical weight of the history (not 1 only with a point source, W.pt)
  let ptW = null;                        // W.pt of the world being run
  function ptWeight(x, y) {
    const dx = x - ptW.x, dy = y - ptW.y, d = Math.sqrt(dx * dx + dy * dy);
    return ptW.ref / (d > 0.5 ? d : 0.5);
  }
  // s: particle that carries the energy (0 photon, 1 electron, 2 positron, 3 proton)
  function deposit(W, cell, m, e, s) {
    const r = W.reg[cell];
    if (r) W.hist[r] += e;
    e *= wgt;
    W.edep[cell] += e; W.matE[m] += e;
    if (r) { const c = W.cur, o = r * NCH; c[o] += e; c[o + 1 + s] += e; c[o + 5 + curTag] += e; c[o + 9 + 4 * s + curTag] += e; }
  }
  function out(W, e, s) { e *= wgt; const c = W.cur; c[0] += e; c[1 + s] += e; c[5 + curTag] += e; c[9 + 4 * s + curTag] += e; }
  // a particle absorbed by a collector: its count and energy cell by cell, and its place in the region's spectrum
  function collect(W, cell, E, u, s, w) {
    // With W.colW set, only particles travelling nearly in the plane of the bench are counted: the tallies then
    // show a cut through the beam and not the sum over every direction out of the plane.
    if (W.colW > 0 && (w > W.colW || w < -W.colW)) return;
    if (W.colN && s === 0) { W.colN[cell] += wgt; W.colE[cell] += E * wgt; }
    const r = W.reg[cell];
    if (r && W.cspecMax > 0 && u >= W.cspecU) {
      let b = (E / W.cspecMax * NCS) | 0;
      if (b >= NCS) b = NCS - 1;
      W.cspec[(r * 2 + s) * NCS + b] += wgt;
    }
  }
  function leave(W, ix, iy, e, s) {
    const ew = e * wgt;
    if (ix < 0) W.esc[0] += ew; else if (ix >= W.nx) W.esc[1] += ew; else if (iy < 0) W.esc[2] += ew; else W.esc[3] += ew;
    out(W, e, s);
  }
  function lose(W, e, s) { W.lost += e * wgt; out(W, e, s); }

  const stack = [];
  // kc: for an electron or positron set moving by a photon, the cell where that happened (for collision kerma)
  function push(q, E, x, y, ix, iy, u, v, w, first, kc) { stack.push({ q: q, E: E, x: x, y: y, ix: ix, iy: iy, u: u, v: v, w: w, first: first, kc: kc === undefined ? -1 : kc, wt: wgt }); }

  // A photon flies until it interacts (returns the material index) or is gone (returns -1).
  function flyPhoton(W, p) {
    const h = W.h, nx = W.nx, ny = W.ny, mat = W.mat, u = p.u, fr = W.fluReg, reg = W.reg, mir = W.mirrorY;
    let v = p.v;
    let x = p.x, y = p.y, ix = p.ix, iy = p.iy;
    const x0 = x, y0 = y, gx = gi(p.E), gI = gx | 0, gF = gx - gI;
    let tau = -Math.log(rand());
    for (let guard = 0; guard < 100000; guard++) {
      const m = mat[iy * nx + ix];
      if (m === COL) {
        if (W.trace) W.trace(0, x0, y0, x, y);
        if (p.first && ptW) wgt = ptWeight(x, y);
        collect(W, iy * nx + ix, p.E, u, 0, p.w);
        deposit(W, iy * nx + ix, COL, p.E, 0);
        return -1;
      }
      const mu = m ? MATS[m].mu[gI] + gF * (MATS[m].mu[gI + 1] - MATS[m].mu[gI]) : 0;
      const tx = u > 0 ? ((ix + 1) * h - x) / u : (u < 0 ? (ix * h - x) / u : Infinity);
      const ty = v > 0 ? ((iy + 1) * h - y) / v : (v < 0 ? (iy * h - y) / v : Infinity);
      const t = tx < ty ? tx : ty;
      if (t === Infinity) {                                  // travelling along z: stays in this column
        if (mu > 0) { p.x = x; p.y = y; p.ix = ix; p.iy = iy; return m; }
        lose(W, p.E, 0); return -1;
      }
      if (mu * t >= tau) {
        const s = tau / mu;
        if (fr && reg[iy * nx + ix] === fr) W.fluP[gI] += s * (p.first && ptW ? ptWeight(x, y) : wgt);
        x += u * s; y += v * s;
        if (W.trace) W.trace(0, x0, y0, x, y);
        p.x = x; p.y = y; p.ix = ix; p.iy = iy;
        return m;
      }
      if (fr && reg[iy * nx + ix] === fr) W.fluP[gI] += t * (p.first && ptW ? ptWeight(x, y) : wgt);
      tau -= mu * t;
      if (tx < ty) { y += v * t; if (u > 0) { ix++; x = ix * h; } else { x = ix * h; ix--; } }
      else { x += u * t; if (v > 0) { iy++; y = iy * h; } else { y = iy * h; iy--; } }
      if (mir && (iy < 0 || iy >= ny)) { iy = iy < 0 ? 0 : ny - 1; v = -v; p.v = v; }
      if (ix < 0 || ix >= nx || iy < 0 || iy >= ny) {
        if (W.trace) W.trace(0, x0, y0, x, y);
        leave(W, ix, iy, p.E, 0);
        if (p.first && ix >= nx) W.pristine++;
        return -1;
      }
    }
    lose(W, p.E, 0); return -1;
  }

  function photonHistory(W, p) {
    const ECUT = W.ecut, kerma = W.kerma;
    for (;;) {
      if (p.E < PCUT) {
        const c0 = p.iy * W.nx + p.ix, m0 = W.mat[c0];
        if (m0) { deposit(W, c0, m0, p.E, 0); if (kerma) kerma[c0] += p.E * wgt; } else lose(W, p.E, 0);
        return;
      }
      const m = flyPhoton(W, p);
      if (m < 0) return;
      if (p.first) { if (ptW) wgt = ptWeight(p.x, p.y); p.first = false; }
      const M = MATS[m], E = p.E, cell = p.iy * W.nx + p.ix, r = rand(), pC = tab(M.pC, E);
      if (r < pC) {
        // Compton: sample the Klein-Nishina distribution
        const k = E / ME, e0 = 1 / (1 + 2 * k), a1 = -Math.log(e0), a2 = 0.5 * (1 - e0 * e0);
        let eps, t;
        for (;;) {
          if (a1 / (a1 + a2) > rand()) eps = Math.exp(-a1 * rand()); else eps = Math.sqrt(e0 * e0 + (1 - e0 * e0) * rand());
          t = (1 - eps) / (k * eps);
          if (1 - eps * t * (2 - t) / (1 + eps * eps) >= rand()) break;
        }
        const E1 = eps * E, T = E - E1, ou = p.u, ov = p.v, ow = p.w;
        rotate(p, 1 - t, 2 * Math.PI * rand());
        p.E = E1;
        if (kerma) kerma[cell] += T * wgt;
        if (T > ECUT) {
          let eu = E * ou - E1 * p.u, ev = E * ov - E1 * p.v, ew = E * ow - E1 * p.w;
          const n = Math.sqrt(eu * eu + ev * ev + ew * ew) || 1;
          push(-1, T, p.x, p.y, p.ix, p.iy, eu / n, ev / n, ew / n, false, cell);
        } else deposit(W, cell, m, T, 1);
      } else if (r < pC + tab(M.pP, E)) {
        // pair production: the kinetic energy is shared uniformly
        const Tsum = E - 2 * ME, Tp = Tsum * rand(), Tm = Tsum - Tp, phi = 2 * Math.PI * rand();
        const a = { u: p.u, v: p.v, w: p.w }, b = { u: p.u, v: p.v, w: p.w };
        rotate(a, Math.cos(Math.min(1.5, ME / (Tp + ME))), phi);
        rotate(b, Math.cos(Math.min(1.5, ME / (Tm + ME))), phi + Math.PI);
        if (kerma) kerma[cell] += Tsum * wgt;
        if (Tm > ECUT) push(-1, Tm, p.x, p.y, p.ix, p.iy, b.u, b.v, b.w, false, cell); else deposit(W, cell, m, Tm, 1);
        push(1, Tp, p.x, p.y, p.ix, p.iy, a.u, a.v, a.w, false, cell);     // positrons always tracked: they annihilate
        return;
      } else {
        // absorption: all the energy goes to one electron
        if (kerma) kerma[cell] += E * wgt;
        if (E > ECUT) push(-1, E, p.x, p.y, p.ix, p.iy, p.u, p.v, p.w, false, cell); else deposit(W, cell, m, E, 1);
        return;
      }
    }
  }

  // Chebyshev distance, in cells, from each cell to the nearest cell that holds another material (255: none near)
  function buildNear(W) {
    const nx = W.nx, ny = W.ny, mat = W.mat, n = nx * ny;
    const d = (W.near && W.near.length === n) ? W.near : (W.near = new Uint8Array(n));
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const c = iy * nx + ix, m = mat[c];
      let v = 255;
      for (let jy = iy > 0 ? iy - 1 : 0; jy <= iy + 1 && jy < ny; jy++) for (let jx = ix > 0 ? ix - 1 : 0; jx <= ix + 1 && jx < nx; jx++) if (mat[jy * nx + jx] !== m) v = 1;
      d[c] = v;
    }
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const c = iy * nx + ix;
      let v = d[c];
      if (ix > 0 && d[c - 1] + 1 < v) v = d[c - 1] + 1;
      if (iy > 0) {
        if (d[c - nx] + 1 < v) v = d[c - nx] + 1;
        if (ix > 0 && d[c - nx - 1] + 1 < v) v = d[c - nx - 1] + 1;
        if (ix < nx - 1 && d[c - nx + 1] + 1 < v) v = d[c - nx + 1] + 1;
      }
      d[c] = v;
    }
    for (let iy = ny - 1; iy >= 0; iy--) for (let ix = nx - 1; ix >= 0; ix--) {
      const c = iy * nx + ix;
      let v = d[c];
      if (ix < nx - 1 && d[c + 1] + 1 < v) v = d[c + 1] + 1;
      if (iy < ny - 1) {
        if (d[c + nx] + 1 < v) v = d[c + nx] + 1;
        if (ix < nx - 1 && d[c + nx + 1] + 1 < v) v = d[c + nx + 1] + 1;
        if (ix > 0 && d[c + nx - 1] + 1 < v) v = d[c + nx - 1] + 1;
      }
      d[c] = v;
    }
    return d;
  }
  const XP0 = {};

  function chargedHistory(W, p) {
    const xp = W.xp || XP0, noScat = xp.noScat === true, noRR = xp.noRR === true, noPLC = xp.noPLC === true;
    const nearK2 = xp.nearK ? xp.nearK * xp.nearK : 0, nearF = xp.nearF || 0.01, nearP = xp.nearP || 0, near = W.near, dg = W.diag;
    const pk = xp.pk === true, pkCapGas = xp.pkCapGas || 0, pkCapNear = xp.pkCapNear || 0, pkNearN = xp.pkNearN || 1, pkHard = xp.pkHard || 0, pkMid = xp.pkMid === true, pkRay = xp.pkRay === true;
    let lam = 0, stK = 0, sgK = 0;
    const h = W.h, nx = W.nx, ny = W.ny, mat = W.mat, bz = W.bz, pos = p.q > 0, trace = W.trace;
    const sp = pos ? 2 : 1, rest = pos ? 2 * ME : 0, sgn = pos ? 1 : -1;
    const ECUT = W.ecut, fr = W.fluReg, reg = W.reg, prim = p.first && ptW !== null, TH = W.thMax;
    let x = p.x, y = p.y, ix = p.ix, iy = p.iy, E = p.E, turn = 0;
    for (let guard = 0; guard < 400000 && E > ECUT; guard++) {
      const cell = iy * nx + ix, m = mat[cell];
      if (prim) wgt = ptWeight(x, y);
      if (m === COL) { collect(W, cell, E, p.u, 1, p.w); deposit(W, cell, COL, E + rest, sp); return; }
      const u = p.u, v = p.v;
      let tl = Infinity, kind = 0;                           // 0 boundary, 1 step limit, 2 bremsstrahlung, 3 delta ray
      let M = null, gI = 0, gF = 0, S = 0, rRef = 0, kq = 0;
      if (m) {
        M = MATS[m];
        const gx = gi(E); gI = gx | 0; gF = gx - gI;
        // range rejection: an electron that cannot reach the edge of its cell stops here
        let dmin = x - ix * h, d2 = (ix + 1) * h - x;
        if (d2 < dmin) dmin = d2;
        d2 = y - iy * h; if (d2 < dmin) dmin = d2;
        d2 = (iy + 1) * h - y; if (d2 < dmin) dmin = d2;
        const rg = pos ? M.rmaxP : M.rmaxE;
        if (!noRR && rg[gI] + gF * (rg[gI + 1] - rg[gI]) < dmin) break;
        const sa = pos ? M.sContP : M.sContE;
        S = sa[gI] + gF * (sa[gI + 1] - sa[gI]);
        tl = F_ELOSS * E / S; kind = 1;
        const pc = Math.sqrt(E * (E + 2 * ME)), bp = pc * pc / (E + ME);
        const tM = M.x0cm * (TH * bp / 13.6) * (TH * bp / 13.6);
        if (tM < tl) tl = tM;
        rRef = tl / M.x0cm;                                  // the step physics allows, in radiation lengths
        // growth of the squared scattering width per centimetre of path, for the path-length correction
        let c0 = 1 + 0.038 * Math.log(rRef * (E + ME) * (E + ME) / (pc * pc));
        if (c0 < 0.25) c0 = 0.25;
        kq = (13.6 / bp) * (13.6 / bp) * c0 * c0 / M.x0cm;
        if (nearK2 > 0) {
          const nc = near[cell];
          let dI;
          if (nc > 1) dI = (nc - 1) * h + dmin;
          else {
            dI = Infinity;
            const fx = x - ix * h, gx2 = (ix + 1) * h - x, fy = y - iy * h, gy2 = (iy + 1) * h - y;
            const L = ix > 0, R = ix < nx - 1, D = iy > 0, U = iy < ny - 1;
            if (L && mat[cell - 1] !== m) dI = fx;
            if (R && mat[cell + 1] !== m && gx2 < dI) dI = gx2;
            if (D && mat[cell - nx] !== m && fy < dI) dI = fy;
            if (U && mat[cell + nx] !== m && gy2 < dI) dI = gy2;
            let c;
            if (L && D && mat[cell - nx - 1] !== m) { c = Math.sqrt(fx * fx + fy * fy); if (c < dI) dI = c; }
            if (R && D && mat[cell - nx + 1] !== m) { c = Math.sqrt(gx2 * gx2 + fy * fy); if (c < dI) dI = c; }
            if (L && U && mat[cell + nx - 1] !== m) { c = Math.sqrt(fx * fx + gy2 * gy2); if (c < dI) dI = c; }
            if (R && U && mat[cell + nx + 1] !== m) { c = Math.sqrt(gx2 * gx2 + gy2 * gy2); if (c < dI) dI = c; }
          }
          let tI;
          if (nearP === 1) tI = dI * xp.nearK;                   // step proportional to the distance
          else { const lim = 3 * dI * dI / (nearK2 * kq); tI = lim < tl * tl * tl ? Math.cbrt(lim) : tl; }
          if (tI < tl) { const tmin = nearF * tl; tl = tI < tmin ? tmin : tI; if (dg) dg.cut++; }
        }
        if (noPLC) kq = 0;
        const sg = M.sig[gI] + gF * (M.sig[gI + 1] - M.sig[gI]), sdA = pos ? M.sigDP : M.sigDE;
        const st = sg + sdA[gI] + gF * (sdA[gI + 1] - sdA[gI]);
        if (pk) {
          lam = tl;                                            // mean path between kicks
          if (pkCapGas > 0 && M.gas && pkCapGas < lam) lam = pkCapGas;
          if (pkCapNear > 0 && near[cell] <= pkNearN && pkCapNear < lam) lam = pkCapNear;
          kq = 0;                                              // the kinked path is the path: nothing to correct
          stK = 1 / lam + st; sgK = sg;
          tl = -Math.log(rand()) / stK; kind = 6;              // 6: an event whose kind is drawn if the flight ends there
          if (pkHard > 0) { const tc = pkHard * F_ELOSS * E / S; if (tc < tl) { tl = tc; kind = 1; } }
        } else
        if (st > 0) { const tB = -Math.log(rand()) / st; if (tB < tl) { tl = tB; kind = rand() * st < sg ? 2 : 3; } }
      }
      let kap = 0;
      const b = bz[cell];
      if (b !== 0) {
        kap = sgn * KAPPA * b / Math.sqrt(E * (E + 2 * ME));
        const tF = DPHI / (kap < 0 ? -kap : kap);
        if (tF < tl) { tl = tF; kind = 1; }
      }
      // the straight step: in a field it is the chord of the arc, so the direction is turned by half the angle
      // t is the path travelled in this step and g the straight distance it covers
      let cu = u, cv = v, tx, ty, t, g;
      if (kap !== 0) {
        let L = tl;
        for (let pass = 0; ; pass++) {
          const a = 0.5 * kap * L, ca = Math.cos(a), sa = Math.sin(a);
          cu = u * ca + v * sa; cv = v * ca - u * sa;
          tx = cu > 0 ? ((ix + 1) * h - x) / cu : (cu < 0 ? (ix * h - x) / cu : Infinity);
          ty = cv > 0 ? ((iy + 1) * h - y) / cv : (cv < 0 ? (iy * h - y) / cv : Infinity);
          const tb = tx < ty ? tx : ty;
          if (tb >= tl) { t = tl; break; }
          if (pass) { t = tb; kind = 0; break; }
          L = tb;
        }
        g = t;
      } else {
        tx = u > 0 ? ((ix + 1) * h - x) / u : (u < 0 ? (ix * h - x) / u : Infinity);
        ty = v > 0 ? ((iy + 1) * h - y) / v : (v < 0 ? (iy * h - y) / v : Infinity);
        const tb = tx < ty ? tx : ty;
        // A scattered path is longer than the straight line joining its ends: over a path t the particle
        // advances t (1 - kq t / 2) on average. Without this the step would carry it too far.
        const gl = kq > 0 ? tl * (1 - 0.5 * kq * tl) : tl;
        if (tb < gl) {
          g = tb; kind = 0;
          const q = kq * tb;
          t = q < 1e-4 ? tb * (1 + 0.5 * q) : (1 - Math.sqrt(1 - 2 * q)) / kq;
        } else { g = gl; t = tl; }
      }
      if (t === Infinity) { lose(W, E + rest, sp); return; } // along z in empty space
      let xn = x + cu * g, yn = y + cv * g, dEs = 0;
      if (fr && reg[cell] === fr) W.fluE[m ? gI : gi(E) | 0] += t * wgt;
      if (m) {
        // the stopping power at the energy in the middle of the step, so a long step loses what many short ones would
        const half = 0.5 * S * t;
        if (half > 0.004 * E) { const sa = pos ? M.sContP : M.sContE, gm = gi(E - half), im = gm | 0; S = sa[im] + (gm - im) * (sa[im + 1] - sa[im]); }
        dEs = S * t;
        if (dEs > E) dEs = E;
        deposit(W, cell, m, dEs, sp); E -= dEs;
        if (dg) {
          dg.steps++;
          const r = reg[cell];
          if (r === 1 || r === 2) { let b = ((cu < 0 ? -cu : cu) * dg.nu) | 0; if (b >= dg.nu) b = dg.nu - 1; dg.byU[(r - 1) * dg.nu + b] += dEs; dg.len[(r - 1) * dg.nu + b] += t * M.rho; }
        }
      }
      if (kind === 0) {
        if (tx < ty) { if (cu > 0) { ix++; xn = ix * h; } else { xn = ix * h; ix--; } }
        else { if (cv > 0) { iy++; yn = iy * h; } else { yn = iy * h; iy--; } }
      }
      if (trace) trace(p.q, x, y, xn, yn);
      x = xn; y = yn;
      if (kap !== 0) {
        const a = kap * t, ca = Math.cos(a), sa = Math.sin(a);
        p.u = u * ca + v * sa; p.v = v * ca - u * sa;
        turn += a < 0 ? -a : a;
      }
      if (W.mirrorY && (iy < 0 || iy >= ny)) { iy = iy < 0 ? 0 : ny - 1; p.v = -p.v; }
      if (ix < 0 || ix >= nx || iy < 0 || iy >= ny) { leave(W, ix, iy, E + rest, sp); return; }
      if (turn > TURN_MAX) { W.trapped += (E + rest) * wgt; return; }
      if (m && t > 0) {
        // Multiple scattering over this step (Highland width). The logarithm is taken at the step that physics
        // allows, not at the step actually taken, so cutting a step at a cell edge does not change the scattering
        // per centimetre: the result does not depend on the grid, and a gas scatters like its liquid per gram.
        if (pk) {
          if (kind === 6) {
            const rk = rand() * stK - 1 / lam;
            if (rk >= 0) kind = rk < sgK ? 2 : 3;
            else if (E > ECUT) {
              const Em = pkMid ? E + 0.5 * dEs : E, pc2 = Em * (Em + 2 * ME), bp = pc2 / (Em + ME), b2 = pc2 / ((Em + ME) * (Em + ME));
              let corr = 1 + 0.038 * Math.log(rRef / (b2 > 1e-6 ? b2 : 1e-6));
              if (corr < 0.25) corr = 0.25;
              const a = (13.6 / bp) * (13.6 / bp) * (lam / M.x0cm) * corr * corr;      // squared width of the kick
              if (dg) dg.kicks++;
              if (pkRay) { const th = Math.sqrt(-2 * a * Math.log(rand())); rotate(p, Math.cos(th < 3.1 ? th : 3.1), 2 * Math.PI * rand()); }
              else { let ct = 1 + a * Math.log(rand()); if (ct < -1) ct = -1; rotate(p, ct, 2 * Math.PI * rand()); }
            }
          }
        } else {
        const Em = E + 0.5 * dEs, pc2 = Em * (Em + 2 * ME), bp = pc2 / (Em + ME), b2 = pc2 / ((Em + ME) * (Em + ME));
        const r = t / M.x0cm;
        let corr = 1 + 0.038 * Math.log(rRef / (b2 > 1e-6 ? b2 : 1e-6));
        if (corr < 0.25) corr = 0.25;
        const th0 = 13.6 / bp * Math.sqrt(r) * corr;
        const th = th0 * Math.sqrt(-2 * Math.log(rand()));
        if (!noScat) rotate(p, Math.cos(th < 3.1 ? th : 3.1), 2 * Math.PI * rand());
        }
        if (kind === 2 && E > KC) {
          // bremsstrahlung: pick the element, then sample the photon energy by rejection from 1/k
          let el = M.elements[0];
          if (M.elements.length > 1) { const re = rand(); for (const e of M.elements) { el = e; if (re <= e.cum) break; } }
          const bm = el.bmax[gI] + gF * (el.bmax[gI + 1] - el.bmax[gI]), lr = Math.log(E / KC);
          let k = KC;
          if (bm > 0) for (let tr = 0; tr < 60; tr++) { k = KC * Math.exp(lr * rand()); if (rand() * bm <= bremB(el, k, E + ME)) break; }
          if (k > E - 1e-6) k = E - 1e-6;
          const ph = { u: p.u, v: p.v, w: p.w };
          rotate(ph, Math.cos(Math.min(1.5, ME / (E + ME))), 2 * Math.PI * rand());
          E -= k;
          if (W.krad && p.kc >= 0) W.krad[p.kc] += k * wgt;
          push(0, k, x, y, ix, iy, ph.u, ph.v, ph.w, false);
        } else if (kind === 3 && E > (pos ? DCUT : 2 * DCUT)) {
          // a hard collision with an atomic electron, which leaves as a delta ray: sample the share of the
          // energy it takes from 1/eps2 and correct by rejection (Moller; Bhabha for a positron)
          const tau = E / ME, g1 = tau + 1, eta = DCUT / E;
          let eps = eta;
          if (!pos) {
            const a = (tau / g1) * (tau / g1), b = (2 * tau + 1) / (g1 * g1), gm = 2 + a / 4;
            for (let tr = 0; tr < 200; tr++) {
              eps = eta / (1 - (1 - 2 * eta) * rand());
              const xx = eps / (1 - eps);
              if (rand() * gm <= 1 + xx * xx + a * eps * eps - b * xx) break;
            }
          } else {
            const y1 = 1 / (tau + 2), y12 = 1 - 2 * y1, B1 = 2 - y1 * y1, B2 = y12 * (3 + y1 * y1), B3 = y12 * y12 * (1 + y12), B4 = y12 * y12 * y12;
            const bb = 1 - 1 / (g1 * g1);
            for (let tr = 0; tr < 200; tr++) {
              eps = eta / (1 - (1 - eta) * rand());
              if (rand() <= 1 - bb * eps * (B1 - eps * (B2 - eps * (B3 - eps * B4)))) break;
            }
          }
          const Wd = eps * E, Ep = E - Wd, phi = 2 * Math.PI * rand();
          const c1 = Math.sqrt(Ep * (E + 2 * ME) / (E * (Ep + 2 * ME))), c2 = Math.sqrt(Wd * (E + 2 * ME) / (E * (Wd + 2 * ME)));
          const dl = { u: p.u, v: p.v, w: p.w };
          rotate(dl, c2, phi + Math.PI);
          rotate(p, c1, phi);
          E = Ep;
          if (Wd > ECUT) push(-1, Wd, x, y, ix, iy, dl.u, dl.v, dl.w, false, p.kc); else { deposit(W, cell, m, Wd, 1); if (dg && (reg[cell] === 1 || reg[cell] === 2)) dg.loc[reg[cell] - 1] += Wd; }
        }
      }
    }
    // end of range
    const cell = iy * nx + ix, m = mat[cell];
    if (m) deposit(W, cell, m, E, sp); else lose(W, E, sp);
    if (dg && m && (reg[cell] === 1 || reg[cell] === 2)) dg.loc[reg[cell] - 1] += E;
    if (pos) {
      const c = 2 * rand() - 1, s = Math.sqrt(1 - c * c), phi = 2 * Math.PI * rand(), du = s * Math.cos(phi), dv = s * Math.sin(phi);
      push(0, ME, x, y, ix, iy, du, dv, c, false);
      push(0, ME, x, y, ix, iy, -du, -dv, -c, false);
    }
  }

  function protonHistory(W, p) {
    const h = W.h, nx = W.nx, ny = W.ny, mat = W.mat, bz = W.bz, trace = W.trace;
    const prim = p.first && ptW !== null;
    let x = p.x, y = p.y, ix = p.ix, iy = p.iy, E = p.E, turn = 0;
    for (let guard = 0; guard < 200000 && E > HCUT; guard++) {
      const cell = iy * nx + ix, m = mat[cell];
      if (prim) wgt = ptWeight(x, y);
      if (m === COL) { deposit(W, cell, COL, E, 3); return; }
      const u = p.u, v = p.v;
      let tl = Infinity, kind = 0, M = null, R = 0, rRef = 0;   // 0 boundary, 1 step limit, 2 nuclear, 3 end of range
      if (m) {
        M = MATS[m];
        R = ptab(M.pRange, E);
        tl = 0.2 * R + 0.002; kind = 1;
        rRef = tl / M.x0cm;
        if (tl >= R) { tl = R; kind = 3; }
        if (E > 10) { const tN = -Math.log(rand()) * M.lamNuc; if (tN < tl) { tl = tN; kind = 2; } }
      }
      let kap = 0;
      const b = bz[cell];
      if (b !== 0) {
        kap = KAPPA * b / Math.sqrt(E * (E + 2 * MP));
        const tF = DPHI / (kap < 0 ? -kap : kap);
        if (tF < tl) { tl = tF; kind = 1; }
      }
      let cu = u, cv = v, tx, ty, t;
      if (kap !== 0) {
        let L = tl;
        for (let pass = 0; ; pass++) {
          const a = 0.5 * kap * L, ca = Math.cos(a), sa = Math.sin(a);
          cu = u * ca + v * sa; cv = v * ca - u * sa;
          tx = cu > 0 ? ((ix + 1) * h - x) / cu : (cu < 0 ? (ix * h - x) / cu : Infinity);
          ty = cv > 0 ? ((iy + 1) * h - y) / cv : (cv < 0 ? (iy * h - y) / cv : Infinity);
          const tb = tx < ty ? tx : ty;
          if (tb >= tl) { t = tl; break; }
          if (pass) { t = tb; kind = 0; break; }
          L = tb;
        }
      } else {
        tx = u > 0 ? ((ix + 1) * h - x) / u : (u < 0 ? (ix * h - x) / u : Infinity);
        ty = v > 0 ? ((iy + 1) * h - y) / v : (v < 0 ? (iy * h - y) / v : Infinity);
        const tb = tx < ty ? tx : ty;
        if (tb < tl) { t = tb; kind = 0; } else t = tl;
      }
      if (t === Infinity) { lose(W, E, 3); return; }
      let xn = x + cu * t, yn = y + cv * t;
      if (m) {
        let En = 0;
        if (kind !== 3) {
          En = pinv(M.pRange, R - t);
          // energy straggling (Bohr), where the step is thick enough for a Gaussian to describe it
          const g = 1 + E / MP, sig = Math.sqrt(M.strag * t * (g * g + 1) / 2);
          if (sig < 0.6 * (E - En)) En += sig * gauss();
          if (En > E) En = E; else if (En < HCUT) En = 0;
        }
        deposit(W, cell, m, E - En, 3); E = En;
      }
      if (kind === 0) {
        if (tx < ty) { if (cu > 0) { ix++; xn = ix * h; } else { xn = ix * h; ix--; } }
        else { if (cv > 0) { iy++; yn = iy * h; } else { yn = iy * h; iy--; } }
      }
      if (trace) trace(2, x, y, xn, yn);
      x = xn; y = yn;
      if (kap !== 0) {
        const a = kap * t, ca = Math.cos(a), sa = Math.sin(a);
        p.u = u * ca + v * sa; p.v = v * ca - u * sa;
        turn += a < 0 ? -a : a;
      }
      if (W.mirrorY && (iy < 0 || iy >= ny)) { iy = iy < 0 ? 0 : ny - 1; p.v = -p.v; }
      if (ix < 0 || ix >= nx || iy < 0 || iy >= ny) { leave(W, ix, iy, E, 3); return; }
      if (turn > TURN_MAX) { W.trapped += E * wgt; return; }
      if (m && t > 0 && E > HCUT) {
        const pc2 = E * (E + 2 * MP), bp = pc2 / (E + MP), b2 = pc2 / ((E + MP) * (E + MP));
        const r = t / M.x0cm;
        let corr = 1 + 0.038 * Math.log(rRef / (b2 > 1e-6 ? b2 : 1e-6));
        if (corr < 0.25) corr = 0.25;
        const th = 13.6 / bp * Math.sqrt(r) * corr * Math.sqrt(-2 * Math.log(rand()));
        rotate(p, Math.cos(th < 3.1 ? th : 3.1), 2 * Math.PI * rand());
        if (kind === 2) {
          // nuclear collision: one secondary proton carries on; the rest is mostly neutrons and gammas
          const Es = E * rand(), rem = E - Es;
          deposit(W, cell, m, rem * NUC_LOCAL, 3);
          W.nuc += rem * (1 - NUC_LOCAL) * wgt;
          if (Es > HCUT) {
            const a = 0.35 * Math.sqrt(-2 * Math.log(rand()));
            rotate(p, Math.cos(a < 1.4 ? a : 1.4), 2 * Math.PI * rand());
            E = Es;
          } else { deposit(W, cell, m, Es, 3); E = 0; }
        }
      }
    }
    if (E > 0) { const cell = iy * nx + ix, m = mat[cell]; if (m) deposit(W, cell, m, E, 3); else lose(W, E, 3); }
  }

  /* A beam: { q: 0 photon | -1 electron | 1 positron | 2 proton, E (MeV) or lines: [[E, weight, tag?], ...],
   *   x, y (cm), width (cm, across the beam), angle (rad, 0 points along +x), iso (bool, all directions),
   *   div (rad, Gaussian spread of the direction in the plane), fan (rad, half-angle: uniform, or the cut-off
   *   of the Gaussian), tag (0..3), w (share of the particles when several beams run together) }
   * run() takes one beam or an array of beams. */
  function cumulative(list, weight) {
    const c = new Float64Array(list.length);
    let s = 0;
    for (let i = 0; i < list.length; i++) { s += weight(list[i]); c[i] = s; }
    for (let i = 0; i < list.length; i++) c[i] /= s;
    return c;
  }
  function pick(c) { const r = rand(); let i = 0; while (i < c.length - 1 && r > c[i]) i++; return i; }

  function run(W, beams, n) {
    if (!Array.isArray(beams)) beams = [beams];
    const h = W.h, hist = W.hist, nb = beams.length;
    const bc = nb > 1 ? cumulative(beams, b => (b.w === undefined ? 1 : b.w)) : null;
    const lc = beams.map(b => (b.lines ? cumulative(b.lines, l => l[1]) : null));
    const specScale = W.specMax > 0 ? NSPEC / W.specMax : 0;
    ptW = W.pt || null;
    if (W.xp && W.xp.nearK) buildNear(W);
    for (let k = 0; k < n; k++) {
      wgt = 1;
      const bi = bc ? pick(bc) : 0, beam = beams[bi];
      let E = beam.E, tag = beam.tag | 0;
      if (beam.lines) { const li = pick(lc[bi]), l = beam.lines[li]; E = l[0]; tag = l[2] === undefined ? li : l[2]; }
      let u, v, w = 0, x = beam.x, y = beam.y;
      if (beam.fano) {
        // born anywhere, with a chance proportional to the mass there, in any direction (the source of a Fano test)
        if (!W.fanoCum) {
          const c = new Float64Array(W.nx * W.ny);
          let a = 0;
          for (let i = 0; i < c.length; i++) { a += MATS[W.mat[i]].rho; c[i] = a; }
          W.fanoCum = c;
        }
        const c = W.fanoCum, r = rand() * c[c.length - 1];
        let lo = 0, hi = c.length - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (c[mid] < r) lo = mid + 1; else hi = mid; }
        x = ((lo % W.nx) + rand()) * h; y = (((lo / W.nx) | 0) + rand()) * h;
        const cz = 2 * rand() - 1, sz = Math.sqrt(1 - cz * cz), phi = 2 * Math.PI * rand();
        u = sz * Math.cos(phi); v = sz * Math.sin(phi); w = cz;
      }
      else if (beam.iso) { const c = 2 * rand() - 1, s = Math.sqrt(1 - c * c), phi = 2 * Math.PI * rand(); u = s * Math.cos(phi); v = s * Math.sin(phi); w = c; }
      else if (beam.pt) {
        // A point source at beam.pt, which may lie off the bench. The beam enters at x = beam.x, where it is
        // beam.width wide about beam.y. With a source of width spot (sigma) and a collimator at scd from it,
        // the edge of the field gets its geometric penumbra.
        const ps = beam.pt, L = beam.x - ps.x, half = (beam.width || 0) / 2;
        let ys = ps.y, ye = beam.y + (2 * rand() - 1) * half;
        if (ps.spot > 0 && ps.scd > 0 && ps.scd < L) {
          const mg = 3 * ps.spot * (L - ps.scd) / ps.scd, ac = half * ps.scd / L, yc0 = ps.y + (beam.y - ps.y) * ps.scd / L;
          for (let tr = 0; tr < 60; tr++) {
            ys = ps.y + ps.spot * gauss();
            ye = beam.y + (2 * rand() - 1) * (half + mg);
            if (Math.abs(ys + (ye - ys) * ps.scd / L - yc0) <= ac) break;
          }
        }
        const dy = ye - ys, nrm = Math.sqrt(L * L + dy * dy);
        u = L / nrm; v = dy / nrm; y = ye;
      }
      else {
        const a0 = beam.angle || 0;
        let a = a0;
        if (beam.div) { let d; do { d = beam.div * gauss(); } while (beam.fan && Math.abs(d) > beam.fan); a += d; }
        else if (beam.fan) a += (2 * rand() - 1) * beam.fan;
        u = Math.cos(a); v = Math.sin(a);
        if (beam.width) { const o = (rand() - 0.5) * beam.width; x -= Math.sin(a0) * o; y += Math.cos(a0) * o; }
      }
      let ix = Math.floor(x / h), iy = Math.floor(y / h);
      if (ix < 0) { ix = 0; x = 1e-9; } else if (ix >= W.nx) { ix = W.nx - 1; x = W.nx * h - 1e-9; }
      if (iy < 0) { iy = 0; y = 1e-9; } else if (iy >= W.ny) { iy = W.ny - 1; y = W.ny * h - 1e-9; }
      const eTot = E + (beam.q === 1 ? 2 * ME : 0);
      curTag = tag;
      W.nPrim++; W.eIn += eTot; W.tagIn[tag] += eTot; W.tagN[tag]++;
      push(beam.q, E, x, y, ix, iy, u, v, w, true);
      while (stack.length) {
        const p = stack.pop();
        wgt = p.wt;
        if (p.q === 0) photonHistory(W, p); else if (p.q === 2) protonHistory(W, p); else chargedHistory(W, p);
      }
      // what this one particle left in each region: counts, full-energy events and the pulse-height spectrum
      for (let r = 1; r <= NREG; r++) {
        const e = hist[r];
        if (e > 0) {
          W.hits[r]++;
          if (e >= 0.98 * eTot) W.full[r]++;
          if (specScale) { let bin = (e * specScale) | 0; if (bin >= NSPEC) bin = NSPEC - 1; W.spec[r * NSPEC + bin]++; }
          hist[r] = 0;
        }
      }
      if (++W.bCount === BATCH) {
        const cur = W.cur, sum = W.sum, sum2 = W.sum2;
        for (let c = 0; c < cur.length; c++) { const d = cur[c]; if (d !== 0) { sum[c] += d; sum2[c] += d * d; cur[c] = 0; } }
        W.nb++; W.bCount = 0;
      }
    }
  }

  // Energy scored in a region and channel: mean per source particle (MeV) and its standard error from the batches.
  function reading(W, r, ch) {
    const c = r * NCH + (ch || 0), tot = W.sum[c] + W.cur[c];
    const mean = W.nPrim ? tot / W.nPrim : 0;
    if (W.nb < 2) return { mean: mean, err: Infinity, batches: W.nb };
    const mb = W.sum[c] / W.nb, v = Math.max(0, W.sum2[c] / W.nb - mb * mb);
    return { mean: mean, err: Math.sqrt(v / (W.nb - 1)) / BATCH, batches: W.nb };
  }
  // Share of the source particles that left their full energy in a region.
  function peak(W, r) {
    const n = W.nPrim, f = n ? W.full[r] / n : 0;
    return { mean: f, err: n ? Math.sqrt(Math.max(f * (1 - f), 1 / n) / n) : Infinity };
  }

  // Tallies are sums, so worlds that ran the same scene separately can be added together.
  const SUMS = ['edep', 'matE', 'esc', 'cur', 'sum', 'sum2', 'hits', 'full', 'spec', 'tagIn', 'tagN', 'fluE', 'fluP', 'cspec'];
  const OPTIONAL = ['kerma', 'krad', 'colN', 'colE'];
  const NUMS = ['lost', 'trapped', 'nuc', 'eIn', 'nPrim', 'pristine', 'nb'];
  function takeTallies(W) {
    const t = {};
    for (const k of SUMS) t[k] = W[k].slice();
    for (const k of OPTIONAL) if (W[k]) t[k] = W[k].slice();
    for (const k of NUMS) t[k] = W[k];
    return t;
  }
  function addTallies(W, t) {
    for (const k of SUMS) { const a = W[k], b = t[k]; for (let i = 0; i < a.length; i++) a[i] += b[i]; }
    for (const k of OPTIONAL) if (W[k] && t[k]) { const a = W[k], b = t[k]; for (let i = 0; i < a.length; i++) a[i] += b[i]; }
    for (const k of NUMS) W[k] += t[k];
  }

  root.BeamEngine = {
    ME: ME, MP: MP, PCUT: PCUT, ECUT: ECUT, HCUT: HCUT, DCUT: DCUT, KC: KC, MATS: MATS, DET: DET, XTAL: XTAL, COL: COL,
    EGRID: EGRID, PGRID: PGRID, BATCH: BATCH, NREG: NREG, NCH: NCH, NTAG: NTAG, NSPEC: NSPEC, NCS: NCS, NG: NG, KAPPA: KAPPA,
    gi: gi,
    ELEMENT_MU: ELEMENT_MU,
    seed: seed, rand: rand, tab: tab, ptab: ptab, pinv: pinv, createWorld: createWorld, resetTallies: resetTallies,
    run: run, reading: reading, peak: peak, takeTallies: takeTallies, addTallies: addTallies,
    muAt: muAt, kleinNishina: kleinNishina, buildNear: buildNear, F_ELOSS: F_ELOSS,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
