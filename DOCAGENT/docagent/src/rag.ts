import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

type Chunk = { source: string; text: string; tokens: string[] };

const STOP = new Set([
  "le", "la", "les", "un", "une", "des", "de", "du", "et", "ou", "en", "au", "aux",
  "est", "sont", "pour", "par", "sur", "dans", "que", "qui", "ce", "se", "il", "elle",
  "ne", "pas", "plus", "avec",
]);

const tokenize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2 && !STOP.has(t));

let chunks: Chunk[] = [];
const df = new Map<string, number>();

export function loadKnowledge(dir = "knowledge"): number {
  chunks = [];
  df.clear();
  if (!existsSync(dir)) return 0;
  for (const file of readdirSync(dir)) {
    if (!/\.(md|txt)$/i.test(file)) continue;
    const content = readFileSync(join(dir, file), "utf-8");
    for (const part of content.split(/\n\s*\n/)) {
      const text = part.trim();
      if (text.length < 20) continue;
      chunks.push({ source: file, text, tokens: tokenize(text) });
    }
  }
  for (const c of chunks)
    for (const t of new Set(c.tokens)) df.set(t, (df.get(t) ?? 0) + 1);
  return chunks.length;
}

export function retrieve(query: string, k = 3) {
  const q = [...new Set(tokenize(query))];
  const N = chunks.length || 1;
  return chunks
    .map((c) => {
      let score = 0;
      for (const t of q) {
        const tf = c.tokens.filter((x) => x === t).length;
        if (tf) score += Math.log(1 + N / (df.get(t) ?? 1)) * (tf / (tf + 1));
      }
      return { source: c.source, text: c.text, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}