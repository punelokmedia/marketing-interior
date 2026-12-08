import bpy, sys
from mathutils import Vector
from pathlib import Path
base=Path.cwd()
output=base/'assets'/'.web-render'
output.mkdir(parents=True, exist_ok=True)
jobs=[
('BENZ | Golden hour exterior','Golden 01 | Boulevard arrival','exterior',[(.3,1),(.6,2),(1,3)]),
('BENZ | Penthouse architectural cutaway',None,'apartment',[(0,0),(.34,1),(.67,2),(1,3)]),
('BENZ | Apartment daylight','Daylight | Ivory sofa and filtered glazing','living',[(0,0),(.33,1),(.67,2)]),
]
selected = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
for scene_name, camera_name, shot, frames in jobs:
    if selected and shot not in selected:
        continue
    scene=bpy.data.scenes[scene_name]
    bpy.context.window.scene=scene
    scene.frame_set(1)
    original=scene.objects[camera_name] if camera_name else scene.camera
    camera=original.copy()
    camera.data=original.data.copy()
    scene.collection.objects.link(camera)
    scene.camera=camera
    scene.render.engine='CYCLES'
    scene.cycles.samples=6
    scene.cycles.use_denoising=True
    scene.cycles.adaptive_threshold=.08
    scene.render.resolution_x=840
    scene.render.resolution_y=560
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    for t,i in frames:
        camera.location=original.location.copy()
        if shot=='exterior':
            camera.location+=Vector((-3.0,4.0,1.35))*t
            target=Vector((0,-.5,16.0))
            camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
        elif shot=='apartment':
            camera.location+=Vector((.17,-.11,.04))*t
            if camera.data.type=='ORTHO':
                camera.data.ortho_scale=original.data.ortho_scale*1.59*(1-.034*t)
        else:
            camera.location+=Vector((-.23,-.10,0))*(1-t)
            camera.rotation_euler=original.rotation_euler.copy()

        scene.render.filepath=str(output/f'{shot}-{i}.png')
        bpy.ops.render.render(write_still=True)



