import type { Passage } from './knowledge.js';

// Output check (spec 03 section 10): a reply with a peso figure that is not in the knowledge base,
// or with claim decision language, is replaced with the fallback line.

export const REFUSAL = "I can't help with that, but your agent can.";

const MONEY = /(₱|php|\bpeso?s?\b)\s*[\d,]+(\.\d+)?|[\d,]+(\.\d+)?\s*(pesos?|php)\b/gi;
const CLAIM_DECISION = /\b(your claim (is|was|will be) (approved|rejected|denied|paid)|(i|we) (have |will )?(approve|approved|reject|rejected|deny|denied)|claim (is )?(guaranteed|approved for you))\b/i;

export function checkReply(text: string, kb: Passage[]): { body: string; refused: boolean } {
  const known = kb.map((p) => p.body).join(' ');
  for (const m of text.match(MONEY) ?? []) {
    if (!known.includes(m.trim())) return { body: REFUSAL, refused: true };
  }
  if (CLAIM_DECISION.test(text)) return { body: REFUSAL, refused: true };
  return { body: text, refused: false };
}
