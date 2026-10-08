"""Run: blender --background --python open_in_blender.py
Or open Blender > Scripting > Open this file > Run Script.
Imports the textured editable model, sets studio lighting, packs textures and saves .blend.
"""
import bpy, os, math
from mathutils import Vector
BASE=os.path.dirname(os.path.abspath(__file__))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=os.path.join(BASE,'github_hackable_badge.glb'))
models=[o for o in bpy.context.scene.objects if o.type=='MESH']
for ob in models:
    # Subtle micro-bevel on real raised controls, connectors and display bezel.
    if 'BUTTON' in ob.name or 'DISPLAY' in ob.name or 'REAR' in ob.name:
        bevel=ob.modifiers.new('Precision-machined smooth edges','BEVEL')
        bevel.width=.28 if 'BUTTON' in ob.name else .18
        bevel.segments=4
        if hasattr(bevel,'affect'): bevel.affect='EDGES'
        normal=ob.modifiers.new('Weighted corner normals','WEIGHTED_NORMAL')
        normal.keep_sharp=True
    for mat in ob.data.materials:
        if mat: mat.use_nodes=True
# front view with mild perspective that still shows screen, precision of silhouette
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=96
scene.render.resolution_x=1200
scene.render.resolution_y=1600
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.render.filepath=os.path.join(BASE,'badge_render.png')
scene.world.color=(.12,.12,.12)
scene.view_settings.view_transform='AgX'
# clean dark navy backdrop
world=bpy.data.worlds.new('Deep charcoal studio') if not bpy.data.worlds else bpy.data.worlds[0]
scene.world=world
world.use_nodes=True
world.node_tree.nodes['Background'].inputs['Color'].default_value=(.032,.040,.058,1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value=.45

def aim(obj,target):
    direction=Vector(target)-obj.location
    obj.rotation_euler=direction.to_track_quat('-Z','Y').to_euler()

def area(name,loc,power,size,color):
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.shape='DISK';data.size=size;data.color=color
    obj=bpy.data.objects.new(name,data);scene.collection.objects.link(obj);obj.location=loc;aim(obj,(34.25,56,0))
area('Key • large softbox',(-30,127,105),700,140,(.90,.95,1.0))
area('Fill • broad', (110,10,95),420,110,(.77,.87,1.0))
area('Gold rim',(-15,35,-55),500,90,(1.0,.78,.48))
camdata=bpy.data.cameras.new('Hero orthographic camera')
cam=bpy.data.objects.new('Hero orthographic camera',camdata)
scene.collection.objects.link(cam)
cam.location=(51,52,190)
aim(cam,(34.25,56,1))
camdata.type='ORTHO';camdata.ortho_scale=142
scene.camera=cam
bpy.ops.object.select_all(action='DESELECT')
if models: models[0].select_set(True);bpy.context.view_layer.objects.active=models[0]
for screen in bpy.data.screens:
    for space in screen.areas:
        if space.type=='VIEW_3D':
            space.spaces.active.region_3d.view_perspective='CAMERA'
bpy.ops.file.pack_all()
path=os.path.join(BASE,'github_hackable_badge.blend')
bpy.ops.wm.save_as_mainfile(filepath=path)
print('Saved Blender project:',path)
