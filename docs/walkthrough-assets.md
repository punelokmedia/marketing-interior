# Residential walkthrough assets

The homepage cinematic uses twelve Cycles frames across three shots: the golden-hour approach, the apartment cutaway, and the living-room reveal. The first and final compositions use the approved Phase 8 renders. The cutaway uses the separate architectural presentation scene. Adjacent frames blend as scroll progress changes, and brief dissolves join the three camera shots.

The **Explore in 3D** dialog loads the existing Meshopt-compressed residence GLB and reflection HDRI on demand. Its exterior and apartment views support orbiting and zooming. The explorer uses the browser model's real-time lighting, which differs from the Cycles hero in indirect light, shadows, and glass reflections.

## Rebuild the hero

Run from the repository root with Blender 5.3 or a compatible version.

```powershell
blender -b assets/benz-residence-cinematic-lighting.blend -t 8 --python scripts/render-residence-frames.py
node scripts/prepare-residence-frames.mjs
```

The Blender script writes intermediate PNGs to `assets/.web-render`. The encoder creates mobile and desktop WebPs under `public/residence/cinematic-v1`. Mobile cutaway frames have their own crop so the full plan remains legible on a portrait screen. The versioned URL uses immutable caching. Bump the directory version and the homepage URLs together when replacing a published sequence.

The separate `/walkthrough` route also uses the approved exterior, apartment, living-room and bedroom stills. Its other chapters retain their earlier reference imagery.

## Browser checks

Verify the poster with reduced motion and data saver, scrub across both cuts in both directions, and inspect the cutaway in a portrait viewport. An initial visit should have no GLB or HDRI requests. Open the 3D explorer to verify the two presets, orbit controls, and closing with Escape.
