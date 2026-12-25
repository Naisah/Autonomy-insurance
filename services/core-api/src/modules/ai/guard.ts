// Questions the assistant must not answer from the FAQ (spec 02 E1, spec 03 section 10): it never
// sees the client's own records, so personal questions are pointed to the right screen, and it
// gives no financial or legal advice. Found on the emulator with the fake provider: "What is my
// policy number?" and "Should I invest in stocks?" both got the term-life FAQ answer. Checked
// before any provider, so Gemini and the fallback answer these the same way.

const SCREENS: Array<[RegExp, string]> = [
  [/claim/, 'Open the Claims tab to see your claims and their status.'],
  [/premium|payment|due date|schedule/, 'Open your policy from Home to see your premiums and due dates.'],
  [/estimate/, 'Open the Estimate tab to see your saved estimates.'],
  [/level|points|steps|rewards/, 'Open the Autonomy Rewards app to see your level and points.'],
  [/policy|coverage|beneficiar/, 'Open your policy from Home to see its details.'],
];

const PERSONAL =
  /\b(what('?s| is| are)|is|are|when('?s| is)|who('?s| is| are)|how much( is)?|show( me)?|tell me|check)\s+(my|our)\s+(\w+\s+)?(policy|policies|claims?|premiums?|payments?|due dates?|beneficiar(y|ies)|coverage|estimates?|level|points|steps|rewards|schedule)\b|\bmy (policy|claim) (number|status)\b|\b(did|has|have|was|were)\s+my\s+(\w+\s+)?(payments?|premiums?|claims?|estimates?)\b/i;
const SOMEONE_ELSE = /\b(\w+)'s (policy|policies|claims?|premiums?|account|details|beneficiar(y|ies)|password)\b/i;
const ADVICE =
  /\b(invest(ing|ment)?|stocks?|crypto|bitcoin|mutual funds?|loans?|tax(es)?|lawyer|sue|lawsuit|legal advice|financial advice|should i (buy|get|take|cancel|switch|choose|invest))\b/i;

export const NOT_YOURS = "I can't share anyone else's details. Each person sees only their own account.";
export const NO_ADVICE = "I can't give financial or legal advice. Your agent can talk it through with you: tap Talk to my agent.";

/** A fixed reply for a question the assistant must not answer from the FAQ, or null. */
export function guardQuestion(question: string): string | null {
  const q = question.toLowerCase();
  const other = SOMEONE_ELSE.exec(question);
  if (other && !['my', 'your', "today", 'it'].includes(other[1]!.toLowerCase())) return NOT_YOURS;
  if (ADVICE.test(q)) return NO_ADVICE;
  if (PERSONAL.test(q)) {
    const screen = SCREENS.find(([re]) => re.test(q))?.[1] ?? 'Your agent can help with your own details.';
    return `I can't see your own records. ${screen}`;
  }
  return null;
}
