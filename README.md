# 7 Deadly Seas

The site for The 7 Deadly Seas at https://compagk.github.io/7ds/:

- `index.html`: the main page, linking to everything below. Old links with a query or hash are sent on to the builder.
- `builder/index.html`: the character builder and sheet manager, built from `src/sheet/` by `src/sheet/build.sh`.
- `campaigns/`: the campaign platform.

The builder is a single file. Weapons and gear come from the D&D System Reference Document 5.1 (CC-BY-4.0); the attribution is shown in the app.

`handbook.pdf` is the Player Handbook, compressed for the web. Player accounts and cloud saves use Supabase (setup SQL is kept in the project files). The page bundles @supabase/supabase-js (MIT License).

The soundboard plays only public domain (CC0) music and sounds. Who made them is listed in `campaigns/sounds/CREDITS.md`; `tools/sounds/build.py` makes the files.

`campaigns/index.html` lists the scripts of each page so the browser fetches them all at once. After changing which script imports which, run `python3 tools/preload.py`.
