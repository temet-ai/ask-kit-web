export const meta = {
  purpose:
    "Search the open web (only where the owner turned it on; otherwise the result's error says so) when the question names no address: what something costs and who sells it, which product, tool or service fits, a company's or an office's details, what people say about something, or the page behind a dead link. Gives titles and addresses; with `words`, it also reads the best pages and returns the passages that hold them.",
  params: { query: "what to search for, as you would type it into a search engine", queries: "alternatively, an array of up to 4 queries, searched at the same time", words: "words that would be on the pages, to read the best pages for; optional", pages: "how many pages to read when `words` is given, default 5, at most 8", max: "results per query, default 10" },
  returns: "{searches:[{query, results:[{title, url}], error?, note?}], read?:[{url, title, matches, best, passages:[{line, under, text}], error?}], notRead?:[url]}",
  example: 'await scripts.run("search", { query: "Mondi Rotatrim A4 80gsm box price South Africa", words: "price incl VAT delivery" })',
};

export default async function ({ web }, { query, queries, words, pages = 5, max = 10 } = {}) {
  const all = [...new Set([query, ...(Array.isArray(queries) ? queries : [])].filter((q) => typeof q === "string" && q.trim()))];
  if (!all.length) throw new Error("search needs `query` (or `queries`)");
  const searches = await Promise.all(all.slice(0, 4).map((q) => web.search(q, { max: Number(max) })));
  if (!words) return { searches };
  // The first result of each query, then the second of each, so every query has pages read.
  const urls = [];
  for (let i = 0; i < Number(max); i++) for (const s of searches) if (s.results[i] && !urls.includes(s.results[i].url)) urls.push(s.results[i].url);
  const n = Math.max(1, Math.min(8, Number(pages) || 5));
  const read = await Promise.all(urls.slice(0, n).map(async (url) => {
    try {
      return await web.find(url, words, { max: 3, clip: 700 });
    } catch (e) {
      return { url, error: String(e.message ?? e).slice(0, 300), passages: [] };
    }
  }));
  const rank = (p) => (p.error || p.ok === false ? -1 : p.best);
  return { searches, read: read.sort((a, b) => rank(b) - rank(a)), notRead: urls.slice(n) };
}
