/* Beamline Lab tutorials for the own-data upgrade of the CT simulator (#ct), MR and PET (#imaging) and Motion and margins (#motion).
   One tutorial for each own-data feature. Each uses the built-in sample (synthetic, with known values), so a trainee without
   images can follow it; with your own phantom images the same steps apply and the answers will be yours. Every numeric answer was
   worked out through the simulators' own functions (BL.ct.own, BL.imaging.own, BL.motion.own) and is checked again by tools/t_upg_img.mjs.
   Nothing here is a measurement of a real scanner, magnet or patient: the samples are made by this program. */
(function () {
  'use strict';
  const BL = window.BL, A = BL.addTutorial;

  // ==================================================================================================================
  // CT 1: noise and uniformity
  // ==================================================================================================================
  A({ id: 'upgctnoise', title: 'Noise and uniformity on your own CT phantom', area: 'imaging', level: 1, minutes: 30,
    summary: 'Load a CT phantom image (here the built-in sample), find the phantom, measure the CT number and noise of water, and run the five-region uniformity test with a tolerance you choose.',
    modules: ['ctsim', 'imagingqa'],
    needs: 'That water reads 0 HU, that noise is the standard deviation of the CT numbers in a uniform region, and that it falls as one over the square root of the dose.',
    steps: [
      { h: 'Load an image', go: ['ct-own', 'Open the My phantom tab'],
        body: '<p><b>Purpose.</b> The same tools that measure the simulated scan can measure a phantom image from your own scanner. Use phantom or QA images only: a file with patient identifiers is flagged and its identifiers are never read.</p>' +
          '<p><b>Do this.</b> Press <b>Load a sample phantom</b>. (With your own files, drop them on the box: a single DICOM slice, or several slices one after another, TIFF or PNG. CT numbers are taken as stored, after the rescale slope and intercept in the file. If the file has no pixel size, enter it.) The image stage now shows <i>Image: my phantom</i>, and the right-hand picture is a map of the local noise.</p>' +
          '<p><b>What to look for.</b> A 20 cm cylinder of water in air with eight round inserts and a bright dot (a thin wire). <b>What can go wrong.</b> A pixel size that is wrong by a factor (the program reads the size from the file; check the line under the box).</p>' },
      { h: 'Find the phantom and measure uniformity',
        body: '<p><b>Do this.</b> In the section <i>Uniformity and noise</i> the phantom radius has been found from the image (everything above −500 HU, with holes inside ignored). Leave the region radius at 1 cm and the tolerance at 5 HU, then press <b>Measure uniformity</b>.</p>' +
          '<p>One region sits at the centre and four at 12, 3, 6 and 9 o’clock, one centimetre in from the edge. The tile reports the largest difference between an edge region and the centre; the second tile is the standard deviation in the centre region, which is the image noise.</p>' +
          '<p><b>What can go wrong.</b> A phantom that is not centred in the image, or a region that overlaps an insert: the test assumes uniform water.</p>',
        ask: [{ q: 'Radius of the phantom found from the image (the box under "Phantom radius")?', ans: 10, tol: 0.15, unit: 'cm',
            why: '<p>10 cm: the sample is a 20 cm cylinder. The radius is found from the outermost pixel above −500 HU along 24 rays from the centre, so the low-density inserts inside do not make it smaller.</p>' },
          { q: 'Largest difference between an edge region and the centre?', ans: 0.3, tol: 1.5, unit: 'HU',
            why: '<p>A fraction of an HU. The sample is perfectly uniform apart from noise, so the difference you see is the noise of the region means: about 3.8 HU ÷ √(pixels in the region), under 1 HU. A real scanner shows a few HU of cupping or capping here when its calibration has drifted.</p>' },
          { q: 'Image noise: standard deviation in the centre region?', ans: 3.8, tol: 0.5, unit: 'HU',
            why: '<p>About 3.8 HU against the 4 HU built into the sample (the region has only a few hundred independent pixels, so it varies a little). Noise is the standard deviation of the CT numbers in a uniform region; it is not the same as the mean.</p>' }] },
      { h: 'Dose and noise',
        body: '<p><b>Think.</b> Quantum noise in CT falls as one over the square root of the number of photons detected. If you want the noise of the sample above halved, by how much must the dose (mAs, at the same kV and slice thickness) rise?</p>',
        ask: { q: 'Factor by which the dose must rise to halve the noise?', ans: 4, tol: 0.05, unit: '×',
          why: '<p>Four. Noise ∝ 1 / √dose, so halving it needs four times the dose. This is why diagnostic protocols accept a noise level that is just low enough for the task, and why planning CT protocols are tuned for CT-number accuracy and a complete outline more than for low noise. The simulator’s Image quality tab measures the same slope on a simulated phantom.</p>' } },
      { h: 'Read a result critically',
        body: '<p><b>Think.</b> The tolerance you typed (5 HU) is a typical figure for water, not a requirement. A uniformity result inside it does not prove the CT numbers of bone or lung are right.</p>',
        ask: { q: 'Your uniformity test passed with 1 HU of difference. A colleague says the CT-to-density curve must therefore be right. What is wrong with that argument?',
          model: '<p>Water uniformity only tests the water point and the flatness of the image. The curve depends on the CT numbers of lung, fat and bone as well, which depend on the tube potential, the filtration, the phantom size and the reconstruction. Bone in particular shifts by hundreds of HU between 80 and 140 kV while water stays at zero. The curve needs its own test with inserts of known density, at each tube potential used clinically (see the calibration tutorial).</p>' } },
    ],
    wrap: '<p>You found a phantom in an image, measured the noise and the uniformity with the same functions the simulator uses, and set the tolerance yourself. With your own phantom, check the pixel size first, keep the regions inside uniform material, and compare with your own baseline: a result is only meaningful against the acceptance value your scanner started from.</p>',
    refs: [['bushberg', 'the chapters on computed tomography'], ['iaeadiag', '']] });

  // ==================================================================================================================
  // CT 2: MTF
  // ==================================================================================================================
  A({ id: 'upgctmtf', title: 'The MTF of your own CT images, from a wire and from an edge', area: 'imaging', level: 2, minutes: 35,
    summary: 'Measure the modulation transfer function of an image from the response to a thin wire and from an edge, compare the two, and relate the 50% frequency to the size of the smallest detail.',
    modules: ['ctsim', 'iqmetrics'],
    needs: 'That the MTF is the Fourier transform of the line spread function, normalised to 1 at zero frequency, and that a Gaussian blur of standard deviation σ has MTF exp(−2π²σ²f²).',
    steps: [
      { h: 'Set up', go: ['ct-own', 'Open the My phantom tab'],
        body: '<p><b>Do this.</b> Load the sample phantom (<b>Load a sample phantom</b>). It contains a thin wire at x = 0, y = −3 cm and the phantom’s own edge at x = 10 cm. The sample was blurred by a Gaussian of 0.55 mm standard deviation, so the true answer is known.</p>' +
          '<p>In the rail, <b>Measure</b> group, choose the Region tool and set the region centre to x = <b>0</b>, y = <b>−3</b> cm. The MTF is measured in a patch around that marker.</p>' +
          '<p><b>What can go wrong.</b> A marker that is not on the wire: the patch is then mostly background and the result is noise.</p>' },
      { h: 'The wire',
        body: '<p><b>Do this.</b> In section 4 choose <b>Wire or point</b>, half-width <b>1.5 cm</b>, wire diameter <b>0.3 mm</b>, and press <b>Measure MTF at the marker</b>.</p>' +
          '<p>The patch is background-subtracted, its rows and columns are summed into line spread functions, and the Fourier transform magnitude (divided by the transform of the wire’s own width) is the MTF. The dashed curve is the true MTF of the sample, for checking.</p>',
        ask: [{ q: 'Spatial frequency at which the MTF falls to 50%?', ans: 3.5, tol: 0.3, unit: 'lp/cm',
            why: '<p>About 3.5 lp/cm. For a Gaussian blur of σ = 0.55 mm the MTF is exp(−2π²σ²f²) and falls to 0.5 at f = √(ln 2 / 2) / (π σ) = 3.41 lp/cm; the measurement is within a few per cent of that.</p>' },
          { q: 'Image Nyquist limit shown in the tiles (set by the pixel size of 0.7 mm)?', ans: 7.1, tol: 0.1, unit: 'lp/cm',
            why: '<p>1 / (2 × 0.07 cm) = 7.14 lp/cm. The image cannot represent detail finer than this whatever the scanner did: it is a limit of the grid, not of the MTF.</p>' }] },
      { h: 'The edge',
        body: '<p><b>Do this.</b> Move the marker to the phantom’s edge: x = <b>10</b>, y = <b>0</b> cm. Choose <b>Edge</b>, half-width <b>0.8 cm</b>, and measure again.</p>' +
          '<p>The edge is located in each row, every pixel is placed by its distance from the fitted line, and the oversampled edge response is differentiated into a line spread function. A slightly slanted edge samples more finely than the pixel; this one is almost vertical, so the sampling is coarser and the result is noisier.</p>' +
          '<p><b>What can go wrong.</b> The phantom edge is curved: a wide patch spreads the edge and lowers the MTF. That is why the half-width is small.</p>',
        ask: { q: 'Spatial frequency at which the edge MTF falls to 50%?', ans: 3.0, tol: 0.4, unit: 'lp/cm',
          why: '<p>About 3.0 lp/cm, a little below the wire result and the true 3.4 lp/cm, because the circular edge is not a straight line and the near-vertical edge is sampled only at the pixel pitch. Two methods that disagree by 10% on a good image are a reminder that an MTF carries its own measurement uncertainty.</p>' } },
      { h: 'What the number means',
        body: '<p><b>Think.</b> A rough rule: the smallest line pair that is still visible has a period of 1 / f (f the frequency where the MTF is a few per cent), and one half of that period is the width of one bar. At the 50% frequency the bars are wider than the smallest visible detail.</p>',
        ask: [{ q: 'Width of one bar of a line pair at the 50% frequency of 3.46 lp/cm (a period of 1 / f)?', ans: 1.45, tol: 0.1, unit: 'mm',
            why: '<p>Period = 1 / 3.46 cm = 2.89 mm; one bar is half of that, 1.45 mm. The MTF at 10% (about 6 lp/cm here) corresponds to bars of about 0.8 mm: the limit of what can be resolved with the noise of this image.</p>' },
          { q: 'You switch from a standard to a sharper (bone) kernel. What happens to the MTF and to the noise, and why?',
            model: '<p>A sharper kernel gives the high frequencies more weight in the filtered back-projection, so the MTF stays high to a larger frequency (the 50% and 10% frequencies rise) and the noise, which is mostly at high frequencies, rises with it. Resolution and noise are traded; no kernel gives both. The simulator’s Image quality tab shows the same trade on a simulated wire.</p>' }] },
    ],
    wrap: '<p>You measured the MTF of an image two ways and saw that they differ by method and by patch. Your own images carry the reconstruction kernel they were made with, so quote the kernel and the pixel size with any MTF you report, and compare with the same scanner’s acceptance value.</p>',
    refs: [['bushberg', 'the chapters on image quality and computed tomography'], ['iaeadiag', '']] });

  // ==================================================================================================================
  // CT 3: calibration from an own phantom
  // ==================================================================================================================
  A({ id: 'upgctcal', title: 'A CT-number to density curve from your own phantom, saved for the planning system', area: 'imaging', level: 2, minutes: 40,
    summary: 'Measure the inserts of an electron-density phantom image, enter each insert’s nominal relative electron density, fit the two-segment curve, compare it with the simulator’s prediction and save it where the planning system reads it.',
    modules: ['ctsim', 'imagingqa'],
    needs: 'That a photon dose algorithm needs relative electron density, and that the CT-number-to-density curve belongs to one scanner and one tube potential.',
    steps: [
      { h: 'Load the phantom and place regions', go: ['ct-own', 'Open the My phantom tab'],
        body: '<p><b>Do this.</b> Load the sample phantom. For each of the eight inserts set the region marker to its centre (rail, <b>Measure</b> group: x, y, and radius <b>0.8 cm</b>) and press <b>Add the region at the marker</b>. The sample’s inserts, with the nominal relative electron densities its documentation would give:</p>' +
          '<table class="tbl"><thead><tr><th>Insert</th><th>x, y (cm)</th><th>Nominal rel. electron density</th></tr></thead><tbody>' +
          '<tr><td>Lung, inhale</td><td>5.54, 2.30</td><td>0.198</td></tr><tr><td>Lung, exhale</td><td>2.30, 5.54</td><td>0.496</td></tr><tr><td>Adipose-like (a water substitute at 0.90 g/cm³, about −100 HU)</td><td>−2.30, 5.54</td><td>0.900</td></tr><tr><td>Muscle-like</td><td>−5.54, 2.30</td><td>1.050</td></tr>' +
          '<tr><td>Trabecular bone-like</td><td>−5.54, −2.30</td><td>1.156</td></tr><tr><td>Dense bone-like</td><td>−2.30, −5.54</td><td>1.390</td></tr><tr><td>Cortical bone</td><td>2.30, −5.54</td><td>1.781</td></tr><tr><td>Air</td><td>5.54, −2.30</td><td>0.001</td></tr></tbody></table>' +
          '<p>Type each value in the last column of the region table.</p><p><b>What can go wrong.</b> A region that touches the edge of an insert (partial volume), or the wrong density against the wrong insert.</p>',
        ask: { q: 'Mean CT number of the cortical bone insert (centre 2.30, −5.54; radius 0.8 cm)?', ans: 1693, tol: 15, unit: 'HU',
          why: '<p>About 1693 HU: the nominal value of cortical bone at 120 kV in this model. The sample was made from the simulator’s nominal values with noise and blur, so the measured means agree to within a fraction of an HU; with your own scanner the difference between measured and nominal is the finding.</p>' } },
      { h: 'Fit and read the curve',
        body: '<p><b>Do this.</b> Set the tube potential used (120 kV). The curve is fitted as soon as three regions have a density: one line through air, lung and soft tissue, another through the bone-like inserts, joined where they meet. The chart shows your points, your fit and, dashed, the simulator’s prediction at the same kV.</p>',
        ask: [{ q: 'Relative electron density the fitted curve gives for water (0 HU)?', ans: 1.0, tol: 0.02, unit: '',
            why: '<p>1.00: the soft-tissue line passes through water at 0 HU with a slope of about 1 per 1000 HU (1.0 × 10⁻³ per HU), which is what a Compton-dominated tissue does.</p>' },
          { q: 'Largest misfit of the two lines to the eight points (the tile)?', ans: 0.03, tol: 0.02, unit: '',
            why: '<p>About 0.03: two straight lines cannot follow every insert, and the largest departure is usually in the lung or the dense-bone region. It is a measure of how good the two-line model is, not of the measurement. Many planning systems use a table of more points; the two-segment fit is the minimum.</p>' },
          { q: 'Slope of the bone segment, per 1000 HU?', ans: 0.46, tol: 0.03, unit: '',
            why: '<p>0.46 per 1000 HU: bone gains less electron density per HU than soft tissue (about 1.0 per 1000 HU) because calcium’s photoelectric absorption lifts the CT number of bone without adding electrons in proportion.</p>' }] },
      { h: 'Save it for the planning system', go: ['tps', 'Open the planning system'],
        body: '<p><b>Do this.</b> Press <b>Save for the planning system</b>. The curve is written where the planning system reads it, in the same form as the simulator’s own saved curve, with the note that it came from your phantom. Open the planning system: the physics settings use it for CT-based dose calculation.</p>' +
          '<p><b>What can go wrong.</b> A curve made at 120 kV used for scans taken at 80 or 140 kV. A real calibration needs one curve for each tube potential in clinical use, made with the clinical protocol and a phantom of a size like the patient.</p>',
        ask: { q: 'A colleague builds the curve from a small head-size phantom and applies it to a large pelvis scan at the same kV. Which inserts will misread, and which will not?',
          model: '<p>The bone-like inserts will misread: a larger patient hardens the beam more, so bone and other high-atomic-number materials read a different CT number from the same material in a small phantom (in the simulator the bone insert reads some hundreds of HU lower in a wide phantom than its nominal value). Water, fat, muscle and lung attenuate almost entirely by Compton scattering, like water, so their CT numbers hardly move with size or tube potential. The curve should therefore be made with a phantom of a similar size to the patient, or checked against one.</p>' } },
    ],
    wrap: '<p>You made a CT-number to relative-electron-density curve from images of a phantom, saw how well two lines describe it, compared it with the simulator’s prediction and saved it for the planning system. Treat a curve like this as a commissioning measurement: the documented densities of your phantom, one curve per tube potential, a size like the patient, and a check against a second phantom.</p>',
    refs: [['bushberg', 'the chapter on computed tomography'], ['icru50', '']] });

  // ==================================================================================================================
  // MR 1: uniformity and SNR
  // ==================================================================================================================
  A({ id: 'upgmruni', title: 'Uniformity and signal-to-noise of an MR phantom image', area: 'imaging', level: 2, minutes: 35,
    summary: 'Measure the integral uniformity and the signal-to-noise ratio of a uniform MR phantom image, by a single-image and a two-image method, and see why the method must be stated.',
    modules: ['mri', 'iqmetrics'],
    needs: 'That MR magnitude images have a non-zero, Rayleigh-distributed background, and that SNR depends on how the noise is measured.',
    steps: [
      { h: 'Load the sample', go: ['imaging-own', 'Open the My phantom images tab'],
        body: '<p><b>Do this.</b> Press <b>Sample: uniform phantom, two images</b>. The sample is a water-like disc of 90 mm radius with a slow brightening towards the centre (6%) and noise of σ = 20 on a signal near 1000, two images with different noise. With your own data, load two repeats of the same scan (the second image is picked in the box <i>Second image</i>).</p>' +
          '<p><b>What to look for.</b> The region tool (drag on the image) gives the mean and the standard deviation in a circle. The Window tool, or Shift and drag, changes the window; <b>Auto window</b> resets it.</p>' },
      { h: 'Measure',
        body: '<p><b>Do this.</b> Keep <i>Uniformity and SNR</i> and the acceptance at 87.5% (a typical figure; use your own protocol), then press <b>Measure uniformity and SNR</b>.</p>' +
          '<p><b>Method.</b> The phantom is everything above half the 95th percentile. Integral uniformity: the mean in 1 cm × 1 cm windows over the central 80% of the radius, then 100 × (1 − (high − low) / (high + low)). SNR single image: the mean of a central circle (half the phantom radius) over σ, where σ is the standard deviation of four corner patches of background divided by 0.655, the ratio for Rayleigh-distributed background. SNR by difference: the mean of the two images over the standard deviation of their difference divided by √2.</p>',
        ask: [{ q: 'Integral uniformity?', ans: 97.9, tol: 1.5, unit: '%',
            why: '<p>About 98%. The brightening of 6% at the centre falling to about 2% at 80% of the radius gives a high window near 1066 and a low window near 1022, so (high − low) / (high + low) is about 2%.</p>' },
          { q: 'SNR by the single-image method?', ans: 51.2, tol: 6, unit: '',
            why: '<p>About 51. The signal in the central circle is about 1050 and σ about 20.6, estimated from the background (the raw background SD is 13.5, which is 0.655 of σ).</p>' },
          { q: 'SNR by the two-image difference method?', ans: 51.8, tol: 6, unit: '',
            why: '<p>About 52, within a few per cent of the single-image value, because the sample noise is white and independent. The two methods agree only when the noise is the same in the background and in the object and uncorrelated between pixels.</p>' }] },
      { h: 'Why the method matters',
        body: '<p><b>Think.</b> A scan is repeated with four signal averages instead of one (everything else the same).</p>',
        ask: [{ q: 'By what factor does the SNR rise?', ans: 2, tol: 0.05, unit: '×',
            why: '<p>√4 = 2: signal adds linearly, uncorrelated noise as the square root of the number of averages.</p>' },
          { q: 'A scanner with parallel imaging and a smoothing filter gives a single-image SNR of 80 and a difference SNR of 55 on the same phantom. Which is nearer the truth, and why do they differ?',
            model: '<p>Neither is simply right; they measure different things. With parallel imaging the noise is not uniform and not white: it is higher in some places (the g-factor) and the background outside the object is not representative of the noise inside. Smoothing filters suppress the background noise differently from the noise inside the object, so the single-image method (which uses the background) can be optimistic. The difference method measures the noise where the signal is, but it assumes the two images are identical apart from independent noise. State the method with every SNR, and compare only like with like.</p>' }] },
    ],
    wrap: '<p>You measured uniformity and SNR with two stated methods and saw why they must be named. With your own images, check that the background is not masked, that the two repeats are identical in every setting, and compare with the phantom’s baseline from acceptance testing.</p>',
    refs: [['mcrobbie', ''], ['bushberg', 'the chapters on magnetic resonance imaging']] });

  // ==================================================================================================================
  // MR 2: geometric distortion
  // ==================================================================================================================
  A({ id: 'upgmrdist', title: 'Geometric distortion of an MR grid phantom', area: 'imaging', level: 2, minutes: 35,
    summary: 'Find the markers of a grid phantom image, fit the nominal lattice, and measure how far each marker is from where it should be, against distance from the centre of the magnet.',
    modules: ['mri', 'mrsequences'],
    needs: 'That gradient non-linearity and field inhomogeneity displace image features, more at larger distance from the isocentre, and that radiotherapy planning from MR needs the distortion over the region treated.',
    steps: [
      { h: 'Load the grid', go: ['imaging-own', 'Open the My phantom images tab'],
        body: '<p><b>Do this.</b> Press <b>Sample: grid phantom</b>. It is a 20 mm square grid of bright markers (197 inside a 160 mm radius) imaged with a smooth cubic warp: the displacement is zero at the centre and grows with the cube of the distance. The test switches to <i>Geometric distortion</i>. Set the pitch to <b>20 mm</b>, markers <b>Bright</b>, tolerance <b>1 mm</b> and press <b>Measure distortion</b>.</p>' +
          '<p><b>What can go wrong.</b> The wrong marker polarity (bright against dark) or the wrong pitch: the program then finds few markers or matches them to the wrong grid nodes.</p>' },
      { h: 'Read the result',
        body: '<p><b>Method.</b> Markers are found by thresholding at half the peak above the background and taking intensity-weighted centroids. Each is given its grid index from the nominal pitch, the nominal lattice is fitted with the best rotation and shift and no change of scale, and the distortion is the distance from each marker to its nominal place. The arrows (magnified ten times) show the displacement vectors.</p>',
        ask: [{ q: 'Largest distortion over the whole phantom?', ans: 3.7, tol: 0.4, unit: 'mm',
            why: '<p>About 3.7 mm at the outermost markers (160 mm out). The built-in warp is 3 mm at 150 mm; at 160 mm the cubic law gives 3 × (160 / 150)³ = 3.64 mm, and the measurement is within a fraction of a millimetre of it.</p>' },
          { q: 'Largest distortion within 100 mm of the centre?', ans: 0.65, tol: 0.25, unit: 'mm',
            why: '<p>About 0.65 mm. The cubic law gives 3 × (100 / 150)³ = 0.89 mm at exactly 100 mm; the outermost marker inside 100 mm is a little nearer in. The distortion grows so steeply that the answer depends strongly on the radius you ask about.</p>' },
          { q: 'Distance from the centre at which the first marker exceeds 1 mm?', ans: 103, tol: 8, unit: 'mm',
            why: '<p>About 103 mm. Solving 3 (r / 150)³ = 1 gives r = 150 × (1/3)^(1/3) = 104 mm. Read it from the chart of distortion against distance: it is where the points cross the tolerance line.</p>' }] },
      { h: 'What it means for treatment planning',
        body: '<p><b>Think.</b> A target 12 cm from the isocentre of a magnet with this distortion is outlined on an MR image.</p>',
        ask: [{ q: 'Using the cubic law d = 3 (r / 150)³ mm, how large is the displacement at 120 mm?', ans: 1.5, tol: 0.1, unit: 'mm',
          why: '<p>3 × (120 / 150)³ = 1.54 mm. A displacement of this size is comparable with a typical planning margin and can move the edge of a small target across the edge of the dose. It is one reason MR-based planning needs distortion checked over the region treated, with the sequence and bandwidth used clinically (chemical-shift and susceptibility distortion, which depend on the patient and the sequence, come on top of the gradient distortion measured here).</p>' },
          { q: 'Your phantom shows 0.4 mm of distortion at 100 mm. A radiotherapy MR scan of a patient with a hip prosthesis is planned on the same magnet. Is the phantom result enough to trust the patient image near the prosthesis? Explain.',
            model: '<p>No. The phantom measures the gradient non-linearity of the empty magnet with the phantom’s own sequence. Near a metal implant the field is disturbed locally by the difference in magnetic susceptibility, which produces much larger displacements (and signal loss) along the readout direction that depend on the metal, the sequence and the readout bandwidth, and that are not in the grid result. The patient image needs its own assessment, for example a higher bandwidth, comparison with CT, or a phantom with the same kind of object.</p>' }] },
    ],
    wrap: '<p>You measured gradient-type distortion from a grid, against radius, with the assumptions stated. With your own phantom, check the pitch and the polarity, expect a different pattern (often not rotationally symmetric), and quote the sequence, bandwidth and field strength with the result.</p>',
    refs: [['mcrobbie', ''], ['bushberg', 'the chapters on magnetic resonance imaging']] });

  // ==================================================================================================================
  // Motion 1: density, gating, residual motion
  // ==================================================================================================================
  A({ id: 'upgmotpdf', title: 'Your breathing trace: position density, gating and residual motion', area: 'planning', level: 2, minutes: 35,
    summary: 'Load a breathing trace (time and position; here the built-in sample), see how the target spends its time, and find the gating duty cycle and the residual motion for a phase window.',
    modules: ['motion', 'positioning'],
    needs: 'That a target spends most of the breathing cycle near end-exhale, and that gating switches the beam off outside a window.',
    steps: [
      { h: 'Load a trace', go: ['motion-own', 'Open the My breathing trace tab'],
        body: '<p><b>Do this.</b> Press <b>Use the sample trace</b> (with your own data press <b>Load a trace</b>: a table with time in s or ms and position in mm or cm; larger values are taken as inhale). The sample is 120 s of breathing with a period of about 4.2 s and a peak-to-peak amplitude of about 14 mm, with some breath-to-breath variation.</p>' +
          '<p><b>What to look for.</b> The tiles give the breaths found (from the minima of the smoothed trace), the period, the range from the 5th to the 95th percentile, and the mean position above the lowest value in the first 10 s.</p>',
        ask: [{ q: 'Mean breathing period found?', ans: 4.4, tol: 0.3, unit: 's',
            why: '<p>About 4.4 s (27 breaths in 120 s). The sample was generated with a nominal period of 4.2 s and a few per cent of variation in each cycle, so the average found from the minima differs slightly from the nominal value.</p>' },
          { q: 'Range of position from the 5th to the 95th percentile?', ans: 14.5, tol: 1, unit: 'mm',
            why: '<p>About 14.5 mm, close to the 14 mm built into the sample (its breaths vary by about 12% in size). A percentile range ignores the few extreme breaths; the full range (largest minus smallest) is a little wider (17.5 mm here), and is what an ITV drawn on every sample must cover.</p>' }] },
      { h: 'The probability density',
        body: '<p><b>Look at</b> the chart <i>Probability density of the position</i>. The time-weighted histogram is the fraction of time the target spent in each 0.5 mm of position. The shaded band is the 5th to 95th percentile over 200 resamples of 10-second blocks of your trace: it shows how much the density would change had different breaths been recorded.</p>' +
          '<p>The target spends most of the time near the low (exhale) end, with a long tail towards inhale. That skew puts the time-weighted mean below the middle of the range.</p>',
        ask: { q: 'Time-weighted mean position above the lowest value of the first 10 s?', ans: 5.3, tol: 0.8, unit: 'mm',
          why: '<p>About 5.3 mm, well below the mid-point of the range (about 8.7 mm): for this waveform the time average is 3/8 of the amplitude. A plan made on the mean position (the mid-ventilation approach) is centred where the target spends its time, not in the middle of the excursion.</p>' } },
      { h: 'Gate the beam',
        body: '<p><b>Do this.</b> In the rail set the gating window to <b>30</b>% and gate on <b>Phase</b>. The chart <i>Gating: residual motion against duty cycle</i> repeats this for windows from 10% to 100%.</p>',
        ask: [{ q: 'Duty cycle with a 30% phase window?', ans: 30, tol: 5, unit: '%',
            why: '<p>About 30%: the beam is on for the 30% of each cycle around end-exhale. The treatment takes 1 / 0.30 = 3.3 times as long as an ungated one.</p>' },
          { q: 'Residual motion while gated (SD of position)?', ans: 0.2, tol: 0.3, unit: 'mm',
            why: '<p>About 0.2 mm against 5.2 mm for the whole trace: the target hardly moves while it dwells at end-exhale. The residual stays small up to a window of about 30% and then climbs, because a wider window starts to include the rise towards inhale; at 100% it is the full SD of 5.2 mm.</p>' }] },
      { h: 'The cost',
        body: '<p><b>Think.</b> Gating looks free in the chart, but it is not.</p>',
        ask: { q: 'List two things that gating costs or risks, and one assumption about the breathing record that it relies on.',
          model: '<p>It lengthens the treatment by 1 / duty cycle (and so the time the patient must hold still, and the time for the machine), and it needs a surrogate signal (a belt, a camera or a marker) that is reliably linked to the position of the target: if the link drifts, the beam is on at the wrong time. It assumes that the position at a given phase or amplitude is the same from breath to breath; baseline drift moves an amplitude window away from the target (try a trace with drift) and a change in the pattern of breathing after the planning scan breaks the phase relation. Margins for gating must include the residual motion in the window and the uncertainty of the surrogate.</p>' } },
    ],
    wrap: '<p>You turned a breathing record into a position density with an uncertainty band, set a gating window and read the duty cycle and the residual motion. With your own trace check the sign (low = exhale), the units, the length (a minute or two at least) and that the trace is typical of the treatment.</p>',
    refs: [['aapm365', ''], ['icru62', '']] });

  // ==================================================================================================================
  // Motion 2: ITV against mid-ventilation
  // ==================================================================================================================
  A({ id: 'upgmotitv', title: 'ITV and mid-ventilation margins from your own breathing trace', area: 'planning', level: 3, minutes: 35,
    summary: 'Compare the margin that covers every sample of your trace (the internal target volume) with the margin that gives 95% of the dose when the plan is made on the mean position (mid-ventilation), for a target of your chosen size.',
    modules: ['motion', 'positioning'],
    needs: 'The idea of a margin as the distance from the CTV to the 95% isodose of the static plan, and of a Gaussian dose edge of a given penumbra.',
    steps: [
      { h: 'Load and set the target', go: ['motion-own', 'Open the My breathing trace tab'],
        body: '<p><b>Do this.</b> Load the sample trace. In the rail set the CTV radius to <b>15</b> mm, the penumbra σp to <b>3</b> mm and the gating window to <b>30</b>%. The table at the foot lists six ways to deal with the motion, computed with the same functions as the simulated breathing page.</p>' },
      { h: 'The two margins',
        body: '<p><b>The ITV</b> covers every sample: its margin is half the full range of the trace. <b>Mid-ventilation</b> plans on the time-weighted mean position and asks for the dose criterion (95% of the dose at the CTV edge once the time spent in each position is counted). The tiles at the top give both.</p>',
        ask: [{ q: 'ITV margin (half the full range of the trace)?', ans: 8.7, tol: 0.6, unit: 'mm',
            why: '<p>8.7 mm: the trace runs from 0 to 17.5 mm, so half of the full range is 8.7 mm.</p>' },
          { q: 'Mid-ventilation margin for 95% of the dose?', ans: 5.7, tol: 0.5, unit: 'mm',
            why: '<p>5.7 mm. It is smaller than the ITV margin because the extreme positions are visited only briefly: the dose at the edge of the CTV averages over the time spent there, and the penumbra of 3 mm spreads it further.</p>' },
          { q: 'How much smaller is the mid-ventilation margin than the ITV margin, per side?', ans: 3.0, tol: 0.8, unit: 'mm',
            why: '<p>About 3 mm per side, so about 6 mm in the length of the field for a 15 mm radius CTV. The margin that gives the ITV itself 95% of the dose (7.1 mm in the table) is smaller than the cover-every-sample margin, because the extremes are visited briefly.</p>' }] },
      { h: 'What the comparison hides',
        body: '<p><b>Think.</b> The dose-based margin comes from one trace, in one dimension.</p>',
        ask: { q: 'Give two reasons the mid-ventilation margin from a single 2-minute trace may be too small for the whole course.',
          model: '<p>Breathing changes between the planning record and the treatment (amplitude, period, baseline), and a single trace samples only a few dozen breaths: the density band in the chart shows how uncertain the density is. A baseline drift or a mean position that differs from the planning scan acts as a systematic error that this estimate does not contain, and the margin must be combined with the set-up and delineation errors (in quadrature, as the Combining page does). The estimate also assumes motion along one axis and a CTV that is a simple shape.</p>' } },
    ],
    wrap: '<p>You compared two ways of putting breathing into a margin with your own trace. Use the density band to judge how stable the dose-based margin is, and remember that its assumptions (one dimension, a representative trace, a stable baseline) are part of the answer.</p>',
    refs: [['icru62', ''], ['aapm365', '']] });
})();
