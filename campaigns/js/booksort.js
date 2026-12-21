// Puts book handouts, maps and boards in the order they appear in the book they came from.
// Items loaded from a book carry their page ("… · Adventure Book, page 192") or a book picture
// ("lib:adventure-book/img/p0313.jpg", PDF page 313 = printed page 314). Everything else keeps
// its current order after the book items.

export function bookPage(x) {
  const m = /Adventure Book, page (\d+)/.exec(x?.body || '');
  if (m) return +m[1];
  const f = /^lib:[^/]+\/img\/[a-z](\d{4})\.jpg$/.exec(x?.file_path || x?.map_path || x?.path || '');
  return f ? +f[1] + 1 : (Number.isFinite(x?.page) ? x.page : null);
}

export function bookSort(rows) {
  return rows.map((r, i) => [bookPage(r), i, r])
    .sort((a, b) => (a[0] ?? Infinity) - (b[0] ?? Infinity) || a[1] - b[1])
    .map(x => x[2]);
}
