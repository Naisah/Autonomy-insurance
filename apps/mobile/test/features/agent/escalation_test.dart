// Story B4 on the phone: the agent escalates a chat with a required reason; a second try says why.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/agent/agent_chat_screen.dart';
import 'package:mobile/features/agent/escalation.dart';
import 'package:mobile/features/chat/chat_models.dart';

import '../chat/fakes.dart';

class FakeEscalation implements EscalationApi {
  final sent = <(String, String)>[];
  Object? refuse;
  @override
  Future<void> escalate(String conversationId, String reason) async {
    if (refuse != null) throw refuse!;
    sent.add((conversationId, reason));
  }
}

void main() {
  late FakeEscalation api;
  late FakeTransport transport;

  Future<void> pump(WidgetTester t) async {
    api = FakeEscalation();
    transport = FakeTransport(online: true);
    await t.pumpWidget(MaterialApp(
      home: AgentChatScreen(
        row: const ConversationRow(id: 'conv-1', clientId: 'elena', clientName: 'Elena Rostova'),
        me: (id: 'agent-1', fullName: 'Maya Santos', role: 'Agent'),
        rest: FakeRest(),
        transport: () => transport,
        escalation: api,
      ),
    ));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('agent-chat-menu')));
    await t.pumpAndSettle();
    await t.tap(find.text('Escalate to manager'));
    await t.pumpAndSettle();
  }

  testWidgets('a reason is required, then the chat goes to the manager', (t) async {
    await pump(t);
    await t.tap(find.byKey(const Key('escalate-send')));
    await t.pump();
    expect(find.text('Write why your manager needs to see this chat.'), findsOneWidget);
    expect(api.sent, isEmpty);
    await t.enterText(find.byKey(const Key('escalate-reason')), '  Wants a refund outside policy  ');
    await t.tap(find.byKey(const Key('escalate-send')));
    await t.pumpAndSettle();
    expect(api.sent, [('conv-1', 'Wants a refund outside policy')]);
    expect(find.byType(AlertDialog), findsNothing);
    expect(find.text('Sent to your manager. They can now read this chat.'), findsOneWidget);
  });

  testWidgets('an already escalated chat says so and keeps the dialog open', (t) async {
    await pump(t);
    api.refuse = const EscalationRefused('This chat is already with your manager.');
    await t.enterText(find.byKey(const Key('escalate-reason')), 'Again');
    await t.tap(find.byKey(const Key('escalate-send')));
    await t.pumpAndSettle();
    expect(find.text('This chat is already with your manager.'), findsOneWidget);
    expect(find.byType(AlertDialog), findsOneWidget);
  });
}
