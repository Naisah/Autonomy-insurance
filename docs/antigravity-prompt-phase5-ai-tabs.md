# Prompt for Antigravity: finish Phase 5 (AI tab on web and mobile)

Copy everything below the line into Antigravity, with the project folder
`C:\Users\dwyan\OneDrive\Documents\Autonomy-insurance` open as the workspace.

---

You are continuing the Autonomy Insurance project, a monorepo for a term life insurance demo
(React web app, Flutter mobile app, Fastify services). Your job is to finish Phase 5: the AI
assistant tab on web (task T064) and on mobile (task T085b). The server side is already built.
Work step by step and run the checks after each step. Do not skip ahead.

## Rules you must follow
- Read `AGENTS.md` and `specs/00-constitution.md` first. They are binding.
- One task = one commit, message format `<task-id>: <what>`, for example `T064: web AI tab and handoff`.
- Edit only the files a task owns (listed below), plus the one registration line in the shell noted for each task.
- Do not add new npm or pub dependencies.
- Never commit to `main`, never merge your own branch, never force push, never commit `.env` files, never print secrets.
- Do not change `packages/contracts/openapi.yaml`, any `prisma/schema.prisma`, or other services.
- Log your AI work: add one row per task to `docs/ai-use-log.md` and `docs/agent-log.md`, in the same format as the existing rows.

## Step 0: Get the code and read the context
1. Run `git fetch origin`.
2. If PR 64 ("Phase 5 backend: AI assistant and handoff") is merged, check out `main` and pull. If it is not merged yet, check out the branch `phase/5-ai-backend` instead.
3. Create a new branch: `git checkout -b phase/5-ai-tabs`.
4. Read these files before writing code:
   - `docs/handoff-2026-12-19.md` (where the project stands)
   - `specs/03-architecture.md` section 10 (AI chatbot rules)
   - `specs/06-screen-specs.md`, the `web/client-chat` row (what the AI tab must do)
   - `packages/contracts/openapi.yaml`, tag `AI`: routes `/ai/conversation`, `/ai/conversation/messages`, `/ai/conversation/handoff` and schemas `AiConversation`, `AiMessage`, `AiReply`
   - The server code in `services/core-api/src/modules/ai/` (to see the exact responses)
   - The existing chat screens you will sit next to: `apps/web/src/features/client-chat/` and `apps/mobile/lib/features/chat/client_chat_screen.dart`

## Step 1: Write the two task files
Create `specs/tasks/T064-web-ai-tab.md` and `specs/tasks/T085b-mobile-ai-tab.md`, copying the
layout of `specs/tasks/T065-web-client-estimate.md` (Status, Phase 5, Stories E1 and E2, Owns, Steps,
Done when, Questions, Handoff). Owns:
- T064: `apps/web/src/features/client-ai/**`
- T085b: `apps/mobile/lib/features/ai-chat/**` and `apps/mobile/test/features/ai-chat/**`
Commit them together as `Phase 5 task files: T064, T085b`.

## Step 2: Build T064, the web AI tab
Folder: `apps/web/src/features/client-ai/`.
1. Make a component `AiChat` that:
   - Loads `GET /ai/conversation` on open and shows the messages (User on the right, Assistant on the left).
   - Has a text box (1 to 1,000 characters; Send disabled when empty) that calls `POST /ai/conversation/messages` and appends `userMessage` and `reply` from the response.
   - Shows the label "AI assistant" at the top and a short line: "General questions only. For your own policy, premium or claim, talk to your agent."
   - Marks a reply with `refused: true` in a muted style.
   - Shows a "Talk to my agent" button at all times, highlighted when the last response had `handoffSuggested: true`. The button calls `POST /ai/conversation/handoff`. If the response says `agentStatus: "Assigned"`, show "Sent to your agent" and offer a link to the agent chat. If it says `"Waiting"`, show "You're waiting for an agent. Your message will be delivered once one is assigned."
   - On error code `RATE_LIMITED` (HTTP 429), show "You can send 20 messages an hour to the assistant. Try again later." On `AI_UNAVAILABLE` (503), show friendly text and keep the "Talk to my agent" button working.
   - Has a "Clear my AI chat" action that calls `DELETE /ai/conversation/messages` after a confirm, then empties the list.
   - Works for a client who has no agent yet (the AI tab never gets disabled).
