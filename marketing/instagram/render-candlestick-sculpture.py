"""Render the original VORNIX kinetic candlestick scene in Blender.

Run: blender -b --python marketing/instagram/render-candlestick-sculpture.py -- --preview
     blender -b --python marketing/instagram/render-candlestick-sculpture.py -- --render
"""

import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector


ARGS = set(sys.argv[sys.argv.index("--") + 1 :]) if "--" in sys.argv else set()
HERE = Path(__file__).resolve().parent
PREVIEW = "--preview" in ARGS
SAMPLE = "--sample" in ARGS
FRAME_END = 240

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.render.engine = "CYCLES" if "--cycles" in ARGS else "BLENDER_EEVEE"
scene.render.resolution_x = 720
scene.render.resolution_y = 1280
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.file_format = "PNG" if PREVIEW else "JPEG"
scene.render.image_settings.quality = 90
frames_dir = HERE / ("frames-candles-sample" if SAMPLE else "frames-candles")
if not PREVIEW:
    frames_dir.mkdir(exist_ok=True)
scene.render.filepath = str(HERE / "candlestick-preview.png" if PREVIEW else frames_dir / "scene-")
scene.frame_start = 130 if SAMPLE else 1
scene.frame_end = 135 if SAMPLE else FRAME_END
scene.render.fps = 24
scene.world.use_nodes = True
background = scene.world.node_tree.nodes.get("Background")
background.inputs["Color"].default_value = (0.002, 0.003, 0.004, 1)
background.inputs["Strength"].default_value = 0.12
scene.view_settings.view_transform = "AgX"


