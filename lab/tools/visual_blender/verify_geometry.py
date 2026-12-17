"""Check the generic chamber sensitive volume that is open in the current Blender scene.

Run by the coordinator, offline, with the saved .blend as the file to open:

    blender --background --factory-startup --offline-mode --disable-autoexec --python-exit-code 1 \
        <file.blend> --python verify_geometry.py

The script only reads. It does not save, import, export or change the scene, and it opens no other file. Any failed check
raises, so the exit code is 1. The measured values are printed as one JSON report.

What is checked, for the one mesh object in the scene:
  * one connected, closed, consistently oriented solid: every edge has exactly two faces with the same winding, no loose
    vertex or edge, no face of zero area, Euler number 2, every triangle faces away from the middle of the box;
  * positive volume (from the signed volume of the triangles, in world space);
  * a bounding box of 6 x 6 x 23 mm centred on the origin, to 0.00001 mm;
  * a volume within 0.02 % of pi * 3^2 * 23 mm^3, the cylinder of the simulator's detector.

Where the numbers come from: the simulator's Farmer-type detector (src/mods/tank.js, BL.tank.DET.farmer) has r = 0.30 cm
and L = 2.3 cm. The nominal 0.6 cm^3 label is not the geometry (pi r^2 L is 0.650 cm^3) and plays no part here. The envelope
is the sensitive volume only: there is no wall, cable, stem or electrode, so none is checked for. A regular polygon of 256
sides gives a volume 0.010 % below the cylinder, which is why the allowance for the volume is 0.02 %.

The script also reads r and L from src/mods/tank.js (two folders up from this file) and fails if they differ from the two
constants below, so a change to the simulator's detector cannot pass against an asset built for the old one. The volume is
measured twice (the signed tetrahedra here and bmesh's own calc_volume), and the open file must still be unmodified at the end.

Units: Blender lengths are converted to millimetres with scene.unit_settings.scale_length (metres per Blender unit).
"""

import json
import math
import re
from pathlib import Path

import bmesh
import bpy

# The simulator's detector, in cm (see above). The geometry is derived from these two numbers only.
RADIUS_CM = 0.30
LENGTH_CM = 2.3
NOMINAL_VOLUME_CM3 = 0.6            # the label; reported for context, never used as a target

BBOX_TOL_MM = 0.00001               # absolute, each face of the box
VOLUME_REL_TOL = 0.0002             # 0.02 %
AREA_FLOOR_MM2 = 1e-9               # a face with less area than this has no area


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def tank_js_numbers():
    """The r and L written for the Farmer detector in tank.js (None if they cannot be read)."""
    try:
        text = (Path(__file__).resolve().parents[2] / 'src' / 'mods' / 'tank.js').read_text(encoding='utf-8')
        block = re.search(r'farmer\s*:\s*\{([^}]*)\}', text)
        if not block:
            return None
        r = re.search(r'\br\s*:\s*([0-9.]+)', block.group(1))
        length = re.search(r'\bL\s*:\s*([0-9.]+)', block.group(1))
        return {'r': float(r.group(1)), 'L': float(length.group(1))} if r and length else None
    except Exception:
        return None


