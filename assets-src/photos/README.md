# Photo sources

Put car and part photos here (JPG, PNG, HEIC, WebP: any size), then run:

```powershell
npm run photos
```

It strips EXIF (location, camera, date), resizes to WebP at 1600 px and 800 px wide in `public/photos/`, and adds any new photo to `data/vehicle.json` › `images` with placeholder alt text. Rewrite each `alt` to describe the photo, then run `npm run seed`.

Files in this folder are not committed (originals can be large). Only the processed WebP files are.

## Variant galleries

Name a variant picture `variant-<variant>-<view>.png` (view: front-three-quarter, rear-three-quarter, side, front, rear, top or in-use). Run `npm run photos`, add `{ "file", "view", "alt" }` to that variant's `gallery` in `data/variants.json` (the order there is the order shown; `heroImage` is always first), then `npm run seed`.

Name a CAD screenshot `variant-<variant>-cad.png` and add `"kind": "cad"` to its gallery entry, so it is labelled "CAD view" instead of "Concept render". The script also trims the empty white space around the car and centres it on the gallery's 16:10 panel.
