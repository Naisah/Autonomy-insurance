import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Knowledge base (T042): markdown FAQ files in services/core-api/knowledge. Each file has a title
// line, a `keywords:` line and the answer. Retrieval is a simple keyword match (spec 03 section 10).

export interface Passage {
  id: string;
  title: string;
  keywords: string[];
  body: string;
}

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../knowledge');
let cache: Passage[] | null = null;

export function loadKnowledge(dir = DIR): Passage[] {
  if (cache && dir === DIR) return cache;
  const out: Passage[] = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md')).sort()) {
    const lines = readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n').split('\n');
    const title = (lines[0] ?? '').replace(/^#\s*/, '').trim();
    const kw = lines.find((l) => l.startsWith('keywords:')) ?? '';
    const body = lines.filter((l, i) => i > 0 && !l.startsWith('keywords:')).join(' ').trim();
    out.push({ id: f.replace(/\.md$/, ''), title, keywords: kw.slice(9).split(',').map((k) => k.trim().toLowerCase()).filter(Boolean), body });
  }
  if (dir === DIR) cache = out;
  return out;
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2);

// Question words say nothing about the topic. Found on the emulator: "What is the weather today?"
// got the term-life answer because that file lists "what is" as a keyword. They are skipped here
// so a FAQ file cannot make any question match.
const QUESTION_WORDS = new Set(['what is', 'what', 'why', 'when', 'how', 'who', 'where', 'help', 'can', 'does']);

// Title words that every title shares ("What can the assistant help with?" matched "what" and "the").
const COMMON = new Set(['the', 'and', 'for', 'with', 'you', 'your', 'are', 'can', 'does', 'this', 'that', 'from', 'about', 'happens', 'after', 'mean', 'see']);

/**
 * True when a and b differ by one letter added, dropped, changed or two letters swapped, after the
 * first letter ("mount" is not "amount").
 */
function oneEdit(a: string, b: string): boolean {
  if (a === b || a[0] !== b[0] || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const swap = a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  return swap || a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

/**
 * Fixes one-letter typos against the words the FAQ files use ("clam status" matched Rewards,
 * "beneficary" and "pasword" matched nothing). Only words of 4 letters or more that the files do
 * not use, and only when exactly one file word is one letter away. A 4-letter word is only given a
 * dropped letter back ("clam" to "claim"): changing a letter turned "game" into "name" and
 * "lost" into "cost".
 */
function correct(question: string, kb: Passage[]): string {
  const vocab = new Set<string>();
  for (const p of kb) for (const w of [...p.keywords.flatMap((k) => k.split(' ')), ...words(p.title)]) if (w.length >= 4) vocab.add(w);
  return question
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .map((w) => {
      if (w.length < 4 || vocab.has(w)) return w;
      const near = [...vocab].filter((v) => oneEdit(w, v) && (w.length > 4 || v.length === w.length + 1));
      return near.length === 1 ? near[0]! : w;
    })
    .join(' ');
}

/** The best matching passages, best first; empty when nothing matches. */
export function retrieve(asked: string, kb: Passage[] = loadKnowledge(), limit = 3): Passage[] {
  const question = correct(asked, kb);
  const q = ` ${question.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')} `;
  const qw = new Set(words(question));
  const scored = kb.map((p) => {
    let score = 0;
    for (const k of p.keywords) if (!QUESTION_WORDS.has(k) && (q.includes(` ${k} `) || (k.length > 3 && q.includes(k)))) score += k.includes(' ') ? 3 : 2;
    for (const w of words(p.title)) if (qw.has(w) && !QUESTION_WORDS.has(w) && !COMMON.has(w)) score += 1;
    return { p, score };
  });
  return scored.filter((s) => s.score >= 2).sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.p);
}
