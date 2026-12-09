# Benz Residence penthouse interior

The interior revision uses the Apartment daylight scene from the revised Benz Residence project. It preserves the original room boundaries, window and door openings, floor elevations, and 1.52 × 2.03 m master mattress. The source has one bedroom, one bathroom, an open living–dining–kitchen zone, a south balcony, an entry gallery, and a private gallery.

The finish schedule carries honed travertine, ivory marble, matte walnut, oatmeal linen, ivory upholstery, and brushed brass through the unit. The existing detailed furniture was retained and refinished where needed. The kitchen received integrated task lighting and a worktop that continues down the island return. The bathroom pairs travertine shower lining with a float-mounted vanity and opal sconces. The corridors use low-profile artwork and a lit travertine end wall to preserve circulation. The entry sightline now continues into the authored lift portal.

## Cycles reference views

| View | Render |
| --- | --- |
| Living room | [Filtered daylight and upholstered seating](../assets/luxury-interior/living.png) |
| Dining | [Walnut dining group and brass pendants](../assets/luxury-interior/dining.png) |
| Kitchen | [Marble island and integrated task lighting](../assets/luxury-interior/kitchen.png) |
| Master bedroom | [Upholstered headboard and fitted walnut joinery](../assets/luxury-interior/master.png) |
| Bathroom | [Travertine shower and lit vanity](../assets/luxury-interior/bathroom.png) |
| Balcony | [Bistro seating and adjoining living room](../assets/luxury-interior/balcony.png) |
| Entry gallery | [Apartment entry and shared living spaces](../assets/luxury-interior/entry-gallery.png) |
| Private gallery | [Bathroom entrance and travertine end wall](../assets/luxury-interior/private-gallery.png) |

## Rebuild and review

Run from the repository root with Blender 5.3.

```powershell
blender -b assets/luxury-exterior/benz-residence-luxury-exterior.blend -S "BENZ | Apartment daylight" --python-exit-code 1 --python scripts/blender/refine_luxury_interior.py -- 768 16
```

Review the room images before running the export. A larger width and higher sample count can be passed to the same render command for final stills.

```powershell
blender -b assets/luxury-interior/benz-residence-luxury-interior.blend -S "BENZ | Apartment daylight" --python-exit-code 1 --python scripts/blender/export_luxury_interior.py
```

The GLB uses metres and Y up with the penthouse floor at 29.06 m, aligned with the exterior package. The selected apartment, portal and styling geometry, review cameras, and supported punctual lights export as one scene. `interior-integration.json` records the area sources used for the Cycles lighting that the host renderer can reproduce or bake.
