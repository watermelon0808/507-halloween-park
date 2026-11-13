# Effect shader carriers

These editable Blender surfaces carry the engine's fire and water shaders. The neutral preview material shows their topology and silhouette; it does not represent the finished effects.

The GLB contains three meshes with identity transforms:

- `EFFECT_FIRE_VOLUME`: 16 angular by 16 depth segments, open ends, root radius 0.03 and tip radius 1.
- `EFFECT_WATER_VOLUME`: 16 angular by 24 depth segments, open ends, root radius 0.68 and tip radius 1, with a gently curved flow centre.
- `FOG_RIBBON`: a curved 2 by 1 local XY surface, authored for possible later use. Festival integration is not claimed.

Both volumes point along local +Z from 0 to 1. In the exported GLB, UV.x follows the circumference and UV.y equals axial depth. Blender's native V coordinates deliberately use 1 minus depth to compensate for the glTF export convention. No extra axis rotation is required after loading the mesh geometry.

`editable.blend` retains the authored mesh and UV loops in `ASSET_EFFECT_CARRIERS`. Cameras, lights and diagnostic wire overlays belong to `PREVIEW_ONLY` and are excluded from the GLB. The source and previews were made locally without downloaded assets or paid generation. Preserve normal Blender exporter metadata.
