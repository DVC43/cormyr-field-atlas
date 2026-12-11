const normalize = text => String(text || '').toLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export function searchPlaces(index, term) {
  const q = normalize(term);
  if (!q) return [];
  const matches = [];
  for (const [i, entry] of index.entries()) {
    let rank = 4;
    for (const t of entry.terms) {
      if (t === q) rank = 0;
      else if (t.startsWith(q)) rank = Math.min(rank, 1);
      else if (t.includes(q)) rank = Math.min(rank, 2);
    }
    if (rank < 4) matches.push({i, entry, rank});
  }
  return matches.sort((a,b) => a.rank-b.rank ||
    Number(b.entry.anchor==='symbol')-Number(a.entry.anchor==='symbol') ||
    a.entry.name.length-b.entry.name.length || a.entry.name.localeCompare(b.entry.name)).slice(0,12);
}
