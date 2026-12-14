# Beamline Lab 3D kit (`BL.gl`, `src/gl.js`)

Real-time 3D in WebGL 2, written for this program: no library, no download, no network. It is loaded right after `ui.js`
(`tools/files.mjs` BASE) and follows DESIGN.md: the stage is dark in both themes, colour carries data, text is 12 px or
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
zoom out and Save as PNG (ids `prefix-reset`, `prefix-zoom-in`, `prefix-zoom-out`, `prefix-png`).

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
| `v.setInset({ rect(w, h), camera(), title })` | a second camera in a corner (the beam's-eye view); nodes with `layer: 'inset'` show only there, `'main'` only in the main view |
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

### 5a. The post path, the data flag, instances and the meter (draft; to be finished)

- **Two paths.** With float colour buffers (`EXT_color_buffer_float` or `_half_float`, checked once on a throwaway canvas by
  `BL.gl.postCaps()`) a view draws into its own 4-sample target: attachment 0 RGBA16F colour (the same display-encoded values
  as the 8-bit path, unclamped where light adds up), attachment 1 RGBA8 with the glow in rgb and the data mask in alpha. The kit
  resolves both with `blitFramebuffer`, blurs the glow over five half-size steps (dual filter) and composes the canvas: decode,
  add the bloom, tone curve, encode. That canvas asks for no antialias and no depth. `?glbasic` in the address, or
  `BL.gl.basic = true` before a view is made, keeps the 8-bit path (the canvas's own multisampling, no bloom); so does a failed
  post shader or target (logged as `BL.gl post ...`). `v.path()` says which.
- **Bloom** comes only from glow: `mode: 'glow'` meshes (half weight), additive lines (`add: true`, unless `bloom: false`),
  lasers, sprites. Never from a threshold, so white hardware does not glow. `bloom: 0..1` per view (default 0.6), `v.setBloom(k)`.
- **Tone curve** (`BL.gl.tonemap(rgb)` on the CPU): the identity while the brightest linear channel is at or below 0.9; above,
  a shoulder of the same slope towards 1, hue kept, very bright cores lean to white. White 1.0 shows at 249 of 255.
- **`data: true`** on a material (volumes are data unless `data: false`): the exact sRGB encoding on both paths, no tone curve,
  no bloom on those pixels (nor bleeding onto them). A flat data surface shows its colour-bar colour exactly; `t_gl.mjs`
  checks it in a real browser. Set on the isodose shells, the planning slice texture and the particle lab's relief.
- **Soft shadows**: 16 Poisson-disc samples turned per pixel, a normal offset of about a map texel and a small depth bias.
- **`v.instances(g, material, { matrices } | { positions, scales }, colors)`**: one draw (`drawElementsInstanced`) of n copies,
  each with its matrix (after the node's) and optional colour; `set` takes new instance data too; shadows, `show`, `remove`
  and a lost context as other nodes. Translucent instances are not sorted among themselves. `BL.gl.instanceData` packs.
- **Meter** (development only): `?fps` or `BL.gl.meter(true)` shows the draw time, the time between frames and the GPU time
  (`EXT_disjoint_timer_query_webgl2`) on each view; `v.stats()` returns the recent figures.
- Ambient occlusion: left out (the room's soft shadows and the hemisphere light already ground the hardware).

### 5b. Scene access and clips (`src/gl_scene.js`, loaded right after `gl.js`)

Everything here is added to a view by `BL.gl.view` and is absent without WebGL 2 (no view, so no list, buttons or clip; nothing throws).

- **Objects and picking.** A node made with `pick: { id, name, weak, front }` in its material (or marked later with `v.markPick(node, pick)`)
  belongs to the object `id`; several nodes may share one id. The pointer's ray (`G.screenRay` from the inverse of `v.matrices().vp`)
  is tested on the CPU against the triangles of each pickable mesh in its own space (the box of its geometry first), and, for lines,
  against the segments in screen space (7 px). `weak`: picked only where nothing else is (the beam's glow, the slab the tracks lie
  on). `front`: an object inside a translucent one (the target in the phantom) wins over the translucent hit in front of it.
  `v.pickAt(x, y)` gives `{ id, name, t, point, node }` or `null`; the inset is not pickable. Hover (mouse only) lifts the
  object (a warm rim and a lift of its light, `node.hl` 0 to 1, in the lit, glow and line shaders on both paths); a click selects
  (a lift of 0.5); a click on nothing clears. A press that moves more than 5 px, a second finger or Shift is not a click, so
  dragging the camera never selects; a tap selects. **Data surfaces (`data: true`) are picked and listed but never tinted.**
  `v.hovered()`, `v.selected()`, `v.select(id, { frame })`, `v.hover(id)`, `v.frameObject(id)`, `v.on('select' | 'hover', fn)`.
- **The object list.** `v.enableObjects({ units, format(p, obj), axes, frame, open })` puts a collapsed `<details class="gl-objs">`
  "Objects in the scene" after the view: one button per object with name, position (the centre of its nodes' boxes, or
  `position()`; `format` turns it into text in the view's own units and axes, `axes` is the sentence that says which way they point) and
  state. `v.objectInfo(id, { name, state() -> text, position() -> [x, y, z], format, frame, virtual: true, visible(), highlight(level) })`
  sets those; a *virtual* object has no node (lasers and the light field are effects of surfaces) and is listed, not picked.
  Focus or hover on an entry lifts its object, a press selects it (and, with `frame`, moves the camera's target to it); selecting in
  3D marks the entry (`aria-pressed`) and the summary says "Selected: name". `v.updateObjects()` after the state changes (a short
  pause, and only the open list is redrawn); a node added or removed refreshes the list by itself.
- **Viewpoints.** `v.presets(['front', 'side', 'top', { id, label, title, camera: params | () => params, enter(), leave() }])` before
  `v.tools()`, which then ends with a group of real buttons (ids `prefix-preset-id`) that call `v.setCamera(params, true)` (no
  animation under reduced motion). The orbit camera cannot roll, so the room's Beam's-eye looks along the beam for the gantry and
  couch angles but shows the collimator's turn only in the inset; `enter`/`leave` hide the head's casing while the camera sits in it.
- **Clips.** `v.clipSource({ seconds (the longest), fps, file, title, check(), start(), isDone(), stop() })` adds a "Save clip" button
  to `v.tools()` (hidden without MediaRecorder and `captureStream`); `v.recordClip({ ...same })` records now and returns
  `{ done: Promise<{ saved, bytes, type, ext, seconds, frames, file }>, cancel(), stop() }`. Each frame the view draws is painted with its
  labels (`v.paint(scale, canvas)`, the same as `snapshot`) on a 2D canvas whose `captureStream(fps)` a MediaRecorder reads (type:
  `G.pickMime`: vp9, vp8, mp4 with avc1); the file goes through `BL.save` as a Blob. `start` begins the page's own sequence
  (the room's arc, the tracks' replay; they run even under reduced motion because the person pressed the button), the clip ends
  when `isDone()` says so (after a short hold) or at `seconds`; without `start` the camera makes one turn. While it records the button
  says "Cancel clip" and a quiet "Recording… n s" shows; cancelling saves nothing.
- The kit's own hooks for this (in `gl.js`): `node.hl` and the `uHl` uniform, `v.matrices()`, `v.paint`, `v.afterDraw`, `v.opts`.
- Tests: `tools/t_gl.mjs` checks the ray, box, unprojection and format maths and the fallback in Node, and in a browser the hover,
  click, drag, list, viewpoints and clips on the room (both paths) and the tracks.

## 6. The views built on it

| Section | View | Data shown |
|---|---|---|
| Treatment machines, view "3D room" (`#machines-room`, `-arc`, `-bev`) | generic C-arm linac, couch, phantom, lasers, light field, beam glow shaped by jaws or a generic 40-pair MLC fitted to the target, beam's-eye-view inset, collision check of boxes with a red warning, arc animation | geometry of this page (typical sizes); IEC 61217 scales as read by this program |
| Planning system, panel "3D dose view" | isodose surfaces of the calculated dose (marching cubes), body and structures, beams, a slice plane that cuts the model away | the planning system's one slice, repeated over 16 cm along the couch and faded at the ends |
| CT simulator, panel "The phantom in 3D" | MIP or composite ray marching; the window is the transfer function; cut planes; the scanned slice marked | the phantom's shapes at the CT numbers the scanner model predicts for each material (`expectedHU`) |
| Proton and ion lab, tab "Tracks in 3D" (`#particles-tracks`) | the engine's tracks (protons and electrons glowing, photons dashed), replay in the engine's order, depth fade, relief of the energy deposited | `W.trace` of the engine for the first histories; `W.edep` of many more |

## 7. Testing and checking

`node tools/t_gl.mjs`: the fallback path on every 3D route, marching cubes on a sphere (area and volume within 3%,
closed and manifold on a random field), the matrix, camera and projection maths, the ray-marching maths, and each
section's 3D calculations, predictions and missions. In a browser, `BL.gl.views[0].snapshot('image/jpeg', 0.9)` returns
the picture with its labels; check the console for shader messages (a failed shader logs `BL.gl <name> shader: ...` and
the view falls back to null).
