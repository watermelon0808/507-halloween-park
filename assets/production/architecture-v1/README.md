# Architecture production v1

Append only `ASSET_ARCHITECTURE` from `architecture-v1.blend`. All meshes use world coordinates. The other collection is a preview rig and is not an asset.

Editable original Blender geometry and original UV PBR textures generated locally by `tools/build-production-architecture.py`. The entrance refines this project’s existing original crafted entrance. No external downloads, fonts or paid services. Retain Blender tool metadata and project authorship.

Materials carry packed albedo, roughness and tangent normal maps; GLB contains the texture images. UVs are world-scale face projection, not a non-exportable procedural material. Night emission changes and preview-only light rigs are separate from model design.

The hidden SOURCE_ARCHITECTURE_EDITABLE collection contains 1085 independently editable construction pieces. Do not append it for rendering. The entrance inscription uses Blender's built-in font converted to solid mesh; no font file is distributed. Final GLB: 186022 triangles, 76 primitives, 13 shared materials and 18 embedded PBR image maps. See validation.json for UV, finite-coordinate and central-walkway checks. The standalone night preview deliberately keeps the dark palette; final park lighting is authored in the combined scene.

