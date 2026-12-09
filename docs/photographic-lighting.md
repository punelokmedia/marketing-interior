# Benz Residence photographic lighting

The lighting master is [benz-residence-photographic.blend](../assets/photographic-lighting/benz-residence-photographic.blend). The primary reference scenes are Golden hour exterior, Apartment daylight, and Penthouse architectural cutaway. Cycles uses AgX with a neutral look, separate exposure values for the three scenes, adaptive sampling, and denoising.

The source HDR world nodes used the inward world normal and inverted the sky hemisphere. The revised world graphs restore the sky above the horizon while retaining the authored azimuth. The exterior uses the sunset HDR as its direct and environment lighting source. The daylight apartment uses an overcast HDR, a narrow solar disk, broader window sources, and softer ceiling, mirror, and headboard lighting. Glazing, mirror, and marble roughness were adjusted to preserve reflections without hard glare. The architecture and mapped materials come from the exterior and interior revisions.

## Reference views

| Exterior | Interior | Plan |
| --- | --- | --- |
| [Boulevard](../assets/photographic-lighting/exterior/boulevard.png) | [Living](../assets/photographic-lighting/interior/living.png) | [Penthouse cutaway](../assets/photographic-lighting/cutaway/apartment.png) |
| [Arrival](../assets/photographic-lighting/exterior/arrival.png) | [Dining](../assets/photographic-lighting/interior/dining.png) | |
| [Terrace and glazing](../assets/photographic-lighting/exterior/terrace.png) | [Kitchen](../assets/photographic-lighting/interior/kitchen.png) | |
| | [Master bedroom](../assets/photographic-lighting/interior/master.png) | |
| | [Bathroom](../assets/photographic-lighting/interior/bathroom.png) | |
| | [Balcony](../assets/photographic-lighting/interior/balcony.png) | |
| | [Entry gallery](../assets/photographic-lighting/interior/entry-gallery.png) | |
| | [Private gallery](../assets/photographic-lighting/interior/private-gallery.png) | |

## Browser lighting

Explore in 3D loads one scene at a time. Its exterior and apartment presets use the matching HDR environment, AgX tone mapping, linear lighting, and sRGB display output. The primary outdoor solar lobe is integrated from the source HDR and carried by a single directional light with filtered shadows. The browser HDR retains the surrounding sky for diffuse illumination and reflections. Browser review was used to balance diffuse HDR energy separately from reflections and lower the imported punctual fixture intensities in the open apartment view.

Cycles bakes indirect diffuse into linear EXR maps and near-field occlusion into data PNGs. The apartment uses a 0.65 m occlusion radius and the entrance uses 0.9 m. The browser projects the maps onto upward-facing stone and floor receivers at their original positions and elevations. The light contribution is applied in the material's indirect-light term, with the wide-area sky and direct highlights evaluated dynamically. The maps are scoped to the apartment floors and covered entrance landing.

The walkthrough stills, homepage poster, and twelve-frame homepage fallback use the revised lighting master. The homepage sequence follows the existing exterior, cutaway, and living-room framing and uses the same first image for the poster and the initial desktop canvas frame.

The production build served all sixteen photographic browser assets. Chromium rendered both the [exterior](../assets/photographic-lighting/browser-exterior.png) and [apartment](../assets/photographic-lighting/browser-apartment.png) presets without reported WebGL errors. The Cycles views remain the photographic reference.

## Rebuild

```powershell
blender -b assets/luxury-interior/benz-residence-luxury-interior.blend --python-exit-code 1 --python scripts/blender/refine_photographic_lighting.py -- setup
blender -b assets/photographic-lighting/benz-residence-photographic.blend --python-exit-code 1 --python scripts/blender/refine_photographic_lighting.py -- render-all --review
blender -b assets/photographic-lighting/benz-residence-photographic.blend --python-exit-code 1 --python scripts/blender/refine_photographic_lighting.py -- bake exterior
blender -b assets/photographic-lighting/benz-residence-photographic.blend --python-exit-code 1 --python scripts/blender/refine_photographic_lighting.py -- bake interior
node scripts/blender/publish-photographic-lighting.mjs
blender -b assets/photographic-lighting/benz-residence-photographic.blend --python-exit-code 1 --python scripts/blender/refine_photographic_lighting.py -- render-web
node scripts/blender/publish-photographic-homepage.mjs
```

