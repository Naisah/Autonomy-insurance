import type { Passage } from './knowledge.js';

// AiProvider (spec 03 section 10): one method, reply(history, knowledge). GeminiProvider calls the
// Gemini REST API with the key from GEMINI_API_KEY; FakeAiProvider answers from the passages so
// tests and a demo without a key still work. Message text is never logged.

export interface Turn {
  role: 'User' | 'Assistant';
  body: string;
}

export interface AiProvider {
  readonly name: string;
  reply(history: Turn[], knowledge: Passage[]): Promise<string>;
}

export const IDK = "I don't know the answer to that. Your agent can help: tap Talk to my agent.";

export const SYSTEM_PROMPT = [
  'You are the Autonomy Insurance AI assistant. Say you are an AI assistant if asked.',
  'Answer in English, in at most 3 short sentences, using only the passages given.',
  'Do not give legal or financial advice. Do not state any personal premium or peso amount.',
  'Do not approve, reject or predict claims. Never invent policy terms.',
  `If the passages do not answer the question, reply exactly: ${IDK}`,
].join('\n');

export class FakeAiProvider implements AiProvider {
  readonly name = 'fake';
  constructor(private readonly script?: (history: Turn[], knowledge: Passage[]) => string | Promise<string>) {}
  async reply(history: Turn[], knowledge: Passage[]): Promise<string> {
    if (this.script) return this.script(history, knowledge);
    return knowledge[0]?.body ?? IDK;
  }
}

export class GeminiProvider implements AiProvider {
  readonly name = 'gemini';
  constructor(
    private readonly apiKey: string,
    private readonly model = 'gemini-2.5-flash',
    private readonly fetchFn: typeof fetch = fetch,
    private readonly timeoutMs = 10_000,
  ) {}

  async reply(history: Turn[], knowledge: Passage[]): Promise<string> {
    const passages = knowledge.length ? knowledge.map((p) => `## ${p.title}\n${p.body}`).join('\n\n') : '(no passages matched)';
    const res = await this.fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
      signal: AbortSignal.timeout(this.timeoutMs),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: `${SYSTEM_PROMPT}\n\nPassages:\n${passages}` }] },
        contents: history.map((t) => ({ role: t.role === 'User' ? 'user' : 'model', parts: [{ text: t.body }] })),
        generationConfig: { temperature: 0.2, maxOutputTokens: 300 },
      }),
    });
    if (!res.ok) throw new Error(`provider status ${res.status}`);
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
    if (!text) throw new Error('provider returned no text');
    return text;
  }
}

/** Gemini when a real key is set, else the fake provider. */
export function providerFromEnv(env: NodeJS.ProcessEnv = process.env): AiProvider {
  const key = env.GEMINI_API_KEY?.trim();
  if (!key || key.startsWith('your-') || key === 'change-me') return new FakeAiProvider();
  return new GeminiProvider(key, env.GEMINI_MODEL?.trim() || undefined);
}
