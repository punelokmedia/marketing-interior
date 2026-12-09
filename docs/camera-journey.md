# Phase 9 camera journey (awaiting approval)

| Item | Location |
| --- | --- |
| Blender project | `assets/benz-residence-camera-journey.blend`, scene **BENZ \| Phase 9 camera journey**, camera **Journey \| Cinematic camera** |
| Generator (source of truth for key poses) | `scripts/blender/phase9_camera_journey.py` |
| Headless rebuild and save | `scripts/blender/phase9_setup_and_save.py` |
| Low-resolution preview | `scripts/blender/phase9_preview_render.py`, output in `assets/camera-journey-previews/` |
| Website camera data | `public/residence/camera-journey.json` (not wired into the site yet) |

The source file `assets/benz-residence-cinematic-lighting.blend` was not modified.

## Journey (24 fps, frames 1–984, 41 s)

| Frames | Beat | Lens |
| --- | --- | --- |
| 1–72 | Wide exterior from the boulevard, slow drift (pause) | 33 mm |
| 72–264 | Approach toward the tower, low and level | 35 mm |
| 264–324 | Facade detail: terraces, slab edges, cladding (pause) | 45 mm |
| 324–480 | Rise to the penthouse, selected apartment framed (pause 420–480) | 42 mm |
| 490–565 | Roof and ceiling slide away while the camera rises | 35 mm |
| 570–650 | Architectural cutaway hold, full plan legible (pause) | 35 mm |
| 660–725 | Roof closes as the camera descends to the terrace | 32 mm |
| 740–850 | Over the balustrade, through the open sliding-door bay (x 5.3–7.2 m) | 28–27 mm |
| 850–984 | Settles at 1.46 m eye height on the living-room composition (Living 01), lens shift holds verticals (pause 920–984) | 26 mm |

Motion: the position follows a centripetal Catmull-Rom spline, re-timed by arc length with a monotone cubic, so it eases into every hold and never overshoots. The camera looks at an interpolated target with world-up Z, so it never rolls. Peak speed is 6.7 m/s on the exterior approach and peak rotation is 24°/s on the interior turn.

## Cutaway mechanism

The roof (`Benz cutaway roof`) and the ceiling carrier are driven by the active scene's custom property `benz_cutaway` (0 = closed, 1 = open). Each scene animates its own value, so the journey never changes another scene. The previous roof actions are kept with fake users. The original Benz Residence timing (frames 49–69 open, 95–110 close) is reproduced on that scene's property.

## JSON format (`camera-journey.json`)

- three.js Y-up metres: `[x, z, -y]` from Blender.
- `camera[]`: every second frame, in the same shape as `residence/camera.json` (`at`, `position`, `target`, `fov`), plus `frame`, `lensMm`, `lensShiftY`, `cutaway` and `rotationBlenderXYZDeg`.
- `fov` is the vertical field of view at 16:9 for `THREE.PerspectiveCamera`.
- `keys[]` lists the 14 authored poses and `chapters[]` lists the chapter `at` values.

## Next

1. Review `assets/camera-journey-previews/phase9-journey-preview-640x360_*.mp4`.
2. Edit `KEYS` / `CUTAWAY_KEYS` in the generator and re-run it if anything changes.
3. Only after approval: full-resolution Cycles render and site integration.

## Scroll walkthrough

The homepage uses a single scroll position to evaluate the camera, chapter label and elevator doors. The camera follows a shape-preserving cubic spline in Blender metres. It maintains a 1.60 m eye height on finished floors and uses a fixed 47-degree vertical field of view on desktop (57 degrees in portrait).

The ground-level lobby and apartment use the photographic exterior and apartment models. A through-car lift connects their two floor levels. Its doors are closed during the scene handoffs. The bedroom route returns through the living area to reach the existing balcony opening. The browser shares the exterior neighborhood geometry with the apartment view.

The Blender edit is saved as `assets/benz-residence-cinematic-walkthrough.blend`. Select `BENZ | Cinematic walkthrough edit` for the full 24 fps sequence. The arrival, lift and apartment scenes retain separate lighting and share the same animated camera. Rebuild the file by opening `assets/photographic-lighting/benz-residence-photographic.blend` and running `scripts/blender/build_walkthrough_camera.py`. The script reads the website camera marks and passage dimensions.
