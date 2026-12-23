# T085c Mobile chat attachments (B5)
Status: Review. B5 and hosting approved Nov 26, 2026 (branch agent/b5-and-hosting).
Phase: 3
Tier: T2          Agent: Flutterby
Stories: B5             Needs: T085a, T090a, T033b
Branch: agent/T085c-mobile-chat-attachments
Specs to read: 02 B5; 06 mobile/client-chat, mobile/agent-chat
Owns:
- `apps/mobile/lib/features/chat-attachments/**`
- `apps/mobile/test/features/chat-attachments/**`
- attachment wiring in `apps/mobile/lib/features/chat/**` and `apps/mobile/lib/features/agent/**` only
Do not touch: anything else, especially:
- other mobile features
- `packages/dart_shared/**`
- apps/rewards/**
- services/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Pick from files or gallery (JPEG, PNG, PDF, 5 MB checked before upload).
2. Upload with progress through the generated client; file chip, image preview, PDF opened in the system viewer.
3. Wire into client and agent chat; disabled while waiting; agent tab only.
Done when:
- [ ] Widget tests: same checks as T063b.
- [ ] Upload works on the Android emulator against the local stack (noted in the Handoff).
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
1. New dependencies (AGENTS.md rule 6), in apps/mobile/pubspec.yaml and pubspec.lock: `file_picker` (the system photo picker and file browser; Flutter has neither), `open_filex` (hands a PDF to the phone's own viewer through a FileProvider) and `path_provider` (the app's temp folder for that PDF). Step 2 says "through the generated client", but the app's chat calls go through its Dio `CoreApi` (no generated Dart client exists for chat), so uploads use that, with Dio's send progress.
2. The Android photo picker names a photo by its media id (for example `21.png`), so that is the name shown in the chat. Files from the file browser keep their own name.
Handoff: (agent fills in: what changed, how to run checks, what is left)
- New apps/mobile/lib/features/chat-attachments: attachments.dart (checks, `HttpAttachmentApi`, picker and viewer behind interfaces, `Attacher` upload state) and attachment_widgets.dart (Attach button with Photo or File, progress and reason line, file chip, image preview).
- Chat wiring: `ChatMessage.attachment`, `ChatController.add`, `ChatView(attachments:)`; the client and agent chat screens turn it on. A waiting client has no composer, so no Attach. The AI tab has none.
- A PDF is written to the app's temp folder under its attachment id, never the person's file name, then opened.
- Checks: `flutter test test/features/chat-attachments` (6 tests), full suite 62 pass, analyze clean.
- Emulator, local stack (Dec 24): Elena sent a photo from the photo picker and a PDF from Downloads; the image preview opened and the PDF opened in the phone's PDF viewer. Demo data reset afterwards.
