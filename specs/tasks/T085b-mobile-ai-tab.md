# T085b Mobile AI assistant tab
Status: Ready
Phase: 5
Tier: T2
Stories: E1, E2             Needs: T080, T042, T043
Branch: phase/5-ai-tabs
Specs to read: 03 section 10; 06 `mobile/client-chat` and `web/client-chat`; contract tag `AI`
Owns:
- `apps/mobile/lib/features/ai-chat/**`
- `apps/mobile/test/features/ai-chat/**`
Do not touch: anything else, except one registration line where the shell expects it (`apps/mobile/lib/app/routes.dart`)
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Build `ai_api.dart` with `AiMessage`, `AiReply`, `AiApi` (`conversation()`, `ask(body)`, `clear()`, `handoff()`), and `HttpAiApi` using `CoreApi`, turning HTTP 429 and 503 into clear exceptions.
2. Build `ai_chat_screen.dart` matching web AI tab behaviour (label, disclaimer, message list, 1-1,000 char composer, refused style, "Talk to my agent" with Assigned/Waiting messages, 429/503 handling, "Clear my AI chat" with confirm dialog, enabled for waiting clients).
3. Update `'client/Chat'` in `apps/mobile/lib/app/routes.dart` so the Chat tab has two segments: "Agent" (`ClientChatScreen`) and "AI assistant" (`AiChatScreen`).
4. Write widget tests in `apps/mobile/test/features/ai-chat/ai_chat_test.dart` using a fake `AiApi`.
Done when:
- [ ] Send appends both messages; waiting client can still use the AI tab; handoff shows Waiting/Assigned text; 429 shows limit text; clear empties the list.
- [ ] `flutter test` and `flutter analyze` pass in `apps/mobile`.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
