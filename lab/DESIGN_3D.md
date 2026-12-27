# Beamline Lab 3D kit (`BL.gl`, `src/gl.js`)

The lab's WebGL 2 renderer owns the teaching views and works offline. Studio adds an optional Babylon.js lighting pass.
The 3D kit loads after `ui.js` in `tools/files.mjs` and follows DESIGN.md. The stage is dark in both themes, colour carries data, text is 12 px or
more, motion respects `prefers-reduced-motion`. Read this before adding a 3D view to a section.

## 1. Rules

1. **Show what the model computes.** A 3D view draws the section's own numbers (a dose grid, a phantom definition, the
   engine's tracks). Where the model is two-dimensional, say so on the page and do not invent the missing dimension:
   the planning system repeats its one calculated slice along the couch and fades it at the ends; the particle lab draws
   the engine's tracks in the plane the engine keeps them in and uses the third dimension for the energy deposited.
2. **Schematic parts are labelled schematic** (the generic linac: "Generic linac, schematic: not any manufacturer's
   machine. Sizes are typical"). No vendor look-alike hardware.
3. **Without WebGL 2 the section shows its 2D view with a one-line note** (`BL.gl.note(text)`). `BL.gl.view` returns
   `null`; nothing throws. The Node harness has no WebGL, so every section's 2D path is exercised by the tests.
4. **Never block input.** Build heavy geometry in slices or keep it small (an isosurface of a 176 × 120 slice takes a few
   milliseconds; a CT volume of 112 × 112 × 48 about 5 ms); run Monte Carlo in frame-sized slices.
5. **Pause when unseen.** A view draws only when something changed or moves, and not at all when it is off screen or the
   page is hidden (IntersectionObserver, `visibilitychange`). Animations go through `view.animate`.

### Studio

The normal build uses the checked-in [Babylon.js bundle](vendor/studio/README.md). Only a maintainer
updating that bundle needs the vendor toolchain. The build checks its SHA-256, compresses the script
and includes the licence texts in each page. The first Studio request inflates and checks the bytes
before executing the script. Concurrent requests share the load. No CDN or model files are needed.

Use `studio: true` on a view and attach its local toolbar button with `BL.studio.attach`. The callback
builds the scene and returns `key()` for changes to the drawing and `sync(camera)` for the current pose.
The controller renders only changed frames. An offscreen canvas supplies colour to the main view,
using the lab's camera and projection matrix. A mesh tagged `mat.studio` keeps its original depth,
selection and projected illumination. The original lab also draws the transparent geometry, labels,
beam’s-eye inset, numerical surfaces and export. The additional scene never advances the simulation.

- `machines_studio.js` and `ct_studio.js` reuse the equipment meshes, live transforms and room planes.
  Put wall trim into the coating texture so that the light and laser overlays meet the drawn surfaces.
- `particles_studio.js` draws a bench below the water. All track segments, timing, energy and depth
  marks on the water remain in the original view.
- `tank_studio.js` is a separate dialog that reads copies of the sampling kernel. It can show the
  three projections without a GPU. The dimensions describe the sensitive region only.

Automatic loading waits for the view to become visible. Software graphics and `?glbasic` start in
Classic. A tab-local preference belongs to one view and stays outside the saved set-up and learner
record. A late load cannot recreate a discarded view. Failure to load or upload a frame leaves
Classic available. Destroying a view releases its supplementary scene and context.

After `node build.mjs`, run `node tools/t_studio_assets.mjs` and `node tools/browser_tests.mjs studio`.
The Windows tests exercise software rendering and a browser with WebGL disabled. For hardware
checks run the individual scripts without `--software`. The detector test also needs `--browser`.

## 2. Support and the view

```js
if (BL.gl && BL.gl.supported()) { ... }            // false in Node, on old machines, or with ?nogl in the address
const v = BL.gl.view(box, {                         // a .gl-wrap (canvas, label layer, hint) appended to box; null without WebGL 2
  id: 'tps-3d-view', aspect: 0.58, minH: 280, maxH: 540, dprMax: 2,   // height from the width; backing store x devicePixelRatio
  camera: { target: [0, 0, 0], dist: 105, yaw: 48, pitch: 28, fov: 34, minDist, maxDist, minPitch, maxPitch },
  radius: 40,                                       // scene size, for the near and far planes
  shadows: { center, radius, dir },                 // optional: a 2048² shadow map from a directional light (the room)
  fog: [near, far, amount],                         // depth fade towards the stage colour
  vignette: 0.3, bg: ['--screen-2', '--screen'],    // the background gradient (tokens)
  label: 'aria label', hint: 'text' | false,
  onKey(ev) -> true to take a key, onPointer(kind, ev, [x, y]) -> true to take a gesture });
if (!v) box.appendChild(BL.gl.note('This browser does not offer WebGL 2, so ...'));
```

Interaction (built in): drag turns the camera about its target; Shift-drag, right-drag or two fingers move it; Ctrl or
Cmd with the wheel, or a pinch, zooms (a plain wheel scrolls the page, as on the 2D stage); double-click or double-tap
resets. On the focused canvas: arrows turn (Shift moves), + and − zoom, 0 or Home resets. Release a drag with speed and
the view coasts to a stop (not with reduced motion). `v.tools(prefix, file)` gives the toolbar buttons Reset view, zoom in,
zoom out and Save as PNG (ids `prefix-reset`, `prefix-zoom-in`, `prefix-zoom-out`, `prefix-png`); a view with viewpoints or a
clip gets the calmer row of section 5b. `v.onCamMove` is a list of functions called when a person moves the camera by hand
(a drag, a pinch, the wheel, a key that moves it); a press, a click or Tab calls none.

| Method | What it does |
|---|---|
| `v.mesh(geometry, material)` | a mesh node (below) |
| `v.lines(packed, opts)` | screen-space lines of any width from `BL.gl.segs()`: crisp, glowing (additive) or dashed |
| `v.points(packed, opts)` | glowing point sprites from `BL.gl.pts()` |
| `v.volume(vol, opts)` | ray-marched volume (MIP or composite) of `{ nx, ny, nz, x0, y0, z0, dx, dy, dz, v }` |
| `v.label(text, [x, y, z], { class, dx, dy, align, priority, always })` | an HTML label pinned to a point (12 px); returns `{ set, move, show, remove }` |
| `v.setLasers({ iso })` | red laser lines where the three planes through the isocentre meet surfaces with `lasers: true` |
| `v.setField({ src, inv, sad, jaws, leaves, leafW, leafN })` | the light field projected from the source on surfaces with `field: true` |
| `v.setClip([a, b, c, d])` | cut away where `a x + b y + c z + d > 0` on meshes with `clip: true` |
| `v.setInset({ rect(w, h), camera(), title })` | a second camera in a corner (the beam's-eye view); nodes with `layer: 'inset'` show only there, `'main'` only in the main view; neither view's bloom crosses the border (5a) |
| `v.setCamera(p, animate)`, `v.reset()`, `v.setHome(p)`, `v.zoom(f)` | camera |
| `v.animate(fn)` | `fn(dt, t)` every frame until it returns something other than `true`; returns a stop function |
| `v.redraw()`, `v.renderNow()`, `v.project(p)` | draw on the next frame, draw now, a world point in CSS pixels |
| `v.png(file)`, `v.snapshot(mime, q, scale)` | save the picture with its labels through `BL.save`; or a data URL (checks) |
| `v.setLabel(text)`, `v.destroy()` | the canvas's accessible name; free everything (call it in `leave`) |

The view survives a lost WebGL context: every node keeps its data on the CPU and is uploaded again when the context
comes back. HiDPI: the backing store is the CSS size times `devicePixelRatio` (at most `dprMax`). Theme: the view reads
the stage tokens and redraws on `BL.onTheme`. `BL.gl.views` lists the open views (for the console and tests).

## 3. Materials and nodes

`v.mesh(g, m)`: `color` (token, CSS colour or `[r, g, b]`), `alpha` (below 1: translucent), `emit`, `emitK`,
`spec: [strength, shininess]`, `rim`, `mode` (`'lit'`, `'glow'` additive with a fresnel edge and `glow: [x, y, z, k]`
falling off from a point, `'flat'` unlit, `'tex'` an unlit texture cut out where its alpha is low, `'litTex'` a lit
texture), `texture` (a canvas), `lasers`, `field`, `clip`, `zfade: [centre z, half length, fade]` (fade the ends of a
repeated slice), `grid: [spacing, strength]` (floor tiles), `cast` (shadow), `cull: false` (two-sided), `order`
(translucent sorting), `layer`, `transform`. `node.set(m)`, `node.setM(matrix)`, `node.setData(g)`, `node.show(on)`,
`node.remove()`.

Lines: `const s = BL.gl.segs(); s.add(a, b, linearColour, alpha, widthPx, t0, t1, s0, s1); s.path(points, ...); v.lines(s.done(), { add, glow, dash: [on, off] (world units), timed, time, decay: [seconds, floor], cap, depthTest: false })`.
With `timed`, a segment grows between its times `t0` and `t1` as `time` passes, and fades to `floor` after `decay`
seconds: the replay of particle tracks. `depthTest: false` makes an overlay, drawn last over everything.

Volumes: `{ lo, hi }` is the window (the transfer function: below `lo` clear, above `hi` opaque white), `mode: 'mip' |
'composite'`, `density` (per cm at full opacity), `opacityPower` (opacity rises as this power of the windowed value),
`clip`, `quality`, `tint`. Composite shading uses the field's gradient. The CPU copy of the same maths is
`BL.gl.march(vol, origin, dir, opts)`, with `rayBox` and `sample3`.

Draw order: background, opaque meshes and texture cut-outs, volumes, depth-tested lines, translucent meshes (back faces of
all in `order`, then front faces in reverse, so nested shells composite correctly), additive meshes and lines, sprites,
overlays. Give nested isodose shells increasing `order` from the outside in.

## 4. Geometry and isosurfaces

`BL.gl.geo`: `box`, `roundBox(sx, sy, sz, r, seg)` (rounded edges that catch the light), `cylinder(r1, r2, h, seg, { caps, a0,
a1 })`, `cone`, `sphere`, `torus`, `lathe(profile, seg)`, `extrude(polygon, depth, { caps })` (ear-clipped caps), `tube`,
`plane(w, d, nx, nz)` (x-z, facing +y, with texture coordinates), `merge([[g, matrix], ...])`, `fixWinding`.

`BL.gl.isosurface(grid, level)` is marching cubes on samples at `x0 + i dx` (inside is where the field is at or above the
level). The case table is generated at load time, not copied: on each cube face the crossings are joined (a face with
two opposite corners inside keeps those corners apart, the same for both cubes that share it), the segments are chained
into loops, a loop of four is split on the diagonal that does not lie on a face and longer loops are fanned round a
centre vertex, so the surface is closed and manifold. Normals come from the field's gradient and every triangle faces
outwards. `BL.gl.meshArea` and `BL.gl.meshVolume` measure a mesh (the tests compare them with an analytic sphere).

## 5. Look

The stage colours (`--screen`, `--screen-2`) make the background; lighting is a warm key light, a cool fill, a hemisphere
ambient and a rim, computed in linear light. Beams glow in `--lamp`; lasers are `--laser`; the light field is
`--lightfield`; isodose surfaces use `BL.ui.isoColor` (the dose colour map); dose and energy relief use the `dose` map;
CT volumes are grey with a faint warm tint for dense values. Hardware is neutral light grey with rounded edges, never a
vendor's shape or colours. Labels are dark pills with 12 px text (`dim`, `lamp`, `warn`, `plain` variants); a label that
would cover the inset or a label of higher priority moves a row or waits out of sight.

### 5a. The post path, the data flag, instances and the meter

- **Two paths.** With float colour buffers (`EXT_color_buffer_float` or `_half_float`, checked once on a throwaway canvas by
  `BL.gl.postCaps()`) a view draws into its own 4-sample target: attachment 0 RGBA16F colour (the same display-encoded values
  as the 8-bit path, unclamped where light adds up), attachment 1 RGBA8 with the glow in rgb and the data mask in alpha. The kit
  resolves both with `blitFramebuffer`, blurs the glow over five half-size steps (dual filter) and composes the canvas: decode,
  add the bloom, tone curve, encode. That canvas asks for no antialias and no depth. `?glbasic` in the address, or
  `BL.gl.basic = true` before a view is made, keeps the 8-bit path (the canvas's own multisampling, no bloom); so does a failed
  post shader or target (logged as `BL.gl post ...`). `v.path()` says which; `v.stats()` gives `path`, `samples` and `depth`.
- **When the post path fails.** At creation the canvas is swapped for a fresh one made for the 8-bit path. At run time (a target
  at a new size, or after a restored context) the canvas stays, so its listeners stay: everything of the post path, the programs,
  shared resources and node buffers are freed, made again for the 8-bit path, and the view draws into a frame of its own (RGBA8
  with a depth buffer, four samples where offered) that is resolved and copied to the canvas. Occlusion and edges are kept; the
  bloom is gone for the rest of the page (later views start on the 8-bit path).
- **Bloom** comes only from glow: `mode: 'glow'` meshes (half weight, as they are large), additive lines (`add: true`, unless
  `bloom: false`; weight 1.2), lasers (1.2), sprites (1). Never from a threshold, so white hardware does not glow.
  `bloom: 0..1` per view (default 1), `v.setBloom(k)`; the composite adds the blurred glow times `bloom × 0.8`. These were
  chosen by eye (14 Dec 2026) on the room with the beam on during an arc and on the tracks, in both themes, so the beam, the
  lasers and the tracks visibly glow while labels (page elements, never drawn in WebGL) and hardware stay clear. The room's
  beam is brighter while it is on (glow alpha 1.7 during the arc, 0.95 when off, 0.1 in Beam's-eye).
- **Bloom stays inside the inset.** The main view and the inset share one target (the inset is a scissored rectangle drawn after
  the main view, and its clear also clears the glow there), so the glow texture holds the main view's glow outside the rectangle
  and the inset's alone inside it. One blur over all of it would carry glow across the border both ways, so while an inset is on
  the post path blurs two chains: the main chain, whose input has the rectangle's glow zeroed (colour only; the alpha is the
  data mask and stays), and a second chain whose input is a copy of the rectangle alone. The composite (a variant compiled on the
  first frame with an inset, `#define INSET`) picks the bloom per pixel by a test against the rectangle in device pixels:
  inside it the second chain, outside it the first. Each pixel then depends only on glow of its own side, exactly: removing the
  main view's glow leaves every pixel inside the inset unchanged, and the converse (`t_gl.mjs`, section 12: 0/255 where 1/255
  is allowed; the build before the fix leaked 87/255 inwards and 130/255 outwards in the same scene, and a control view with no
  inset shows the same glow reaching the same pixels by 182/255). The data mask is read from the unchanged mask alpha, so data
  pixels are exact on both sides of the border. It needs no `OES_draw_buffers_indexed`: the copy is a `blitFramebuffer` of the
  rectangle and the zeroing a scissored, colour-masked clear. The second chain is limited by a scissor to the rectangle plus six
  texels of each level (its textures are cleared each frame, so what lies beyond is zero, which is what the border should be: the
  inset's glow stops at its frame), so it costs little more than the rectangle's share of the blur, plus one full-size clear.
  Measured on the room with its inset on (1394 x 864 canvas, three runs each, 15 Dec 2026, RTX 4060 Ti, Edge headless): GPU
  time 3.79 ms before and 3.87 ms after (timer-query mean, +2%); draw plus read-back median 5.4 ms both, 95th percentile 7.3 and
  7.8 ms. The cost is paid only while an inset is on: a view without one runs the same calls as before (two resolves, one chain,
  the plain composite; pixel for pixel the same as the build before, checked on a scene with glowing lines, a glow mesh, a lit
  box and a data patch) and makes none of the following. The second chain's textures (one RGBA8 and one set of levels) and the
  composite variant are made on the first frame with an inset and kept until the canvas changes size. If they fail (logged once,
  `BL.gl post composite (inset)`), the view blurs one chain as a view without an inset does, so the glow crosses the border
  again and nothing else changes.
- **Tone curve** (`BL.gl.tonemap(rgb)` on the CPU): the identity while the brightest linear channel is at or below 0.9; above,
  a shoulder of the same slope towards 1, hue kept, very bright cores lean to white. White 1.0 shows at 249 of 255.
- **`data: true`** on a material (volumes are data unless `data: false`): the exact sRGB encoding on both paths, no tone curve,
  no fog, no highlight, and the mask is written whole over opaque data, so bloom never reaches an opaque data pixel. A half-transparent
  data pixel (a volume that is part clear) is the one exception: its mask alpha is blended like its colour, so it takes a neighbour's
  bloom in proportion to its transparency (section 6 gives the measured 54/255). A flat data surface shows its colour-bar colour
  exactly; `t_gl.mjs` checks it in a real browser. A data *texture* (`mode: 'tex'`) is cut out, never part-transparent: a texel is drawn
  whole (interpolated alpha of a half or more) or not at all, so every texel drawn holds the colour it was given. The texture may be a
  canvas or an `ImageData`; give a cut-out texture as `ImageData`, because a canvas keeps colour premultiplied and moves texels of a low
  alpha by up to 16 levels. Set on the isodose shells, the planning slice texture and the particle
  lab's relief.
- **Draw order keeps data clean.** Opaque meshes, volumes, plain lines, translucent meshes that are not data, then opaque data,
  then translucent data (each translucent group: back faces, then front faces in reverse `order`), then light (glowing meshes,
  additive lines, sprites) and overlays. So no translucent cover, its tint or its highlight is ever drawn over a data surface:
  a data surface shows in front of translucent non-data even where the cover is nearer (the honest choice for a teaching view:
  the colour that carries the value is never changed). Light is still added over data (a track crossing the relief): the pixel
  then holds the data colour plus that light, exactly as on the 8-bit path, but takes no bloom, so tracks over the relief do
  not glow (they do wherever the relief is not).
- **Translucent data shows what lies behind it.** A data surface with alpha below 1 is a mix of its colour and what is behind;
  the mask marks the pixel and the composite writes that mix unchanged, the same on both paths (`t_gl.mjs`: translucent data
  over the beam and a lit textured patch match across paths within 2/255). An object behind translucent data that is hovered or
  selected would show its highlight through it, so such an object is marked `pick: { ..., tint: false }`: it is listed and
  picked, and its label or list entry shows the hover instead of a tint (the particle lab's water under the relief). The same holds
  for an object that is light added over data: the planning beams' glow, whose lift (1 + 0.8 times the highlight) would land on the
  isodose surfaces behind it. Their *unhovered* glow is still added over the data (up to 145/255 over most of an isodose surface's
  pixels in the default view, as a beam through the dose does); only the highlight is kept off, so the pixels of a hovered or selected
  beam equal those of the idle scene.
- **Lines over volumes.** Plain lines and overlays are drawn after volumes, so a line that crosses a volume covers its pixels, and a
  hovered one grows and brightens over them. The CT view's scan-field box is `tint: false` for this (its label shows the hover); the
  amber outline of the scanned slice is an overlay mark by design and is lit while hovered, over the volume's pixels too. Marks are
  not data, but they do hide the pixels they cross.
  A translucent data shell writes the full mask over whatever lies behind it, so a glowing beam behind a shell is clamped
  there without bloom (data is never changed; beams just look harder inside shells). Separate blending for the mask would
  need `OES_draw_buffers_indexed`, which is not everywhere.
- **Soft shadows**: 16 Poisson-disc samples turned per pixel, a normal offset of about a map texel and a small depth bias.
- **`v.instances(g, material, { matrices } | { positions, scales }, colors)`**: one draw (`drawElementsInstanced`) of n copies,
  each with its matrix (after the node's) and optional colour; `set` takes new instance data too; shadows, `show`, `remove`
  and a lost context as other nodes. Translucent instances are not sorted among themselves. `BL.gl.instanceData` packs.
- **Meter** (development only): `?fps` or `BL.gl.meter(true)` shows the draw time, the time between frames and the GPU time
  (`EXT_disjoint_timer_query_webgl2`) on each view; `v.stats()` returns the recent figures. The timer query is ended in a
  `finally`, so a draw that throws cannot leave it open.
- Ambient occlusion: left out (the room's soft shadows and the hemisphere light already ground the hardware).

### 5b. Scene access and clips (`src/gl_scene.js`, loaded right after `gl.js`)

Everything here is added to a view by `BL.gl.view` and is absent without WebGL 2 (no view, so no list, buttons or clip; nothing throws).

- **Objects and picking.** A node made with `pick: { id, name, weak, front, tint, keep }` in its material (or marked later with `v.markPick(node, pick)`)
  belongs to the object `id`; several nodes may share one id. The pointer's ray (`G.screenRay` from the inverse of `v.matrices().vp`)
  is tested on the CPU against the triangles of each pickable mesh in its own space (the box of its geometry first), and, for lines,
  against the segments in screen space (7 px). `weak`: picked only where nothing else is (the beam's glow, the slab the tracks lie
  on). `front`: an object inside a translucent one (the target in the phantom) wins over the translucent hit in front of it.
  `v.pickAt(x, y)` gives `{ id, name, t, point, node }` or `null`; the inset is not pickable. A mesh with `clip: true` is not
  hit on the side the view's clip plane cuts away (`v.clipPlane()`); z-fades and texture cut-outs are not looked at, so a
  view that fades or cuts out pickable parts must not rely on picking there. Hover (mouse only) lifts the
  object (a warm rim and a lift of its light, `node.hl` 0 to 1, in the lit, glow and line shaders on both paths); a click selects
  (a lift of 0.5); a click on nothing clears. A press that moves more than 5 px, a second finger or Shift is not a click, so
  dragging the camera never selects; a tap selects. **Data surfaces (`data: true`) are picked and listed but never tinted**,
  and nothing translucent is drawn over them (5a). `pick.tint: false`: never tinted either (an object under translucent data). `pick.keep(point) -> bool`: a mesh hit is dropped when it
  returns false (a throw keeps it); it is how a view that cuts parts out with a texture or fades them keeps picking honest (the planning
  view's slice plane drops hits in the cut-out corners).
  `v.hovered()`, `v.selected()`, `v.select(id, { frame })`, `v.hover(id)`, `v.frameObject(id)`, `v.on('select' | 'hover', fn)`.
- **The object list.** `v.enableObjects({ units, format(p, obj), axes, frame, open })` puts a collapsed `<details class="gl-objs">`
  "Objects in the scene" after the view: one button per object with name, position (the centre of its nodes' boxes, or
  `position()`; `format` turns it into text in the view's own units and axes, `axes` is the sentence that says which way they point) and
  state. `v.objectInfo(id, { name, state() -> text, position() -> [x, y, z], format, frame, virtual: true, visible(), highlight(level) })`
  sets those; a *virtual* object has no node (lasers and the light field are effects of surfaces) and is listed, not picked.
  Focus or hover on an entry lifts its object, a press selects it (and, with `frame`, moves the camera's target to it); selecting in
  3D marks the entry (`aria-pressed`) and the summary says "Selected: name". `v.updateObjects()` after the state changes (a short
  pause, and only the open list is redrawn); a node added or removed refreshes the list by itself.
- **Viewpoints.** `v.presets(['front', 'side', 'top', { id, label, sub, title, camera: params | () => params, enter(), leave() }])`
  before `v.tools()`. They go behind one "View" menu button (id `prefix-views`, menu `prefix-views-menu`, `BL.ui.menu`): Reset
  view first, then the viewpoints, each a menu item (`data-preset` its id, `aria-current` on the one in use) that calls
  `v.setCamera(params, true)` (no animation under reduced motion). The arrow keys move in the menu, Escape closes it, and
  closing or choosing puts focus back on the button. `v.activePreset()` is the viewpoint in use. It is left when another
  viewpoint, a zoom or a reset is asked for, or the camera is moved by hand (`v.onCamMove`); a click, a tap or Tab does not
  leave it. The orbit camera cannot roll, so the room's Beam's-eye looks along the beam for the gantry and couch angles but
  shows the collimator's turn only in the inset; `enter` hides the head's casing, and after `leave` it comes back only once
  the camera is out of the head's box, so the camera is never inside a solid casing.
- **Clips.** `v.clipSource({ seconds (the longest), fps, file, title, check(), start(), isDone(), stop() })` makes the toolbar's
  save button a "Save" menu (id `prefix-save`) of "Picture (PNG)" and "Clip (video)" in place of Save as PNG (without
  MediaRecorder and `captureStream` the plain PNG button stays); `v.recordClip({ ...same })` records now and returns
  `{ done: Promise<{ saved, bytes, type, ext, seconds, frames, file }>, cancel(), stop() }`. Each frame the view draws is painted with its
  labels (`v.paint(scale, canvas)`, the same as `snapshot`) on a 2D canvas whose `captureStream(fps)` a MediaRecorder reads (type:
  `G.pickMime`: vp9, vp8, mp4 with avc1); the file goes through `BL.save` as a Blob. `start` begins the page's own sequence
  (the room's arc, the tracks' replay; they run even under reduced motion because the person pressed the button), the clip ends
  when `isDone()` says so (after a short hold) or at `seconds`; without `start` the camera makes one turn. While it records, a
  "Cancel clip" button (`prefix-clip-cancel`) takes the Save button's place and focus, and a quiet "Recording… n s" shows;
  cancelling saves nothing. However a clip ends (saved, cancelled, the view closed), its capture stream's tracks are stopped and
  its 2D canvas emptied; the last data is asked for (`requestData`) before the recorder stops.
- **The toolbar** of a view with viewpoints and a clip is one calm row at 1280 and 1024 px: zoom in, zoom out, View, Save (the
  page's own buttons and status before them). Real buttons with names, text of 12 px or more, the page's tokens only.
- The kit's own hooks for this (in `gl.js`): `node.hl` and the `uHl` uniform, `v.matrices()`, `v.paint`, `v.afterDraw`, `v.opts`.
- Tests: `tools/t_gl.mjs` checks the ray, box, unprojection, clip-plane and format maths and the fallback in Node, and in a
  browser the hover, click, drag, list, menus, viewpoints (Beam's-eye through a click, Tab and a key), clips and their streams on
  the room (both paths) and the tracks, the toolbar's single row, and that hovering or selecting the water leaves the relief's
  pixels unchanged. The other three views have theirs in section 6 and the browser tier of section 7.

## 6. The views built on it

Six views use the kit: the treatment room, the planning dose view, the CT volume, the CT scanner room, the proton tracks and the MR spins.

| Section | View | Data shown |
|---|---|---|
| Treatment machines, view "3D room" (`#machines-room`, `-arc`, `-bev`) | generic C-arm linac, couch, phantom, lasers, light field, beam glow shaped by jaws or a generic 40-pair MLC fitted to the target, beam's-eye-view inset, collision check of boxes with a red warning, arc animation | geometry of this page (typical sizes); IEC 61217 scales as read by this program |
| Planning system, panel "3D dose view" | isodose surfaces of the calculated dose (marching cubes), body and structures, beams, a slice plane that cuts the model away | the planning system's one slice, repeated over 16 cm along the couch and faded at the ends |
| CT simulator, panel "The phantom in 3D" | MIP or composite ray marching; the window is the transfer function; cut planes; the scanned slice marked | the phantom's shapes at the CT numbers the scanner model predicts for each material (`expectedHU`) |
| CT simulator, panel "The scanner room in 3D" (`#ct-room`, its own panel right after the volume's; `src/mods/ct.js`, `room3dMount`) | a generic CT scanner built from the kit's shapes: floor with the kit's grid, a split gantry (a rounded ring, its front half drawn clear as in a cut-away) with a 70 cm bore, a rotating frame carrying the tube and a detector arc, the couch (top, carriage, column, base), the page's phantom lying on it, an amber disc for the scanned slice, the scan field's circle, the fan of x-rays as a glowing wedge, the lasers | geometry and the page's own numbers only: the phantom (its first shape's outline), the slice thickness, the scan field of view, the tube potential, the projection being acquired; typical sizes, labelled schematic |
| Proton and ion lab, tab "Tracks in 3D" (`#particles-tracks`) | the engine's tracks (protons and electrons glowing, photons dashed), replay in the engine's order, depth fade, relief of the energy deposited | `W.trace` of the engine for the first histories; `W.edep` of many more |
| MR physics lab, part "Spins and signal" (`#mrphys-spins`, `#mrphys-spins-3d`; `src/mods/mrphys_spins.js`, `make3d` and `update3d`) | the fan of isochromats as lines from the origin with dots at their tips, the net magnetisation as an amber arrow with its label, the path of its tip, B1 as an arrow while a pulse is on, a disc and axes; the frame is the rotating or the laboratory one, and Play, step and speed drive it | the engine's Bloch simulation (`BL.mr.runner`, set up by `BL.mr.spins.plan`): a drawn subset of the simulated isochromats, their mean as the net magnetisation; nothing is drawn that the engine did not compute |

### What the later views offer (graphics slice 2, 15 Dec 2026)

- **Planning dose view** (`src/mods/tps_3d.js`; pure text in `BL.tps3d`: `posText`, `structId`, `structState`, `bodyState`, `beamState`,
  `shellState`, `planeState`, `texel`). Objects: `plane` (the slice plane), `body`, `struct-<name>`, `beam-N` (the glow meshes, `weak`, `tint: false`: the beam's label turns to the lamp colour on hover, list hover or selection), and
  `iso-<level>` (data, so never tinted). Each entry states real numbers: a structure's kind, its area in the slice and the highest
  dose in it as a percentage of the reference; a beam's gantry angle (IEC 61217), field, MU and energy; a surface's level in % and
  cGy. Positions are in the page's slice frame (x to the right and y down from the slice's top left corner, z along the couch from the
  middle), as the 2D picture and the beams' isocentre fields give them, and the list's sentence says so. The body, the structures
  and the beams are `tint: false` (they lie over or under translucent data, or are light added over it), so their hover shows in the list and
  the labels, not as a tint; the body and the unlabelled structures have no label, so their hover shows in the list entry only (a known limit). The plane
  is picked with `keep` (not in the texture's cut-out corners). Viewpoints: Front (along the couch, as the 2D slice), Side, Top. No
  clip (Save stays a picture button). The slice texture is an `ImageData` whose alpha is the outline's smoothed edge (0 to 255) and whose colour is exact in every texel,
  the rim's and the cut-out ones' too (as a canvas it was premultiplied, and the 5 % of rim texels were off by up to 16.5 levels); the shader draws a
  data texel whole at an alpha of a half or more (the 0.5 contour of the smoothed outline, a fraction of a cell inside the old cut-out edge), so every drawn texel
  is the colour map's colour. The plane's slider, its clamp and the list's text share one limit, `BL.tps3d.planeLim`: 8 cm along the couch, and half the slice
  across it rounded down to the slider's 0.5 cm (the slider ran to 20 cm while the plane stopped at 15, so the list said y -3.0 for a plane at y 0.0). Page beam selection is
  unchanged (it is inline in `tps.js`).
- **CT volume** (`src/mods/ct.js`, `vol3dMount`; pure text in `BL.ct.vol3dText`). Objects: `phantom` (virtual: rendering, window), `slice` (the
  amber outline lines, picked), `cut` (virtual: the cut plane), `box` (the scan field's lines, `weak`). **The volume is ray marched, so it
  has no surface to pick**: a click on it picks nothing, the list says so, and its entry is a virtual one. Pressing the virtual entries
  (the volume, the cut plane) centres the camera on the volume's middle or the cut at the page's own distance (`frame`); an entry with
  neither a node nor a `frame` keeps the camera's distance. The open list follows the window, the rendering and the cut (`apply` calls
  `v.updateObjects()`). Viewpoints Front, Side, Top. No clip.
- **CT scanner room** (`src/mods/ct.js`, `room3dMount`, one contiguous block after `vol3dMount`; pure text and numbers in `BL.ct.room3dText`, sizes in `BL.ct.ROOM`). The label reads "Generic CT scanner, schematic: not any
  manufacturer's machine. Sizes are typical, in centimetres." (rule 2). It is the CT page's second view (`BL.gl.views[1]`, id `ct-room-view`), mounted by one call in `build` and freed by one in `leave`;
  it is told of a new phantom, field or slice by `vol3d.update` (which the page already calls from `set`), wrapped once, and of a press on Scan by a listener on the button. **It reads the page, never writes it**: the phantom
  and the slice, scan field and tube potential from `V.st`, the projection being acquired from `V.job.pj` (`view`, `nproj`). Nothing in it enters a calculation. Objects (nine, all listed with real numbers): `gantry`, `tube`,
  `detector`, `fan` (the glow, `weak`), `scanplane` (the amber disc and its two outlines, `weak`), `sfov` (the scan field's circle, dashed, `weak`), `couch`, `phantom`, and `lasers` (virtual). Positions are in cm from
  the isocentre, the centre of the scanned slice: x to the right and y up as seen from the foot of the couch (the axial image's own axes), z along the couch, positive towards its foot and away from the gantry, and the list's
  sentence says so. Geometry: bore 70 cm across, housing 184 cm across and 72 cm deep with a 12 cm slot in which the turning frame (a clear plate with a rim at each edge) carries the tube 57 cm from the isocentre and
  detector modules every 3° on a circle round the tube (97 cm), so the detector is 40 cm from the isocentre on the axis. The couch rises or falls so that the phantom's centre is on the isocentre (a different outline moves it:
  the head's 9.5 cm against the thorax's 12 cm); the phantom is the outline of the first shape of the page's phantom as an elliptic cylinder 100 cm long (the model has one slice and no length; the list says so). The fan's half-angle
  is `asin(field / 2 / 57)` for the page's scan field (20.5° for 40 cm), so it covers the field; the amber disc is the slice thickness drawn 4 times thicker so that a 1 to 10 mm slice shows (the list says so). The page's scan model
  traces parallel rays, so the fan is the geometry of a clinical scanner, drawn as light, and the list and the page's note say that. **Motion:** while the page's job is in its projection stage the tube, detector and fan turn once, the angle
  being 360° times the projection acquired over the number of projections (`v.animate`, read-only); with reduced motion (`BL.ui.reduced()`) they stay at the angle they had (the state reads "not animated, because motion is reduced"),
  and when the acquisition ends the tube stops where it is ("stopped after the last projection of n"). At rest it stands at 20° from the top. Viewpoints: Front, Side, Top and "Down the bore" (the isocentre, 150 cm out along the couch).
  Save is a menu: the picture and an orbit clip (no `start`, so the camera turns once). The room draws the lasers on the floor, the couch top and the phantom (three planes through the isocentre, the axial one on the scan plane;
  the walls carry none, so the three lines stay readable). The fan glows (bloom), nothing in the room is data. Without WebGL 2 the panel shows one line (`ct-room-nogl`) and nothing throws (the Node tier checks it).
  Frame time (15 Dec 2026, RTX 4060 Ti, Edge headless, 697 × 418, dpr 1, 120 frames, camera turning each frame, three runs): default path median 1.3, 1.1, 1.1 ms and 95th percentile 3.1, 2.9, 2.8 ms; `?glbasic` median 1.0, 1.1, 1.0 ms and
  95th percentile 1.5, 1.7, 1.7 ms.
- **MR spins** (`src/mods/mrphys_spins.js`, `make3d`, `update3d`, `access3d`; pure text in `BL.mrSpins3d`). Objects: `net` (line and cone head),
  `fan` (the isochromat lines), `b1` (listed always, state "off: no RF pulse now"; its nodes are hidden then so it cannot be picked),
  `trace` (the tip's path), `frame` (disc and axes, `weak`). Positions are the magnetisation as a fraction of its equilibrium value,
  Mx, My, Mz in the laboratory frame and Mx', My', Mz in the rotating one (physics axes, mapped back from the view's by `G3`); the view has
  no lengths and its sentence says so. The points at the isochromats' tips and the labels are not picked. Viewpoints: Front, Side and Top
  (pitch 89, looking down B0, so the disc is the 2D transverse plane; the camera's pitch limit was raised from 85 to 89 for it); the page's
  own camera (yaw 120) stays the default and Reset view. A clip records Play from the start to the end of the sequence (the speed
  as set), through `BL.save` as `spins-and-signal.webm`. The open list follows the simulation (`update3d` calls `v.updateObjects()`, a pause of 120 ms between redraws).
- **Colour on every view.** The browser tier (section 7) puts a flat `data: true` patch of a known colour of the dose map beside a bright
  glowing strip into each of the six real views (the CT scanner room is the CT page's second view), on both paths, and reads it back. Measured (15 Dec 2026, Edge headless, 1280 px): the data
  patches differ from their exact sRGB value by 0/255 on all six views and both paths; the unmarked patch of the same colour differs by 49
  to 51/255 on the default path (57/255 in the scanner room; so the test can fail) and by 1/255 on `?glbasic`, which has no bloom. The planning view's slice texels equal
  the CT grey washed with `BL.ui.colormap('dose')` (0.5 level, rounding), and the plane seen straight on shows them within 0.6/255 at eight
  places (with the translucent isodose surfaces drawn over it a pixel shows their mix, by design); isodose-surface and plane pixels beside
  the beams' glow (which stays added over them, idle or not) are unchanged by 0/255 when the bloom is switched off, or the body, a structure or
  a beam is hovered (by the pointer or in the list) or selected, and equal on the two paths within 1/255. A beam left tinted would change
  them (the test's control: up to 46/255 on 2442 of 2591 isodose pixels before the fix), so the check can fail. The CT volume's pixels equal `BL.gl.march` over the background within 1/255 (the value `s + (1 - s)` times the
  background in maximum-intensity mode); a glowing strip beside a fully opaque pixel changes it by 0/255. **Not exact:** a half-transparent
  volume pixel takes the bloom of a strong neighbour in proportion to its transparency on the default path (54/255 at 0.52 beside six stacked
  strips), because the volume's mask alpha is blended like its colour; nothing in the CT view glows, so nothing there ever blooms (a check).

### Known limits of the three later views

- Hovering the body or a structure without a label shows only in the list entry (6 in the review of 15 Dec 2026).
- The inset's post-path fallback catches a shader failure, not an incomplete framebuffer of its second chain (`fboTex` checks no status) (10).
- Picking ignores the z-fade and texture cut-outs except through `keep`.

## 7. Testing and checking

`node tools/t_gl.mjs`: the fallback path on every 3D route, marching cubes on a sphere (area and volume within 3%,
closed and manifold on a random field), the matrix, camera and projection maths, the ray-marching maths, and each
section's 3D calculations, predictions and missions. In a browser, `BL.gl.views[0].snapshot('image/jpeg', 0.9)` returns
the picture with its labels; check the console for shader messages (a failed shader logs `BL.gl <name> shader: ...` and
the view falls back to null).

### The browser tier

The Node tests have no WebGL, so the pictures and the colour are checked in a real browser (Edge or Chrome, found by `tools/browser.mjs`; set `BL_BROWSER` to choose one; when none is found the checks skip with a note).

- `node tools/t_gl.mjs --browser` builds the page if it is older than the kit's sources, then checks that data colours (`data: true`) reach the canvas unchanged beside a bright glowing beam (largest difference 2/255 allowed, and an unmarked patch must differ so the check can fail), on the default and the `?glbasic` path, after a lost and restored context, and the scene access and clips of the room and the tracks. `node tools/t_gl.mjs` runs it as a child.
- `node tools/t_gl.mjs --browser-views` (also a child of the full run, about 3 minutes): the colour patch test of section 6 on all six views on both paths, the CT scanner room's list, viewpoints, picking, redraw on a new phantom, field and slice, the tube turning during a scan and still with reduced motion, glow and clip (`BL_VIEWS_ONLY=ctroom` runs that view alone while developing), and the scene access of the planning view, the CT volume and the MR spins: the list, viewpoints, picking, one-row toolbar, the plane's texels, bloom on and off, hover and selection leaving data unchanged, the volume against `BL.gl.march`, and the MR clip saved through `BL.save`. The Node tier tests the pure text functions of the three views and `pick.keep`.
- `tools/browser.mjs` drives the browser over the DevTools protocol with Node's built-ins (no package). Its commands are `shot`, `frames`, `errors` and `probe`; its functions (`launch`, `openView`, `waitView`, `canvasPixels`, `frameTimes`) and the steps that reach each of the six views (`VIEWS`; an entry's `vi` is the view's place in `BL.gl.views`, 1 for the scanner room) are described in its header.
- `tools/feature_probe.html` opens from disk and lists what the browser offers for the graphics (WebGL 2, float colour buffers, multisampling, the timer query, recording); `node tools/browser.mjs probe` prints it.
- Frame times: `node tools/browser.mjs frames <view>`, or `?fps` in the address for the kit's own meter (`view.stats()`).

### Planned optional tool: an offline geometry check

A Blender-side script that reads a chamber mesh and independently checks its bounds and volume against the tank model is planned as an optional offline development tool. It would live outside the build and the test runner (`lab/tools/visual_blender/`) and be added only together with the asset it checks, the generator that makes the asset, and a README that records where both came from. None of that is committed yet, so the tool is not part of the program.
