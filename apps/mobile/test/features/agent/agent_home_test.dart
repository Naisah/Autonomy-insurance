// T090a agent home: counts, client list with unread badges, Available/Away toggle, chat opens.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/agent/agent_api.dart';
import 'package:mobile/features/agent/agent_chat_screen.dart';
import 'package:mobile/features/agent/agent_home_screen.dart';
import 'package:mobile/features/chat/chat_models.dart';

import '../chat/fakes.dart';

class FakeAgentApi implements AgentApi {
  FakeAgentApi({this.fail = false});
  bool fail;
  final calls = <bool>[];

  @override
  Future<AgentStats> stats() async => const AgentStats(available: true, clientCount: 3, maxClients: 10, unreadConversations: 1, pendingEstimates: 2, openClaims: 4);

  @override
  Future<void> setAvailable(bool available) async {
    calls.add(available);
    if (fail) throw Exception('down');
  }
}

final rows = [
  ConversationRow(id: 'conv-1', clientId: 'c1', clientName: 'Elena Rostova', unreadCount: 2, lastMessage: msg('m1', 'Is my claim approved?', sender: 'c1')),
  const ConversationRow(id: 'conv-2', clientId: 'c2', clientName: 'Paolo Cruz'),
];

Future<(FakeTransport, List<String>)> pump(WidgetTester tester, {AgentApi? api, FakeRest? rest}) async {
  final t = FakeTransport(online: true);
  final opened = <String>[];
  await tester.pumpWidget(MaterialApp(
    home: Scaffold(
      body: AgentHomeScreen(
        api: api ?? FakeAgentApi(),
        rest: rest ?? FakeRest(rows: rows),
        transport: () => t,
        openChat: (context, row) => opened.add(row.id),
      ),
    ),
  ));
  await tester.pumpAndSettle();
  return (t, opened);
}

String statText(WidgetTester tester, String label) =>
    tester.widgetList<Text>(find.descendant(of: find.byKey(Key('stat-$label')), matching: find.byType(Text))).first.data!;

void main() {
  testWidgets('counts come from the dashboard, with no reward wording', (tester) async {
    await pump(tester);
    expect(statText(tester, 'Clients'), '3 of 10');
    expect(statText(tester, 'Unread chats'), '1');
    expect(statText(tester, 'Estimates to review'), '2');
    expect(statText(tester, 'Open claims'), '4');
    expect(find.textContaining(RegExp('reward|points|level', caseSensitive: false)), findsNothing);
  });

  testWidgets('client list shows unread badges, updates live, and a tap opens the chat', (tester) async {
    final (t, opened) = await pump(tester);
    expect(find.text('Elena Rostova'), findsOneWidget);
    expect(find.text('Paolo Cruz'), findsOneWidget);
    expect(find.descendant(of: find.byKey(const Key('client-conv-1')), matching: find.text('2')), findsOneWidget);
    expect(find.descendant(of: find.byKey(const Key('client-conv-2')), matching: find.byType(Badge)), findsNothing);

    t.pushUnread('conv-2', 5);
    await tester.pumpAndSettle();
    expect(find.descendant(of: find.byKey(const Key('client-conv-2')), matching: find.text('5')), findsOneWidget);

    await tester.tap(find.text('Elena Rostova'));
    expect(opened, ['conv-1']);
  });

  testWidgets('search asks the server with the query', (tester) async {
    final rest = FakeRest(rows: rows);
    await pump(tester, rest: rest);
    await tester.enterText(find.widgetWithText(TextField, 'Search clients'), 'ele');
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
    expect(rest.lastQuery?.q, 'ele');
  });

  testWidgets('the toggle sets Away, and rolls back when the call fails', (tester) async {
    final api = FakeAgentApi();
    await pump(tester, api: api);
    await tester.tap(find.byType(Switch));
    await tester.pumpAndSettle();
    expect(api.calls, [false]);
    expect(find.text('Away'), findsOneWidget);

    api.fail = true;
    await tester.tap(find.byType(Switch));
    await tester.pumpAndSettle();
    expect(api.calls, [false, true]);
    expect(find.text('Away'), findsOneWidget);
    expect(find.text('Could not change your availability'), findsOneWidget);
  });

  testWidgets('agent chat shows the client name and the shared chat', (tester) async {
    final t = FakeTransport(online: true);
    await tester.pumpWidget(MaterialApp(
      home: AgentChatScreen(
        row: rows.first,
        me: (id: 'agent-1', fullName: 'Maya Santos', role: 'Agent'),
        rest: FakeRest(pages: [HistoryPage([msg('m1', 'Is my claim approved?', sender: 'c1', name: 'Elena Rostova')], false)]),
        transport: () => t,
      ),
    ));
    await tester.pumpAndSettle();
    expect(find.text('Elena Rostova'), findsWidgets);
    expect(find.text('Is my claim approved?'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Message'), 'Yes, payout is scheduled');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Send'));
    await tester.pumpAndSettle();
    expect(t.sent().single['body'], 'Yes, payout is scheduled');
  });

  // Found on the emulator: a file sent without a caption left the row blank under the name.
  test('the row preview names a file sent without a caption', () {
    final file = ChatMessage(
      id: 'm2',
      conversationId: 'conv-1',
      body: '',
      createdAt: DateTime.utc(2026, 12, 25).toIso8601String(),
      senderId: 'c1',
      senderName: 'Elena Rostova',
      attachment: const ChatAttachment(id: 'a1', fileName: 'bill.pdf', mimeType: 'application/pdf', sizeBytes: 21),
    );
    expect(previewOf(file), 'File: bill.pdf');
    expect(previewOf(msg('m1', 'Is my claim approved?')), 'Is my claim approved?');
  });

  testWidgets('back from a chat reloads the list, so a client moved away meanwhile is gone', (tester) async {
    final rest = FakeRest(rows: [...rows]);
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: AgentHomeScreen(
          api: FakeAgentApi(),
          rest: rest,
          transport: () => FakeTransport(online: true),
          openChat: (context, row) async => rest.rows.removeWhere((r) => r.id == row.id),
        ),
      ),
    ));
    await tester.pumpAndSettle();
    final before = rest.conversationCalls;
    await tester.tap(find.text('Elena Rostova'));
    await tester.pumpAndSettle();
    expect(rest.conversationCalls, greaterThan(before));
    expect(find.text('Elena Rostova'), findsNothing);
  });
}