Omit `--review` for the larger reference render preset. The public assets live under `public/residence/photographic-v1`. A subsequent release should use a new version directory because these browser URLs are cached as immutable.

## Browser rendering tiers

The homepage walkthrough and residence explorer share the same Three.js loader and render settings. Both use sRGB output, AgX exposure from the lighting profile, physically based materials lit by the prefiltered HDR environment, hardware multisampling, PCF sunlight shadows with a filtered penumbra, and the Cycles bounce and AO receiver maps. Inside the apartment, sky light and HDR reflections are reduced within the volumes below the six ceiling meshes, because Cycles lights those rooms only through the window openings. Neither view uses bloom, depth of field or screen-space post-processing. The walkthrough reuses each scene's sun shadow map after the first render. It schedules frames only while visible and pauses while the explorer is open.

| Model | Full GLB | Compact GLB | Full / compact mesh triangles |
| --- | ---: | ---: | ---: |
| Exterior | 33.1 MB | 24.2 MB | 1,423,333 / 822,349 |
| Interior | 21.6 MB | 8.0 MB | 843,527 / 349,378 |

Loading prepares each model to reduce draw calls and render passes:

- Glazing renders as a thin pane. Its Fresnel reflection is added at full strength, and the transmission factor attenuates the scene behind it. glTF transmission would draw every opaque mesh a second time in each frame.
- Static meshes that share a material and shadow settings merge within 20 m cells, and instanced placements within 64 m cells. Ceilings, tree LOD pairs and the neighborhood context stay separate because the explorer, the LOD switch and the apartment view address them individually. This reduces the exterior from 1,200 to 699 mesh objects and the apartment from 763 to 133. On the full tier, the first exterior frame dropped from 3,440 to 1,410 draw calls including the shadow pass, and the living room from 1,337 to 102.
- The 42 tree placements have a near and a far level. Packaging reduces each leaf to a two-triangle card and enlarges the kept cards to preserve the canopy area, so a reduced crown stays leafy. The full tier switches a tree to its near level within 22 m of the camera. The compact tier uses the far level only.
- When a scene loads, its shaders compile on the driver's worker threads and its textures upload in short idle slices, before the scene's first frame. Model preparation yields to the main thread between stages, so scrolling stays responsive while the apartment loads in the background. The lift lamp stays in the apartment scene at zero intensity after the cabin is hidden, because a change in the number of lights recompiles every material.

The compact tier is selected by reported memory, CPU concurrency, a small touch viewport, or an Intel HD or UHD, Mali, PowerVR or Adreno 300 to 500 series GPU. Its assets keep the same transforms and scene structure, simplify mesh detail, keep Meshopt compression, and cap material image dimensions at 512 pixels. With software WebGL such as SwiftShader, or when the browser reports a major performance caveat, the homepage uses the Cycles image sequence and the explorer reports that 3D is unavailable. Both tiers adjust drawing resolution during sustained scroll or orbit activity, with a lower pixel budget and smaller shadow maps on compact. About 0.2 seconds after the view stops moving, it is redrawn with a larger pixel budget and without the frame-rate reduction, because that frame stays on screen. On an Intel UHD 620 at 1440 × 900, the compact tier scrolls at 0.5 times the device pixel ratio and rests at full resolution. Add `?render=full` or `?render=compact` to the page URL to review a tier on any device.

Material images are WebP inside the GLB. KTX2 GPU texture compression would further reduce GPU memory but needs a Basis Universal encoder, which is not part of this toolchain.

The poster displays first. The exterior model starts loading when the hero becomes visible. The apartment loads on initial scroll or during a desktop idle period. A fast scroll can wait inside the closed lift while the apartment loads and compiles. Reduced motion and data saver continue to use the poster.

After republishing the full models, run `node scripts/blender/package-photographic-compact.mjs` to regenerate the compact variants. These URLs are cached as immutable, so rename a published model whenever its bytes change.
