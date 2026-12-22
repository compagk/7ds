# Book converter

`convert.py` turns the 7 Deadly Seas PDFs into reference-library bundles for the campaign site.

```
pip install pymupdf
python3 tools/books/convert.py --books /folder/with/pdfs --out /private/folder/library-out
```

It expects these files in `--books`: `7DS_Player_Handbook.pdf`, `7DS_GM_Reference_Manual.pdf`,
`Godshard_Reference_GM.pdf` and `7DS_Adventure_Book.pdf`.

Output:

- `<book>.json` for each book (format `7ds-library-1`): sections from the PDF bookmarks, each page as HTML
  with headings, read-aloud boxes, "At the table" tips, tables, stat blocks and page links.
- `dawning-sea.json` and `last-lantern.json`: the two adventures as guide templates (chapters, locations,
  scenes with read-aloud text, checks, stat blocks as ready-to-launch encounters, GM and player maps, and the
  book's "Next" links as decisions).
- `images/<book>/img/*.jpg`: art and map pages.

The short bold page links printed beside or under a passage ("Scene 19") become tappable links under the heading they
belong to. When a page gets a new bookmark title, add it to `KEEP_IDS` so bookmarks and GM screen cards still find it.

Then add the extras to the adventure bundles:

```
python3 tools/books/codex.py --book /folder/7DS_Adventure_Book.pdf --bundle /private/library-out/dawning-sea.json
python3 tools/books/handouts.py --book /folder/7DS_Adventure_Book.pdf --out /private/library-out
```

`codex.py` adds quests, NPCs, factions, places, events and items; `handouts.py` adds the player handouts,
portraits and player maps (rendered to `images/adventure-book/img/h*.jpg`). DMs load both into a campaign
from the site, where everything starts GM-only.

**Never commit the output.** The repository is public; the book text is the author's and the GM books are
secret. Install the output from the site's Administration page instead (see `supabase/README.md`).