def material(name, color, metallic=0, roughness=0.4, glow=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    node = mat.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value = (*color, 1)
    node.inputs["Metallic"].default_value = metallic
    node.inputs["Roughness"].default_value = roughness
    if glow:
        node.inputs["Emission Color"].default_value = (*color, 1)
        node.inputs["Emission Strength"].default_value = glow
    return mat


stone = material("charcoal anodized steel", (0.035, 0.044, 0.049), 0.72, 0.32)
floor_mat = material("smoked reflective floor", (0.025, 0.032, 0.035), 0.78, 0.24)
line_mat = material("subtle grid", (0.12, 0.18, 0.19), 0.25, 0.5, 0.08)
orange = material("VORNIX coral crystal", (0.42, 0.073, 0.031), 0.34, 0.19, 0.45)
orange_edge = material("coral light", (1.0, 0.18, 0.065), 0.1, 0.2, 3.8)
teal = material("VORNIX teal crystal", (0.035, 0.22, 0.19), 0.35, 0.2, 0.35)
teal_edge = material("teal light", (0.13, 0.79, 0.65), 0.1, 0.2, 3.0)


def cube(name, location, scale, mat, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        modifier = obj.modifiers.new("machined edge", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        obj.modifiers.new("weighted corners", "WEIGHTED_NORMAL")
    obj.data.materials.append(mat)
    return obj


def animate_scale(obj, start, end, final_scale):
    obj.scale = (final_scale[0], final_scale[1], 0.01)
    obj.keyframe_insert(data_path="scale", frame=start)
    obj.scale = final_scale
    obj.keyframe_insert(data_path="scale", frame=end)


def aim(obj, at):
    obj.rotation_euler = (Vector(at) - obj.location).to_track_quat("-Z", "Y").to_euler()


cube("infinite black floor", (0, 0, -0.3), (200, 200, 0.4), floor_mat)
for index in range(-13, 14):
    cube(f"floor x grid {index}", (index * 1.1, 0, -0.092), (0.006, 42, 0.004), line_mat)
for index in range(-10, 14):
    cube(f"floor y grid {index}", (0, index * 1.1, -0.091), (32, 0.006, 0.004), line_mat)

levels = [2.4, 3.0, 2.0, 4.2, 3.6, 5.4, 4.5, 6.7, 5.0, 7.6, 6.1]
colors = [orange, teal, orange, teal, orange, teal, orange, teal, orange, teal, orange]
edges = [orange_edge, teal_edge, orange_edge, teal_edge, orange_edge, teal_edge, orange_edge, teal_edge, orange_edge, teal_edge, orange_edge]
for i, height in enumerate(levels):
    x = (i - 5) * 1.18
    y = (i % 3 - 1) * 0.55
    base = cube(f"pedestal {i}", (x, y, 0.08), (0.94, 0.8, 0.16), stone, 0.018)
    body = cube(f"animated candle {i}", (x, y, height / 2 + 0.19), (0.69, 0.55, height), colors[i], 0.026)
    body.parent = None
    animate_scale(body, 12 + i * 10, 31 + i * 10, (1, 1, 1))
    for side in (-1, 1):
        strip = cube(f"lit edge {i} {side}", (x + side * 0.35, y - 0.28, height / 2 + 0.19), (0.019, 0.019, height + 0.02), edges[i])
        animate_scale(strip, 18 + i * 10, 35 + i * 10, (1, 1, 1))
    wick = cube(f"wick {i}", (x, y, height / 2 + 0.2), (0.054, 0.054, height + 1.4), edges[i])
    animate_scale(wick, 17 + i * 10, 36 + i * 10, (1, 1, 1))
    # A moving cap gives the scene a clear price-action pulse after formation.
    cap = cube(f"price pulse {i}", (x, y - 0.37, 0.2), (0.84, 0.02, 0.025), edges[i])
    cap.location.z = 0.2
    cap.keyframe_insert(data_path="location", frame=30 + i * 10)
    cap.location.z = height + 0.22
    cap.keyframe_insert(data_path="location", frame=58 + i * 10)
    cap.location.z = height - 0.35
    cap.keyframe_insert(data_path="location", frame=88 + i * 10)


# Glowing price trace runs through the sculpture rather than moving a flat image.
curve = bpy.data.curves.new("price path", type="CURVE")
curve.dimensions = "3D"
curve.bevel_depth = 0.014
curve.bevel_resolution = 3
spline = curve.splines.new("POLY")
spline.points.add(len(levels) - 1)
for i, (point, height) in enumerate(zip(spline.points, levels)):
    point.co = ((i - 5) * 1.18, -0.75, height + 0.35, 1)
curve.bevel_factor_end = 0
curve.keyframe_insert(data_path="bevel_factor_end", frame=60)
curve.bevel_factor_end = 1
curve.keyframe_insert(data_path="bevel_factor_end", frame=165)
trace = bpy.data.objects.new("live price trace", curve)
bpy.context.collection.objects.link(trace)
trace.data.materials.append(orange_edge)


def area(name, location, color, power, size, target):
    light = bpy.data.lights.new(name, type="AREA")
    light.energy = power
    light.color = color
    light.shape = "DISK"
    light.size = size
    obj = bpy.data.objects.new(name, light)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    aim(obj, target)
    return obj


area("softbox warm", (-5, -5, 10), (1.0, 0.33, 0.18), 2500, 8, (0, 0, 2))
area("softbox cool", (5, 3, 8), (0.25, 0.74, 0.68), 1800, 7, (0, 0, 2))
area("frontal glint", (1, -10, 6), (0.9, 0.9, 0.88), 850, 9, (0, 0, 3))

camera_data = bpy.data.cameras.new("cinema camera")
camera = bpy.data.objects.new("cinema camera", camera_data)
bpy.context.collection.objects.link(camera)
scene.camera = camera
camera_data.lens = 31
camera.location = (0.0, -16.0, 4.8)
aim(camera, (0, 0, 2.8))
camera.keyframe_insert(data_path="location", frame=1)
camera.keyframe_insert(data_path="rotation_euler", frame=1)
camera.location = (1.8, -12.0, 5.6)
aim(camera, (0.5, 0, 3.3))
camera.keyframe_insert(data_path="location", frame=140)
camera.keyframe_insert(data_path="rotation_euler", frame=140)
camera.location = (-0.5, -11.0, 5.2)
aim(camera, (0, 0, 3.1))
camera.keyframe_insert(data_path="location", frame=240)
camera.keyframe_insert(data_path="rotation_euler", frame=240)

scene.camera.data.dof.use_dof = True
scene.camera.data.dof.focus_distance = 13
scene.camera.data.dof.aperture_fstop = 6
scene.render.image_settings.color_depth = "8"
scene.frame_set(135 if PREVIEW else 1)
if PREVIEW:
    bpy.ops.render.render(write_still=True)
else:
    bpy.ops.render.render(animation=True)
