// T085a client chat: waiting state, offline queue resends once with the same id, live merge.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/chat/chat_controller.dart';
import 'package:mobile/features/chat/chat_models.dart';
import 'package:mobile/features/chat/client_chat_screen.dart';
import 'package:mobile/shared/session.dart';

import 'fakes.dart';

const ana = SessionUser(id: 'client-1', fullName: 'Ana Reyes', role: AppRole.client);
const waiting = SessionUser(id: 'client-2', fullName: 'Wes Cruz', role: AppRole.client, agentWaiting: true);
const row = ConversationRow(id: 'conv-1', clientId: 'client-1', clientName: 'Ana Reyes', agentName: 'Maya Santos');

Future<FakeTransport> pumpChat(WidgetTester tester, {required FakeRest rest, SessionUser user = ana, bool online = true}) async {
  final transport = FakeTransport(online: online);
  await tester.pumpWidget(MaterialApp(
    home: Scaffold(body: ClientChatScreen(user: user, rest: rest, transport: () => transport)),
  ));
  await tester.pumpAndSettle();
  return transport;
}

Future<void> type(WidgetTester tester, String text) async {
  await tester.enterText(find.widgetWithText(TextField, 'Message'), text);
  await tester.pump();
  await tester.tap(find.widgetWithText(FilledButton, 'Send'));
  await tester.pumpAndSettle();
}

/// History fails while [down] is true (no network when the chat was opened).
class _DownRest extends FakeRest {
  _DownRest() : super(rows: [row], pages: [HistoryPage([msg('m1', 'Hello Ana', minute: 1)], false)]);
  bool down = true;
  @override
  Future<HistoryPage> history(String conversationId, {String? before}) async {
    if (down) throw Exception('no network');
    return super.history(conversationId, before: before);
  }
}

void main() {
  // Found on the emulator: a chat opened with no network stayed on "Something went wrong" after
  // the network came back, with no way to retry short of closing the screen.
  testWidgets('history that failed loads with Try again, and by itself once the socket connects', (tester) async {
    final rest = _DownRest();
    final t = await pumpChat(tester, rest: rest, online: false);
    expect(find.text("We couldn't load your messages."), findsOneWidget);
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text("We couldn't load your messages."), findsOneWidget);

    rest.down = false;
    t.goOnline();
    await tester.pumpAndSettle();
    expect(find.text('Hello Ana'), findsOneWidget);
  });

  testWidgets('waiting client: input disabled with the waiting text, no chat is opened', (tester) async {
    final rest = FakeRest(rows: [row]);
    await pumpChat(tester, rest: rest, user: waiting);
    expect(find.text("You're waiting for an agent"), findsWidgets);
    expect(find.widgetWithText(FilledButton, 'Send'), findsNothing);
    expect(tester.widget<TextField>(find.byType(TextField)).enabled, isFalse);
    expect(rest.conversationCalls, 0);
  });

  testWidgets('history shows, newest from the agent is marked read', (tester) async {
    final rest = FakeRest(rows: [row], pages: [HistoryPage([msg('m1', 'Hello Ana', minute: 1), msg('m2', 'How can I help?', minute: 2)], false)]);
    await pumpChat(tester, rest: rest);
    expect(find.text('Hello Ana'), findsOneWidget);
    expect(find.text('How can I help?'), findsOneWidget);
    expect(rest.reads, ['m2']);
  });

  testWidgets('offline: the message is queued, then sent once with the same id when back', (tester) async {
    final rest = FakeRest(rows: [row]);
    final t = await pumpChat(tester, rest: rest, online: false);
    await type(tester, 'My card was charged twice');
    expect(find.text('My card was charged twice'), findsOneWidget);
    expect(find.text('Sending…'), findsOneWidget);
    expect(t.sent(), isEmpty);

    t.goOffline();
    await tester.pumpAndSettle();
    expect(find.textContaining('Reconnecting'), findsOneWidget);

    t.goOnline();
    await tester.pumpAndSettle();
    expect(find.textContaining('Reconnecting'), findsNothing);
    final sends = t.sent();
    expect(sends, hasLength(1));
    expect(sends.single['body'], 'My card was charged twice');
    expect(find.text('Sending…'), findsNothing);

    // The server echoes the stored message: still one bubble.
    t.push(msg('srv-${sends.single['clientMessageId']}', 'My card was charged twice', sender: 'client-1', name: 'Ana Reyes', cmid: sends.single['clientMessageId'] as String, minute: 59));
    await tester.pumpAndSettle();
    expect(find.text('My card was charged twice'), findsOneWidget);
  });

  testWidgets('no ack: kept in the queue and resent with the same clientMessageId', (tester) async {
    final rest = FakeRest(rows: [row]);
    final t = await pumpChat(tester, rest: rest);
    t.answer = (event, data) => event == 'message:send' ? null : {'ok': true};
    await type(tester, 'Are you there?');
    expect(t.sent(), hasLength(1));
    final id = t.sent().single['clientMessageId'];
    expect(find.text('Sending…'), findsOneWidget);

    t.answer = (event, data) => event == 'message:send' ? {'ok': true, 'id': 'srv-1', 'createdAt': '2026-12-19T11:00:00.000Z'} : {'ok': true};
    t.goOffline();
    t.goOnline();
    await tester.pumpAndSettle();
    expect(t.sent(), hasLength(2));
    expect(t.sent()[1]['clientMessageId'], id);
    expect(find.text('Sending…'), findsNothing);
  });

  testWidgets('a live message from the agent appears', (tester) async {
    final rest = FakeRest(rows: [row]);
    final t = await pumpChat(tester, rest: rest);
    t.push(msg('m9', 'I just checked your policy', minute: 5));
    await tester.pumpAndSettle();
    expect(find.text('I just checked your policy'), findsOneWidget);
    expect(rest.reads, ['m9']);
  });

  testWidgets('access revoked shows the unavailable state', (tester) async {
    final t = await pumpChat(tester, rest: FakeRest(rows: [row]));
    t.revoke('conv-1');
    await tester.pumpAndSettle();
    expect(find.text('This chat is no longer available'), findsOneWidget);
  });

  test('NO_AGENT_ASSIGNED marks the message as not sent with the waiting reason', () async {
    final t = FakeTransport(online: true)..answer = (e, d) => e == 'message:send' ? {'ok': false, 'code': 'NO_AGENT_ASSIGNED'} : {'ok': true};
    final c = ChatController(conversationId: 'conv-1', me: (id: 'client-1', fullName: 'Ana', role: 'Client'), rest: FakeRest(), transport: t);
    await Future<void>.delayed(Duration.zero);
    expect(c.send('hi'), isTrue);
    await Future<void>.delayed(Duration.zero);
    expect(c.items.single.failed, "You're waiting for an agent");
    expect(c.send('   '), isFalse);
    expect(c.send('x' * 2001), isFalse);
    c.dispose();
  });

  test('mergeMessages keeps time order, pending last, no duplicates', () {
    final a = msg('a', 'one', minute: 1);
    final b = msg('b', 'two', minute: 2);
    final p = ChatMessage(id: 'local-x', conversationId: 'conv-1', body: 'three', createdAt: '2026-12-19T09:00:00.000Z', senderId: 'client-1', clientMessageId: 'x', pending: true);
    var list = mergeMessages([], [b, p, a]);
    expect(list.map((m) => m.id), ['a', 'b', 'local-x']);
    list = mergeMessages(list, [msg('s', 'three', sender: 'client-1', cmid: 'x', minute: 3), a]);
    expect(list.map((m) => m.id), ['a', 'b', 's']);
  });
}
