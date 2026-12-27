# Studio browser engine vendor

`babylon.min.js` is a selective browser bundle of **@babylonjs/core 9.40.0**,
built with **esbuild 0.28.2**. It is one classic script that assigns the exported
namespace to `window.BLStudioEngine`. Load it only when Studio is requested.
It contains its shader dependencies and emits no imports, chunks or source map.
No runtime package installation, CDN, model loader, environment map or external
asset is required for the supported procedural Studio scenes.

The application build reads the checked-in bundle. Run the maintenance build
only when updating the graphics library. Keep the upstream unmodified `LICENSE.babylon.txt` and
`NOTICE.babylon.txt` available in redistributions. `LICENSE.esbuild.txt` records
the build tool licence. The top-of-file comment identifies the modified selective
bundle. No upstream source files have been edited.

## API

Engine, Scene, FreeCamera, Vector2, Vector3, Quaternion, Matrix, Color3, Color4,
Mesh, VertexData, VertexBuffer, TransformNode, SubMesh, PBRMaterial,
StandardMaterial, ShaderMaterial, Material, Texture, RawTexture, DynamicTexture,
HemisphericLight, DirectionalLight, PointLight, ShadowGenerator, GlowLayer,
ImageProcessingConfiguration and Constants.

`MeshBuilder` provides CreateLines, CreateLineSystem, CreateBox, CreateSphere,
CreateCylinder, CreateTorus, CreatePlane, CreateGround, CreateTube,
CreateDashedLines, CreateDisc, CreateRibbon and CreateLathe.

Ray registration supports `scene.pick`. The engine includes rendering groups,
transparent material blending, shadow rendering, texture reconstruction and
WebGL context recovery. The entry uses deep imports instead of the full barrel.
Version 9.40.0 ShadowGenerator registers its scene component from its constructor.
Effect-layer and ray registrations are explicit. Dependencies of the material
and effect implementations carry the bundled GLSL/WGSL shader registrations.
Texture URLs supplied by an application would remain the application's own
network responsibility; the supported Studio procedural path supplies none.

## Rebuild (explicit maintenance only)

From the repository root, with Node.js and npm installed:

```powershell
npm ci --prefix lab/vendor/studio --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org
npm run build --prefix lab/vendor/studio
```

The manifest and lockfile pin the exact engine/tool versions and registry
integrities. No lifecycle install scripts are needed: npm installs esbuild's
platform executable through its optional platform package. `rebuild.mjs` checks
both installed versions, emits `babylon.min.js` and `babylon.sha256`, copies the
licences and rejects unresolved output imports, dynamic imports or source maps.
The SHA-256 file is the digest of the exact uncompressed output, followed by LF.

For an isolated maintenance install, copy `package.json` and `package-lock.json`
into a scratch directory, run `npm ci` there with the flags above, then run:

```powershell
node lab/vendor/studio/rebuild.mjs <scratch-directory>/node_modules
```

No dependency directory is distributed or required at runtime. Do not enable
code splitting or substitute a CDN build.

## Observed verification

On 27 December 2026, using Node.js 24.19.0, npm 11.17.0 and Edge
159.0.4402.78, with browser networking disabled:

- An isolated copy of the local room-study prototype rendered 283 meshes and
  32 materials, including custom shader overlays, glow, dynamic textures,
  transparent PBR materials and one native shadow generator. Scene readiness
  was true; HTTP resources and fetch/XHR/WebSocket attempts were zero.
- Forced `WEBGL_lose_context` loss/restoration resumed rendering with the same
  gantry, collimator, couch, camera, field and laser state. The scene was ready
  after restoration. Browser errors were zero.
- A separate procedural scene instantiated all 13 MeshBuilder functions with
  nonempty vertices/indices, picked the intended centre mesh, rendered two
  rendering groups, blended a transparent material, and readied raw/dynamic
  textures and a shadow map. VertexData, VertexBuffer and SubMesh were also
  exercised. Framebuffer channel values had 213 distinct values; errors were zero.

- Against the original full 9.40.0 browser bundle, all four room-study camera
  presets passed a framebuffer comparison over 2,016,000 channel samples per
  view. Mean absolute channel difference was at most 0.000006945 (8-bit units);
  the maximum individual channel difference was 1. The predeclared mean
  tolerance was 1. Browser errors were zero.
- A clean `npm ci` from the pinned lockfile followed by the rebuild reproduced
  all 2,365,908 bytes with SHA-256
  `49afc36120921e48d9ec12c04a719bb0b21f7c90ca6694accca55e84bc6bfede`.

These checks cover packaging only. The application checks are described in
[the 3D design guide](../../DESIGN_3D.md#studio).
