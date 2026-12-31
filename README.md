# Plot & Party

The site at https://compagk.github.io/7ds/. **Plot & Party** is the name of the site; **7 Deadly Seas** is the game and adventure on it,
and keeps its name in its books, rules, maps, music and films. Names inside the code that start with `7ds` (browser storage,
library bundles, calendar ids) hold people's saved settings and files, so they stay as they are.


- `index.html`: the main page, linking to everything below. Old links with a query or hash are sent on to the builder.
- `builder/index.html`: the character builder and sheet manager, built from `src/sheet/` by `src/sheet/build.sh`.
- `campaigns/`: the campaign platform.

The builder is one page; its pictures are in `assets/art`. Weapons and gear come from the D&D System Reference Document 5.1 (CC-BY-4.0); the attribution is shown in the app.

The books, adventures and handouts are not in this repository: they sit in private storage and open in the reading window (`reader/`) for people who may read them (`supabase/migrations/20261225200000_library_access.sql`). Never add a book's PDF, text or pictures here. Player accounts and cloud saves use Supabase (setup SQL is kept in the project files). The page bundles @supabase/supabase-js (MIT License).

The soundboard plays only public domain (CC0) music and sounds. Who made them is listed in `campaigns/sounds/CREDITS.md`; `tools/sounds/build.py` makes the files.

`campaigns/index.html` lists the scripts of each page so the browser fetches them all at once. After changing which script imports which, run `python3 tools/preload.py`.

Whole adventures can be uploaded and saved as one file (`campaigns/js/advpack.js`). What such a file holds is described at the top of `campaigns/js/advmodel.js`; how a written document is read is in `campaigns/js/advdoc.js`.
