# Benz Residence exterior revision

The exterior revision starts with the existing golden-hour scene in `assets/benz-residence-cinematic-lighting.blend`. It retains the structural grid, 3.18 m storey interval, rounded terrace slabs, canopy, planting beds, and driveway geometry. Design dimensions are in metres and are for visualization.

The revision adds 43 mm satin caps above the laminated terrace guards, recessed window seals, a bronze and low-iron-glass arrival vestibule, a stone and oak reception desk, and paving joints. Limestone, concrete, oak and bronze retain their texture-backed PBR maps. Cycles adds fine normal relief to those four finishes. Foreground vegetation uses the existing linked plant models with varied rotation and scale. The existing sunset HDR provides directional daylight and reflection continuity, with a warmer localized lighting level at the reception.

## Rebuild

Run from the repository root with Blender 5.3.

```powershell
blender -b assets/benz-residence-cinematic-lighting.blend -S "BENZ | Golden hour exterior" --python-exit-code 1 --python scripts/blender/refine_luxury_exterior.py -- 1080 48
blender -b assets/luxury-exterior/benz-residence-luxury-exterior.blend -S "BENZ | Golden hour exterior" --python-exit-code 1 --python scripts/blender/export_luxury_exterior.py
node scripts/blender/package-luxury-exterior.mjs
```

The output directory is `assets/luxury-exterior`. It holds the separate Blender revision, three Cycles review frames and the browser delivery files.

The reviewed views are `boulevard.png` at 1080 × 720 and `terrace.png` and `arrival-final.png` at 720 × 480. The tighter arrival angle foregrounds the vestibule. The earlier `arrival.png` shows the approach from the driveway with the foreground tree.

## Browser handoff

Load `benz-residence-exterior-web.glb` using Three.js `GLTFLoader` with `MeshoptDecoder`. The package uses a Y-up metre scale. The export consolidates small unique objects by material and spatial cell and preserves shared meshes for GPU instancing. Packaging caps close-up surface textures at 1024 px and secondary textures at 512 px, and removes image references that Blender could not resolve. The browser materials retain the texture-backed normal maps. The glazing keeps its glTF transmission factor, which the website renders as a thin pane. `browser-integration.json` contains camera and environment information for integration.

Packaging builds two detail levels for each of the 42 tree placements. Every leaf becomes a two-triangle card, and a stable hash keeps a quarter to a third of the cards at the near level and about a twelfth at the far level. Kept cards are enlarged to preserve the canopy area, and their normals lean toward the outside of the crown. Branches and trunks are simplified to fixed triangle budgets. Each placement node gains a far twin. Both nodes carry `extras.foliageLod` and a shared `extras.foliagePair` index for the browser to switch between them. Plant materials without any transparency are exported as opaque. Shrubs and ground cover use a coarser simplification. Tree vertex streams use Meshopt exponential filters.

Use the Cycles frames to compare glass, terrace contact shadows and the entrance composition. The accompanying 1024 × 512 Radiance HDR is downsampled from the same sunset image used in Cycles. Browser shadow bounds, any added directional key, and the display exposure are set by the host renderer.

The packaged GLB is 33.1 MB, down from 99.0 MB before vegetation and texture optimization. It contains 7,761 GPU-instanced placements. With every tree at its far level, full visibility accounts for about 3.8 million triangles, and each tree shown at its near level adds about 65,000. The embedded image dimensions correspond to approximately 262 MiB of uncompressed RGBA8 texels before mipmaps. These are asset measurements. Frame rate and GPU memory depend on the host renderer and device.
