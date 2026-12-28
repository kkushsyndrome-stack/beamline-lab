"""Original cosmetic machining for the generic teaching room, dimensions in cm.

Reproduce from repository root:
  blender.exe --background --factory-startup --python lab/desktop/art/room_detail.py
No teaching surfaces are exported or replaced. Coordinates are already room-axis
(x right, y up, z footward); this is deliberately not a glTF coordinate export.
"""
import bpy
import json
import math
from pathlib import Path
from collections import defaultdict

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
objects = []

def box(group, frame, material, center, size, radius=.25):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    ob = bpy.context.object
    ob.name = f'{frame}/{group}/{material}'
    ob.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if radius:
        bevel = ob.modifiers.new('Machined edge radius', 'BEVEL')
        bevel.width = min(radius, min(size)*.48)
        bevel.segments = 2
        bevel.harden_normals = True
        weighted = ob.modifiers.new('Broad face normals', 'WEIGHTED_NORMAL')
        weighted.keep_sharp = True
    objects.append((ob, group, frame, material))
    return ob

def panel(group, frame, center, width, height, axis='z', radius=1.5):
    # A narrow dark gasket sits behind an enamel or alloy lid. Build the face
    # at useful thickness then flatten so its outline keeps its corner radius.
    x,y,z=center
    def lid(mat,w,h,depth,advance):
        size=(w,h,6) if axis=='z' else (6,h,w)
        ob=box(group,frame,mat,(x+advance if axis=='x' else x,y,z+advance if axis=='z' else z),size,radius)
        if axis=='z': ob.scale.z=depth/6
        else: ob.scale.x=depth/6
    lid('recess',width,height,.38,0)
    lid('pearl',width-.8,height-.8,.3,.28 if (x>=0 if axis=='x' else True) else -.28)

def screw(group,frame,x,y,z,axis='z',sign=1):
    # Recessed Torx-like six-lobe impression, no decals or lettering.
    rot=(0,math.pi/2,0) if axis=='x' else (0,0,0)
    for radius,depth,offset,mat,verts in [(.68,.25,0,'alloy',16),(.31,.08,.15,'recess',6)]:
        loc=(x+sign*offset if axis=='x' else x,y,z+sign*offset if axis=='z' else z)
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=radius,depth=depth,location=loc,rotation=rot)
        ob=bpy.context.object
        objects.append((ob,group,frame,mat))

for side in (-1,1):
    # Upright service doors stay within the broad flat cabinet faces.
    panel('stand','room',(side*84,4,-149.7),18.4,194,radius=2)
    for y in (-87,95): screw('stand','room',side*84,y,-149.11)
    panel('stand','room',(side*105.08,-3,-207),49,105,'x',2)
    for j in range(16):
        box('stand','room','recess',(side*105.47,-44+j*5.4,-207),(.18,1.3,39),.08)
    for y in (-50,44):
        for z in (-228,-186): screw('stand','room',side*105.55,y,z,'x',side)
    box('stand','room','warm',(side*83,113,-149.6),(12,1,.4),.18)
    # Arm inspection plate, fasteners and long inlaid reveal.
    panel('arm','gantry',(side*30.04,108,-88),66,12.5,'x',1.1)
    for z in (-116,-60): screw('arm','gantry',side*30.55,108,z,'x',side)
    box('arm','gantry','recess',(side*30.26,99.5,-88),(.22,.42,58),.1)
    # Replace the coarse front instrumentation with a softly bevelled socket,
    # three tactile keys and a low luminance status lens, all on the flat face.
    panel('head','gantry',(side*36.04,87,-3),30,17,'x',1.4)
    for j in range(9):
        box('head','gantry','recess',(side*36.48,87,-15+j*3),(.16,9,.92),.07)
    for z in (-16,10): screw('head','gantry',side*36.55,93,z,'x',side)
    box('head','gantry','recess',(side*35.87,76,-3),(.18,.36,38),.08)
    # Couch base and column: floating telescopic reveals, inset service plate,
    # positive-locating rail blocks kept below the unchanged tabletop.
    panel('base','couch',(side*32.1,-100,100),43,30,'x',1.7)
    for j in range(8):
        box('base','couch','recess',(side*32.54,-100,84+j*4.5),(.16,13,.95),.07)
    for z in (82,118):
        for y in (-112,-88): screw('base','couch',side*32.65,y,z,'x',side)
    for y in (-54,-39):
        box('column','couch','recess',(side*24.08,y,105),(.16,.48,35),.07)
        box('column','couch','alloy',(side*24.16,y-.7,105),(.18,.34,34),.07)
    for z in (76,105,134):
        box('rails','couch','alloy',(side*26.7,-15.05,z),(2,1.4,8),.55)
        box('rails','couch','recess',(side*27.73,-14.9,z),(.17,.5,3.8),.08)

