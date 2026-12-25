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
const COMMON = new Set(['the', 'and', 'for', 'with', 'you', 'your', 'are', 'can', 'does', 'this', 'that', 'from', 'about']);

/** The best matching passages, best first; empty when nothing matches. */
export function retrieve(question: string, kb: Passage[] = loadKnowledge(), limit = 3): Passage[] {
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
