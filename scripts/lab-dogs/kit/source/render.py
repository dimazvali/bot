"""blender -b -t 8 -P source/render.py. Cycles reference renders."""
import bpy,math,json,os,sys
from pathlib import Path
from mathutils import Vector
os.chdir(Path(__file__).resolve().parents[1])
B=bpy;D=B.data;S=B.context.scene
B.ops.wm.read_factory_settings(use_empty=True);S=B.context.scene
S.render.engine='CYCLES';S.cycles.samples=40;S.cycles.max_bounces=3;S.cycles.use_denoising=False
S.render.resolution_percentage=100;S.render.image_settings.file_format='PNG'
S.world=D.worlds.new('Sky');S.world.use_nodes=True;bg=S.world.node_tree.nodes['Background']
bg.inputs[0].default_value=(.66,.775,1,1);bg.inputs[1].default_value=.64
S.view_settings.view_transform='AgX'
S.view_settings.look='AgX - Medium High Contrast'
def aim(o,target):o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
B.ops.object.light_add(type='SUN',location=(9,-3,6));sun=B.context.object;sun.data.energy=5.7;sun.data.color=(1,.807,.608);sun.data.angle=.115;aim(sun,(0,0,0))
B.ops.object.camera_add();cam=B.context.object;S.camera=cam;cam.data.type='ORTHO'
def render(f,p,v,scale,w,h):
 cam.location=Vector(p)+2*Vector(v);aim(cam,p);cam.data.ortho_scale=scale;S.render.resolution_x=w;S.render.resolution_y=h;S.render.filepath=os.path.abspath(f+'.png')
 B.ops.render.render(write_still=True)
models=json.load(open('models.json'));scene=json.load(open('design/sololaki.json'))
cache={}
def load(model,p,yaw):
 if model not in cache:
  B.ops.object.select_all(action='DESELECT')
  B.ops.import_scene.gltf(filepath=os.path.abspath(models[model]['file']))
  objects=list(B.context.selected_objects)
  root=next(a for a in objects if a.parent is None)
  for a in objects:a.animation_data_clear()
  cache[model]=root
 else:
  root=cache[model].copy();S.collection.objects.link(root)
  assert not cache[model].children,model
 root.location=(p[0],-p[2],p[1]);root.rotation_mode='XYZ';root.rotation_euler=(0,0,math.radians(yaw))
 return root
def clear():
 for o in list(S.objects):
  if o.type not in ('CAMERA','LIGHT'):D.objects.remove(o,do_unlink=True)
 cache.clear()
S.render.film_transparent=True
for i,k in enumerate(('bublik','nana','gela')):
 load(k,[0,0,0],0)
 render('ui/'+k,(0,-[.33,.4,.4][i],[.635,.817,.791][i]),(4,-8,2.6),[.79,.975,1.07][i],384,384)
 clear()
S.render.film_transparent=False
def base():
 B.ops.mesh.primitive_plane_add(size=300,location=(0,0,-.745));o=B.context.object
 m=D.materials.new('Petrol');m.diffuse_color=(.023,.062,.074,1);o.data.materials.append(m)
base()
for x in scene['instances']+scene['actors']:
 p=x.get('position')
 if p==None:p=(x['cell'][0]+.5,0,x['cell'][1]+.5)
 if x['model'] in ('tree','sedan','officer') and x['model'] in cache:del cache[x['model']]
 load(x['model'],p,x['yawDeg'])
render('preview/sololaki',(11,-11,2.1),(8,-11,10.5),41.7,1740,1420)
clear();base()
load('paving',[0,0,0],0)
for k,x,z,r in [('bublik',-1.05,0,34),('nana',0,-.2,-9),('gela',1.12,-.1,-15)]:load(k,[x,0,z],r)
render('preview/pack',(.04,-.13,.572),(3,-10,3.28),4.3,1536,768)
