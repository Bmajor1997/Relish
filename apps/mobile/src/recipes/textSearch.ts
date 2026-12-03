// Word-aware search, shared by Explore, the planner's recipe picker and Saved.
//
// A query word matches whole words, not letters inside a word: "tea" never finds "steak", "ham" never "Champagne",
// "gin" never "ginger". While a word is still being typed it matches the start of words ("marg" finds Margarita,
// "chick" finds chicken and chickpea). A word counts as typed in full when it is a whole word somewhere in what is
// being searched; if a full word finds nothing, its prefix is tried, so a recipe is never lost to this rule.
// Plurals ("limes"/"lime"), case, accents, apostrophes ("widow's"/"widows") and a few spellings
// ("whisky"/"whiskey") match each other.

/** Lowercase words with no accents or punctuation: "Widow's Kiss, Crème-de-Menthe" → widows kiss creme de menthe. */
export function search_words(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

// Spellings of one word, written the same way here.
const SPELLINGS: Record<string, string> = {
  whisky: "whiskey",
  whiskies: "whiskey",
  yoghurt: "yogurt",
  chilli: "chili",
  chile: "chili",
  chiles: "chili",
  chillies: "chili",
  doughnut: "donut",
  colour: "color",
  flavour: "flavor",
};

/** A word with spelling and plural differences taken away: "limes" → lime, "tomatoes" → tomato, "whisky" → whiskey. */
export function word_root(word: string): string {
  const w = SPELLINGS[word] ?? word;
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && w.endsWith("oes")) return w.slice(0, -2);
  if (w.length > 4 && /(?:ches|shes|sses|xes|zes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) return w.slice(0, -1);
  return w;
}

/** What is being searched: the roots of every word in it, to tell a word typed in full from part of one. */
export type SearchIndex = { roots: Set<string> };

export function search_index(texts: Iterable<string>): SearchIndex {
  const roots = new Set<string>();
  for (const text of texts) for (const w of search_words(text)) roots.add(word_root(w));
  return { roots };
}

/** One query word, ready to compare. `whole` when it is a word in the index; `prefix` once a whole match failed. */
export type Term = { word: string; root: string; whole: boolean };

export function query_terms(query: string, index: SearchIndex): Term[] {
  return search_words(query).map((word) => {
    const root = word_root(word);
    return { word, root, whole: index.roots.has(root) };
  });
}

/** Whether one query word matches one of the words: the same word, or (for a partial word) the start of one. */
export function term_matches(term: Term, words: readonly string[], prefix = !term.whole): boolean {
  return words.some((w) => w === term.word || word_root(w) === term.root || (prefix && w.startsWith(term.word)));
}

/** Whether every query word matches somewhere in the words. An empty query matches everything. */
export function terms_match(terms: Term[], words: readonly string[], prefix?: boolean): boolean {
  return terms.every((t) => term_matches(t, words, prefix ?? !t.whole));
}

/** Convenience for one text: `query` against the words of `words`, with `index` deciding whole or partial words. */
export function text_matches(query: string, words: readonly string[], index: SearchIndex): boolean {
  return terms_match(query_terms(query, index), words);
}

/**
 * Filters a list by a query, word-aware. `text_of` gives each item's searchable text. When the query's whole words
 * find nothing, they are tried as word starts, so "negro" still finds the Negroni even if "negro" were a word.
 */
export function filter_by_words<T>(list: readonly T[], query: string, text_of: (item: T) => string): T[] {
  const words = list.map((item) => search_words(text_of(item)));
  const index: SearchIndex = { roots: new Set(words.flatMap((ws) => ws.map(word_root))) };
  const terms = query_terms(query, index);
  if (!terms.length) return [...list];
  const whole = list.filter((_, i) => terms_match(terms, words[i]));
  return whole.length ? whole : list.filter((_, i) => terms_match(terms, words[i], true));
}
