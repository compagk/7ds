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

**Never commit the output.** The repository is public; the book text is the author's and the GM books are
secret. Install the output from the site's Administration page instead (see `supabase/README.md`).