# On-axis housing face; the aperture below y=58 is deliberately untouched.
panel('head','gantry',(0,87,34.11),38,13,radius=1.7)
box('head','gantry','recess',(0,87,34.7),(34,9,.32),.15)
box('head','gantry','mint',(-11,87.9,34.94),(7,.8,.18),.07)
for x in (2,8,14):
    box('head','gantry','alloy',(x,86,35.05),(3,3.8,.65),.3)
    box('head','gantry','recess',(x,86.1,35.42),(1.2,.35,.1),.04)
for x in (-16,16): screw('head','gantry',x,92,34.7)

# Circumferential machined locating lugs remain outside the collimator's
# maximum r=31.6 housing and entirely above the optical window at y=41.7.
for i in range(12):
    a=i*math.tau/12
    ob=box('coll','coll','alloy',(30.75*math.sin(a),54,30.75*math.cos(a)),(1.5,2.4,.8),.25)
    ob.rotation_euler.y=a

# Radial parting lines and flush fixings on the existing recessed drum face.
# These are fabrication details, not angle markings or scientific overlays.
for i in range(8):
    a=i*math.tau/8
    ob=box('drum','gantry','recess',(-54*math.sin(a),54*math.cos(a),-137.86),(.28,37,.18),.07)
    ob.rotation_euler.z=a
    screw('drum','gantry',-69*math.sin(a),69*math.cos(a),-137.7)

panel('base','couch',(0,-98,140.08),29,13,radius=1.5)
box('base','couch','recess',(0,-98,140.6),(26,10,.35),.15)
for x in (-8,-2,4):
    box('base','couch','alloy',(x,-98,141),(3.4,4,.8),.4)
box('base','couch','mint',(10,-96,140.92),(1.2,1.2,.3),.15)

# Export evaluated bevels, split shading normals and indexed batches. The
# axis coordinates are retained, with outward counterclockwise winding.
bpy.context.view_layer.update()
deps=bpy.context.evaluated_depsgraph_get()
batches={}
for ob,group,frame,material in objects:
    key=(frame,group,material)
    b=batches.setdefault(key,{'frame':frame,'group':group,'material':material,'pos':[],'nrm':[],'idx':[],'lookup':{}})
    evaluated=ob.evaluated_get(deps)
    mesh=evaluated.to_mesh()
    mesh.calc_loop_triangles()
    normal_matrix=ob.matrix_world.to_3x3().inverted().transposed()
    for tri in mesh.loop_triangles:
        indices=[]
        for loop_index in tri.loops:
            loop=mesh.loops[loop_index]
            p=ob.matrix_world @ mesh.vertices[loop.vertex_index].co
            n=(normal_matrix @ mesh.corner_normals[loop_index].vector).normalized()
            vertex=tuple(round(float(v),3) for v in (*p,*n))
            if vertex not in b['lookup']:
                b['lookup'][vertex]=len(b['pos'])//3
                b['pos'].extend(vertex[:3]); b['nrm'].extend(vertex[3:])
            indices.append(b['lookup'][vertex])
        b['idx'].extend(indices)
    evaluated.to_mesh_clear()
for b in batches.values():
    del b['lookup']
    assert len(b['pos'])==len(b['nrm']) and len(b['idx'])%3==0
    assert all(math.isfinite(v) for v in b['pos']+b['nrm'])
result={'version':1,'generator':'Blender '+bpy.app.version_string,'units':'cm; x right, y up, z footward','purpose':'Original cosmetic service fittings; no calculation geometry','objects':len(objects),'batches':list(batches.values())}
dest=ROOT/'assets'/'room-detail.json'
dest.write_text(json.dumps(result,separators=(',',':'))+'\n',encoding='utf-8')
assert dest.stat().st_size<2_000_000
print(json.dumps({'file':str(dest),'bytes':dest.stat().st_size,'objects':len(objects),'batches':len(batches),'vertices':sum(len(b['pos'])//3 for b in batches.values()),'triangles':sum(len(b['idx'])//3 for b in batches.values())}))
