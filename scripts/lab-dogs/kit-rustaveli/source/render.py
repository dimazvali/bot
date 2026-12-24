"""blender -b -t 8 -P source/render.py. Cycles reference renders."""
import bpy,math,json,os,sys
from pathlib import Path
from mathutils import Vector
os.chdir(Path(__file__).resolve().parents[1])
B=bpy;D=B.data;S=B.context.scene
B.ops.wm.read_factory_settings(use_empty=True);S=B.context.scene
S.render.engine='CYCLES';S.cycles.samples=13;S.cycles.max_bounces=3;S.cycles.use_denoising=False
S.render.resolution_percentage=100;S.render.image_settings.file_format='PNG'
S.world=D.worlds.new('Sky');S.world.use_nodes=True;bg=S.world.node_tree.nodes['Background']
bg.inputs[0].default_value=(.66,.775,1,1);bg.inputs[1].default_value=.64
S.view_settings.view_transform='AgX'
S.view_settings.look='AgX - Medium High Contrast'
def aim(o,target):o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
B.ops.object.light_add(type='SUN',location=(-6,6,12));sun=B.context.object;sun.data.energy=4.1;sun.data.color=(1,.807,.608);sun.data.angle=.115;aim(sun,(0,0,0))
B.ops.object.camera_add();cam=B.context.object;S.camera=cam;cam.data.type='ORTHO'
def render(f,p,v,scale,w,h):
 cam.location=Vector(p)+3*Vector(v);aim(cam,p);cam.data.ortho_scale=scale;S.render.resolution_x=w;S.render.resolution_y=h;S.render.filepath=os.path.abspath(f+'.png')
 B.ops.render.render(write_still=True)
B.ops.import_scene.gltf(filepath=os.path.abspath('preview/rustaveli.glb'))
cam.data.clip_end=4000
B.ops.mesh.primitive_plane_add(size=4000,location=(368,-112,-.89));o=B.context.object
m=D.materials.new('Background');m.diffuse_color=(.021,.056,.074,1);o.data.materials.append(m)
def shot(key,x,z,y,offset,span,w=1600,h=1024):
 render('preview/'+key,((x+20)/2.5,-(z+10)/2.5,y),offset,span,w,h)
shot('parliament',1182,223,4,(17,38,43),128)
shot('opera',721,163,4,(16,-40,26),69)
shot('liberty',1669,350,4,(-34,12,35),121)
shot('avenue',900,270,3,(0,-48,350),780,3000,1110)