def verify():
    if not bpy.app.background:
        raise RuntimeError('Run with Blender in background mode')
    failures = []

    def check(ok, message):
        if not ok:
            failures.append(message)

    dirty_before = bpy.data.is_dirty
    tank = tank_js_numbers()
    check(tank is not None, 'Cannot read r and L of the Farmer detector from src/mods/tank.js')
    check(tank is None or (abs(tank['r'] - RADIUS_CM) <= 1e-12 and abs(tank['L'] - LENGTH_CM) <= 1e-12),
          'tank.js gives r = %s cm and L = %s cm, not the r = %s cm and L = %s cm this check is derived from'
          % (tank and tank['r'], tank and tank['L'], RADIUS_CM, LENGTH_CM))

    scene = bpy.context.scene
    units = scene.unit_settings
    check(units.system == 'METRIC', 'Unit system is %s, not METRIC' % units.system)
    check(units.scale_length > 0, 'scale_length must be positive')
    mm_per_unit = units.scale_length * 1000.0       # millimetres in one Blender unit

    meshes = [o for o in scene.objects if o.type == 'MESH']
    check(len(scene.objects) == 1 and len(meshes) == 1,
          'Expected exactly one object, a mesh; found %s' % [(o.name, o.type) for o in scene.objects])
    if len(meshes) != 1:
        raise RuntimeError('Geometry check failed: ' + '; '.join(failures))
    obj = meshes[0]
    check(len(obj.modifiers) == 0, 'The mesh has modifiers, so its stored vertices are not the solid that renders')
    matrix = obj.matrix_world.copy()
    check(matrix.determinant() > 0, 'The object is mirrored (negative scale): its orientation cannot be checked')

    bm = bmesh.new()
    try:
        bm.from_mesh(obj.data)
        bm.transform(matrix)                        # world space, on the copy only
        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        check(len(bm.verts) > 3 and len(bm.faces) > 3, 'Too few vertices or faces to be a solid')

        points = [tuple(c * mm_per_unit for c in v.co) for v in bm.verts]
        index = {v.index: i for i, v in enumerate(bm.verts)}

        # topology: closed, manifold, consistently oriented, one piece, no loose parts
        open_edges = [e.index for e in bm.edges if len(e.link_faces) != 2]
        not_contiguous = [e.index for e in bm.edges if len(e.link_faces) == 2 and not e.is_contiguous]
        loose_verts = [v.index for v in bm.verts if not v.link_edges]
        bad_verts = [v.index for v in bm.verts if v.link_edges and not v.is_manifold]
        zero_edges = [e.index for e in bm.edges if e.calc_length() * mm_per_unit <= 0.0]
        check(not open_edges, '%d edges do not have exactly two faces (open or non-manifold), e.g. %s' % (len(open_edges), open_edges[:5]))
        check(not not_contiguous, '%d edges join faces of opposite winding, e.g. %s' % (len(not_contiguous), not_contiguous[:5]))
        check(not loose_verts, '%d loose vertices' % len(loose_verts))
        check(not bad_verts, '%d non-manifold vertices, e.g. %s' % (len(bad_verts), bad_verts[:5]))
        check(not zero_edges, '%d edges of zero length' % len(zero_edges))
        euler = len(bm.verts) - len(bm.edges) + len(bm.faces)
        check(euler == 2, 'Euler number V - E + F is %d, not 2 (one closed surface without holes)' % euler)
        parent = list(range(len(bm.verts)))

        def root(i):
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i
        for e in bm.edges:
            a, b = root(index[e.verts[0].index]), root(index[e.verts[1].index])
            if a != b:
                parent[a] = b
        pieces = len({root(i) for i in range(len(bm.verts))})
        check(pieces == 1, 'The mesh is %d separate pieces, not one solid' % pieces)

        # faces: area, and triangles for the volume
        small = []
        area_mm2 = 0.0
        for f in bm.faces:
            a = f.calc_area() * mm_per_unit * mm_per_unit
            area_mm2 += a
            if not a > AREA_FLOOR_MM2:
                small.append((f.index, a))
        check(not small, '%d faces have no area, e.g. %s' % (len(small), small[:5]))

        lows = [min(p[i] for p in points) for i in range(3)]
        highs = [max(p[i] for p in points) for i in range(3)]
        middle = tuple((lows[i] + highs[i]) / 2 for i in range(3))
        volume_mm3 = 0.0
        inward = 0
        triangles = bm.calc_loop_triangles()
        for tri in triangles:
            a, b, c = (points[index[loop.vert.index]] for loop in tri)
            volume_mm3 += dot(a, cross(b, c)) / 6.0
            if dot(cross(sub(b, a), sub(c, a)), sub(a, middle)) <= 0.0:
                inward += 1                           # the solid is convex, so every face lies on the outer side of the middle
        check(inward == 0, '%d triangles face inwards or are degenerate' % inward)
        check(volume_mm3 > 0, 'Signed volume %.9g mm^3 is not positive (inward winding)' % volume_mm3)
        bmesh_volume_mm3 = bm.calc_volume(signed=True) * mm_per_unit ** 3
        check(abs(bmesh_volume_mm3 - volume_mm3) <= 1e-9 * abs(volume_mm3),
              'The two volume measurements disagree: %.12g and %.12g mm^3' % (volume_mm3, bmesh_volume_mm3))

        # the box
        expected_mm = [20.0 * RADIUS_CM, 20.0 * RADIUS_CM, 10.0 * LENGTH_CM]
        size = [highs[i] - lows[i] for i in range(3)]
        size_error = [size[i] - expected_mm[i] for i in range(3)]
        centre_error = [middle[i] for i in range(3)]
        for i, name in enumerate('XYZ'):
            check(abs(size_error[i]) <= BBOX_TOL_MM, 'Box size along %s is %.9f mm, expected %.9f mm (error %.3g mm)' % (name, size[i], expected_mm[i], size_error[i]))
            check(abs(centre_error[i]) <= BBOX_TOL_MM, 'Box centre along %s is %.9f mm from the origin' % (name, centre_error[i]))
            check(abs(lows[i] + expected_mm[i] / 2) <= BBOX_TOL_MM and abs(highs[i] - expected_mm[i] / 2) <= BBOX_TOL_MM,
                  'Box faces along %s are at %.9f and %.9f mm, expected +/-%.9f mm' % (name, lows[i], highs[i], expected_mm[i] / 2))

        # the volume: the cylinder of the simulator's r and L
        cylinder_mm3 = math.pi * (10.0 * RADIUS_CM) ** 2 * (10.0 * LENGTH_CM)
        volume_error = (volume_mm3 - cylinder_mm3) / cylinder_mm3
        check(abs(volume_error) <= VOLUME_REL_TOL, 'Volume %.6f mm^3 differs from the cylinder %.6f mm^3 by %.5f %% (limit %.3f %%)'
              % (volume_mm3, cylinder_mm3, 100 * volume_error, 100 * VOLUME_REL_TOL))

        report = {
            'file': bpy.data.filepath, 'blender': bpy.app.version_string, 'object': obj.name, 'mesh': obj.data.name,
            'units': {'system': units.system, 'scale_length': units.scale_length, 'length_unit': units.length_unit,
                      'millimetres_per_blender_unit': mm_per_unit, 'reported_in': 'mm'},
            'derivedFrom': {'radiusCm': RADIUS_CM, 'lengthCm': LENGTH_CM, 'source': 'src/mods/tank.js BL.tank.DET.farmer',
                            'nominalVolumeCm3NotUsed': NOMINAL_VOLUME_CM3, 'tankJsRead': tank},
            'topology': {'vertices': len(bm.verts), 'edges': len(bm.edges), 'faces': len(bm.faces), 'triangles': len(triangles),
                         'euler': euler, 'pieces': pieces, 'openEdges': len(open_edges), 'oppositeWindingEdges': len(not_contiguous),
                         'looseVertices': len(loose_verts), 'inwardTriangles': inward, 'facesWithoutArea': len(small)},
            'boundingBoxMm': {'min': lows, 'max': highs, 'size': size, 'expected': expected_mm, 'sizeError': size_error,
                              'centreOffset': centre_error, 'toleranceMm': BBOX_TOL_MM},
            'volume': {'measuredMm3': volume_mm3, 'bmeshCalcVolumeMm3': bmesh_volume_mm3, 'cylinderMm3': cylinder_mm3, 'relativeError': volume_error,
                       'relativeErrorPercent': 100 * volume_error, 'limitPercent': 100 * VOLUME_REL_TOL, 'measuredCm3': volume_mm3 / 1000.0},
            'surfaceAreaMm2': area_mm2,
            'excluded': 'wall, cable, stem and electrode: this is the sensitive volume only',
        }
    finally:
        bm.free()

    check(bpy.data.is_dirty == dirty_before, 'The check changed the open file')
    report['fileUnmodified'] = bpy.data.is_dirty == dirty_before
    report['failures'] = failures
    report['passed'] = not failures
    print('GEOMETRY ' + json.dumps(report, indent=2, sort_keys=True, allow_nan=False))
    if failures:
        raise RuntimeError('Geometry check failed:\n  ' + '\n  '.join(failures))
    print('PASS  sensitive volume: %.6f mm^3 (%.5f %% from the cylinder), box %.6f x %.6f x %.6f mm' % (volume_mm3, 100 * volume_error, size[0], size[1], size[2]))


if __name__ == '__main__':
    verify()
