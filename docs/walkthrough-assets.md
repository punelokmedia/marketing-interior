# Residential walkthrough assets

The homepage renders the walkthrough in real time from the photographic exterior and apartment models. See [Scroll walkthrough](camera-journey.md#scroll-walkthrough) for the route and [Browser rendering tiers](photographic-lighting.md#browser-rendering-tiers) for the renderer. Where hardware WebGL is unavailable, the homepage plays a Blender camera sequence when a complete manifest is present. Without a complete sequence it cuts between twelve Cycles stills across the golden-hour approach, apartment cutaway, and living-room reveal. The stills come from the [photographic lighting master](photographic-lighting.md). The first frame shares its image with the homepage poster, and the cutaway uses the separate architectural presentation scene.

The **Explore in 3D** dialog loads the selected Meshopt-compressed model, HDRI, and baked receiver textures on demand. Its exterior and apartment views support orbiting and zooming. The real-time profiles use AgX and were calibrated against the Cycles reference.

## Render and package the continuous hero

Run from the repository root with Blender 5.3.

```powershell
blender -b assets/benz-residence-camera-journey.blend -S "BENZ | Phase 9 camera journey" --python-exit-code 1 --python scripts/blender/phase10_render_sequence.py -- 4 1280 96
node scripts/build-journey-frames.mjs 1280 96
```

The render uses the authored camera, lens and roof movement. A broad overhead fill follows the animated roof opening, and reflected terrace light rises during the entry. Masters are stored in `assets/journey-frames/1280-96spp-v2`, and completed frames are reused on restart. Render into a fresh output profile when changing source lighting or settings so the final sequence uses one grade. The encoder requires frames 1 and 984 with gaps of at most four frames. It replaces the empty fallback manifest after encoding both sizes.

## Rebuild the twelve fallback stills

Run from the repository root with Blender 5.3 or a compatible version.

```powershell
blender -b assets/photographic-lighting/benz-residence-photographic.blend -t 8 --python-exit-code 1 --python scripts/blender/refine_photographic_lighting.py -- render-web
node scripts/blender/publish-photographic-homepage.mjs
```

The Blender script writes intermediate PNGs to `assets/photographic-lighting/homepage`. The encoder combines them with the cutaway and living room reference anchors and the 1200 × 800 boulevard opening to create mobile and desktop WebPs under `public/residence/cinematic-v2`. The player frames the complete cutaway in both wide and portrait viewports. Bump the immutable directory version and homepage URLs together when replacing a published sequence.

The separate `/walkthrough` route uses the photographic exterior, apartment, living room, kitchen, bedroom, and bathroom stills. It presents image cuts until a continuous room-to-room source is configured.

## Browser checks

Scroll the full walkthrough in both directions on a wide desktop viewport and a portrait phone viewport. Use `?render=full` and `?render=compact` to review both quality tiers on one machine. With reduced motion or data saver, the page shows only the poster and makes no GLB or HDR requests. Open the 3D explorer to verify the two presets, orbit controls, and closing with Escape. To review the image fallback, start Chrome with `--disable-gpu`, then scrub across both cuts in both directions and inspect the cutaway in a portrait viewport.
