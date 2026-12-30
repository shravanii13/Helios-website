# 3D model source

Drop the Fusion 360 export here as **`gt27.fbx`** (or `gt27.obj`, or a ready `gt27.glb`), then run:

```powershell
npm run model
```

It converts and optimises the file to `public/models/gt27.glb` (target 6 MB or less), prints the size and triangle count, lists the node and material names (use them for hotspots and liveries), and sets `modelPath` in `data/vehicle.json`. Then run `npm run seed`.

Fusion tips: hide fasteners, wiring and internal parts first, and keep body panels, wheels, roll cage, motor and battery pack as separate bodies so liveries and hotspots can target them.

Files in this folder are not committed (they can be large). Only the optimised GLB is.
