// T085b mobile AI tab: send appends both messages, waiting client can still use it,
// handoff shows Waiting/Assigned text, 429 shows limit text, 503 keeps Talk to my agent, clear empties list.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/ai-chat/ai_api.dart';
import 'package:mobile/features/ai-chat/ai_chat_screen.dart';
import 'package:mobile/features/chat/chat_api.dart';
import 'package:mobile/features/chat/chat_models.dart';
import 'package:mobile/features/chat/client_chat_screen.dart';
import 'package:mobile/shared/session.dart';

class FakeAiApi implements AiApi {
  FakeAiApi([List<AiMessage>? initial]) : messages = List.of(initial ?? []);
  final List<AiMessage> messages;
  Object? nextError;
  Future<void>? hold;
  String handoffStatus = 'Assigned';
  bool suggestHandoff = false;
  int cleared = 0;

  @override
  Future<List<AiMessage>> conversation() async => List.of(messages);

  @override
  Future<AiReply> ask(String body) async {
    if (hold != null) await hold;
    if (nextError != null) {
      final err = nextError!;
      nextError = null;
      throw err;
    }
    final userMsg = AiMessage(id: 'u1', role: 'User', body: body, refused: false, createdAt: '2026-12-20T00:00:00Z');
    final reply = AiMessage(
      id: 'a1',
      role: 'Assistant',
      body: 'A beneficiary receives the death benefit.',
      refused: false,
      createdAt: '2026-12-20T00:00:01Z',
    );
    messages.addAll([userMsg, reply]);
    return AiReply(userMessage: userMsg, reply: reply, handoffSuggested: suggestHandoff, source: 'fallback');
  }

  @override
  Future<void> clear() async {
    cleared++;
    messages.clear();
  }

  @override
  Future<String> handoff() async => handoffStatus;
}

class _FakeChatRest implements ChatRest {
  @override
  Future<List<ConversationRow>> conversations({String? q, bool unreadOnly = false}) async => [];
  @override
  Future<HistoryPage> history(String conversationId, {String? before}) async => throw UnimplementedError();
  @override
  Future<void> markRead(String conversationId, String lastReadMessageId) async {}
}

Future<FakeAiApi> pumpAi(WidgetTester tester, {FakeAiApi? api}) async {
  final a = api ?? FakeAiApi();
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: AiChatScreen(api: a))));
  await tester.pumpAndSettle();
  return a;
}

void main() {
  testWidgets('send appends both messages', (tester) async {
    await pumpAi(tester);
    await tester.enterText(find.byKey(const Key('ai-input')), 'What is a beneficiary?');
    await tester.pump();
    await tester.tap(find.byKey(const Key('ai-send')));
    await tester.pumpAndSettle();

    expect(find.text('What is a beneficiary?'), findsOneWidget);
    expect(find.text('A beneficiary receives the death benefit.'), findsOneWidget);
  });

  testWidgets('a slow reply shows that the assistant is thinking', (tester) async {
    final api = FakeAiApi();
    final gate = Completer<void>();
    api.hold = gate.future;
    await pumpAi(tester, api: api);
    await tester.enterText(find.byKey(const Key('ai-input')), 'What is a beneficiary?');
    await tester.pump();
    await tester.tap(find.byKey(const Key('ai-send')));
    await tester.pump();
    expect(find.text('The assistant is thinking…'), findsOneWidget);
    gate.complete();
    await tester.pumpAndSettle();
    expect(find.text('The assistant is thinking…'), findsNothing);
    expect(find.text('A beneficiary receives the death benefit.'), findsOneWidget);
  });

  testWidgets('a waiting client can still use the AI tab', (tester) async {
    final waitingUser = const SessionUser(
      id: 'c1',
      fullName: 'Waiting Client',
      role: AppRole.client,
      agentWaiting: true,
    );
    final api = FakeAiApi();
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: ClientChatTabs(
          agentChat: ClientChatScreen(user: waitingUser, rest: _FakeChatRest(), transport: () => throw UnimplementedError()),
          aiChat: AiChatScreen(api: api),
        ),
      ),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text('AI assistant'));
    await tester.pumpAndSettle();

    await tester.enterText(find.byKey(const Key('ai-input')), 'How does term life work?');
    await tester.pump();
    await tester.tap(find.byKey(const Key('ai-send')));
    await tester.pumpAndSettle();

    expect(find.text('How does term life work?'), findsOneWidget);
    expect(find.text('A beneficiary receives the death benefit.'), findsOneWidget);
  });

  testWidgets('handoff shows the Waiting text when agentStatus is Waiting', (tester) async {
    final api = FakeAiApi()..handoffStatus = 'Waiting';
    await pumpAi(tester, api: api);

    await tester.tap(find.byKey(const Key('ai-handoff')));
    await tester.pumpAndSettle();
    expect(find.text(aiWaitingHandoffText), findsOneWidget);
  });

  testWidgets('429 shows the rate limit text', (tester) async {
    final api = FakeAiApi()..nextError = const AiRateLimitException();
    await pumpAi(tester, api: api);

    await tester.enterText(find.byKey(const Key('ai-input')), 'Hello?');
    await tester.pump();
    await tester.tap(find.byKey(const Key('ai-send')));
    await tester.pumpAndSettle();

    expect(find.text('You can send 20 messages an hour to the assistant. Try again later.'), findsOneWidget);
  });

  testWidgets('503 keeps Talk to my agent working and clear empties the list', (tester) async {
    final api = FakeAiApi([
      const AiMessage(id: 'm0', role: 'User', body: 'Old question', refused: false, createdAt: '2026-12-20T00:00:00Z'),
    ])
      ..nextError = const AiUnavailableException();
    await pumpAi(tester, api: api);

    await tester.enterText(find.byKey(const Key('ai-input')), 'Hello?');
    await tester.pump();
    await tester.tap(find.byKey(const Key('ai-send')));
    await tester.pumpAndSettle();
    expect(find.text('The AI assistant is temporarily unavailable. You can still talk to your agent.'), findsOneWidget);

    await tester.tap(find.byKey(const Key('ai-handoff')));
    await tester.pumpAndSettle();
    expect(find.text('Sent to your agent'), findsOneWidget);

    await tester.tap(find.text('Clear my AI chat'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Clear'));
    await tester.pumpAndSettle();
    expect(api.cleared, 1);
    expect(find.text('Old question'), findsNothing);
  });
}