2. Use the existing API client `apps/web/src/shared/api/client.ts` (`api('get', '/ai/conversation')` and so on) and the shared UI pieces in `apps/web/src/shared/ui/`. Copy the styling from `apps/web/src/features/client-chat/`.
3. Put the AI tab next to the agent chat. Routes are found automatically from `src/features/*/route.ts`. Simplest choice: add `route.ts` with `path = '/client/assistant'`, and add a link "Ask the AI assistant" on the client chat page only if that file is owned by you; otherwise leave the link out and note it in the task file's Handoff.
4. Tests in `apps/web/src/features/client-ai/ai.test.tsx` with `fetch` mocked (copy the mocking style from `apps/web/src/features/client-estimate/estimate.test.tsx`). Cover: messages load; sending appends both messages; "AI assistant" label is visible; 429 shows the limit text; 503 keeps the agent button; handoff shows "Sent to your agent" or the waiting text; clear empties the list.
5. Run in `apps/web`: `npx vitest run` and `npx tsc -b`. Both must pass. Fill in the task file's Handoff and tick Done when, then commit as `T064: web AI tab and handoff`.

## Step 3: Build T085b, the mobile AI tab
Folder: `apps/mobile/lib/features/ai-chat/`.
1. `ai_api.dart`: plain models for `AiMessage` and `AiReply`, an `AiApi` interface (`conversation()`, `ask(body)`, `clear()`, `handoff()`), and `HttpAiApi` using `CoreApi` from `apps/mobile/lib/shared/core_api.dart` (copy the style of `apps/mobile/lib/features/estimate/estimate_api.dart`). Turn HTTP 429 and 503 into clear exceptions.
2. `ai_chat_screen.dart`: the same behaviour as the web tab in Step 2 (label, list, send, refused style, Talk to my agent with the Assigned and Waiting messages, 429 and 503 text, Clear my AI chat with a confirm dialog). Reuse `DashCard` and `peso` only if needed; take colours from `package:dart_shared/theme/theme.dart`.
3. Make it reachable: in `apps/mobile/lib/app/routes.dart`, change the `'client/Chat'` entry so the Chat tab shows two segments, "Agent" (the existing `ClientChatScreen`) and "AI assistant" (your screen). Keep this to the smallest change and note it in the task file as an Owns widening.
4. Widget tests in `apps/mobile/test/features/ai-chat/ai_chat_test.dart` with a fake `AiApi` (copy the fake style from `apps/mobile/test/features/estimate/estimate_test.dart`). Cover: send appends both messages; a waiting client can still use it; handoff shows the Waiting text; 429 shows the limit text.
5. Run in `apps/mobile`: `flutter test` and `flutter analyze` (no errors or warnings; the existing `material.dart` deprecation infos are fine). Fill in the task file's Handoff, then commit as `T085b: mobile AI tab and handoff`.

## Step 4: Try it live (optional but recommended)
1. Start Postgres with `docker compose up -d postgres` if it is not running.
2. Start the services in separate terminals: in `services/auth` run `npx tsx src/server.ts` (port 4001); in `services/core-api` run `npx tsx --env-file=.env src/server.ts` (port 4002; without `--env-file` it starts on the wrong port).
3. Start the web app with `npm run dev` in `apps/web`, sign in as a seeded client (see `docs/seed-readme.md`), open the AI tab, ask "What is a beneficiary?", then press "Talk to my agent", and check the agent sees one summary message.
4. Without a `GEMINI_API_KEY` in `services/core-api/.env`, the assistant answers straight from the FAQ files. That is expected.
5. Stop the servers when done. On Windows a running server locks Prisma files, so stop them before running tests.

## Step 5: Log and open the pull request
1. Add the log rows to `docs/ai-use-log.md` and `docs/agent-log.md` and commit as `Log Phase 5 AI tab work`.
2. Push: `git push -u origin phase/5-ai-tabs`.
3. Open a pull request to `main` titled "Phase 5: AI tab on web and mobile", using the headings in `.github/pull_request_template.md` (Task, Checklist, Tests run, Notes for the reviewer). If PR 64 is not merged yet, say at the top that this PR is stacked on PR 64.
4. Do not merge it. Stop and report what you built, the test results, and anything you could not finish.

## If you get stuck
If a spec is silent or two files disagree, write the question under "Questions" in the task file,
set its Status to Blocked, and stop instead of guessing.
