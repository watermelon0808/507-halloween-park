# Halloween festival dressing

This is a Blender-authored addition to the separate 1.0 development world. It does not replace the protected 0.17 installation or any previous master. The assets are exported for runtime review; user visual approval is pending.

`editable.blend` contains individually editable placements and `EDITABLE_FESTIVAL_TEMPLATES`. `layout.json` is the matching runtime contract. The game derivative is `assets/world-v1/festival.glb`.

The set includes three actual carved, thick-rind pumpkin variants with cavity lighting and bent stems; two folded cloth ghost variants; bats with separate membrane wings and hinge roots; witch hats; paper lanterns; harvest barrels, straw bales and candles; skull masks; sewn flags and banners; geometric cobweb threads; two confectionery/mask carts with jars, sweets, wheels and spokes; and four differently dressed ride entrances.

The common boulevard has repeated harvest displays, five suspended festival canopies, six dressed shop facades and two concession carts. The seven regions use different local motifs: suspended lanterns in the sky harbor, shipwreck shrines in the ocean city, harvest mine lamps underground, witch offerings in the forest, hats and candles at the academy, red paper lanterns in the ancient city, and paper wards in the anime city.

World coordinates are authored as Blender X,N,H metres and exported as game X,H,-N. The GLB must not receive another regional origin transform. Static templates use shared geometry and GPU instances; other static details are batched by material and 64-metre cell. Runtime meshes retain UVs and normal/roughness maps where applicable.

`animations` contains 25 ghost roots and 28 bat roots. All ambient creatures are night-only. A bat's two `wingNodes` explicitly rotate around game-local Y; roots preserve their rest transforms. They are ambient decorations, not conversational or combat NPCs. Their visible movement is an engine responsibility; no unrelated baked ride animation is reused.

R3 relocates complete visible displays and their light/collision metadata away from intersecting public roads. It checks every road's full width and avatar margin, rather than only the road that originally placed a prop. Exact relocations are recorded in `groundSampling.junctionRelocations`. Existing ride seats, track geometry and boarding paths are unchanged.

R4 rounds the folded ghost hoods and places their facial marks against the actual cloth profile. R5 adds physical brackets and suspension cords to regional paper lanterns, grounded procession-lantern supports, and real end poles for regional carnival canopies.

The day/night images are actual Blender renders, with common architecture, terrain and landscape appended for review context only. Review lights are offline lighting, not a claim of identical runtime lighting. The studio motif board renders the actual template meshes. These contextual assets are not duplicated into `festival.glb` or the editable festival source.

Modeling and rind surface maps are original work in `tools/world-v1-build-festival.py`. Wood, metal and fabric maps reuse the project's existing credited PBR library. Preserve `assets/production/entrance-lake-v2/textures/sources.json`, its source credits and its licenses. No external model download or paid generation was used for this pack.

Build with the locally installed Blender using `tools/world-v1-build-festival.py`. The optional `--render --gpu` produces review images; `--reuse` renders the saved source. `tools/world-v1-festival-motif-review.py` renders the studio board. The generator refuses to overwrite a source whose hash no longer matches its report; previous generated sources are retained locally in `history/`.

This is an atmospheric dressing pass. It does not complete the remaining attractions, full NPC stories, all dungeons, final regional architecture, or real 20-device performance testing.
