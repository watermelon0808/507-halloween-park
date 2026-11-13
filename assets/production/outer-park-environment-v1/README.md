# Outer park scenery

This derived Blender package replaces the older outer park scenery at its existing placement anchors. It reuses the project's authored trees, curved botanical leaves, flowers, furniture, iron rails, pumpkins and stone-and-copper lanterns. The original landscape and lantern libraries remain unchanged; their hashes are recorded in the report.

`editable.blend` contains the new instance layout in `ASSET_OUTER_PARK_ENVIRONMENT`. `outer-park-environment.glb` contains only the authored runtime scenery. The lanterns use a derived scenery detail level; their editable original source remains in `lantern-v1`.

The loader hides the older static park and festival layers after the new model and required textures load. It preserves animated mist, district entrances, ticket text, rides and existing collision anchors. Main park scenery inside the entrance-to-lake replacement region is supplied by its separate production package. The boundary fence leaves the existing academy railway corridor open.

The preview script reads the source without saving it. Ground and static ride context in those preview images are reference context, excluded from this package. These images are asset checks; they are not screenshots of running attractions or final visual approval.

Status: integrated under review. Runtime draw calls, framing and lighting still require inspection in the combined game.
