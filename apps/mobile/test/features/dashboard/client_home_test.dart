// T084 client Home: empty states, the waiting state, agent card with unread count.
import 'package:dart_shared/api/dashboard/models/dashboard.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/dashboard/client_home_screen.dart';
import 'package:mobile/features/dashboard/dashboard_api.dart';

ClientDashboard dash(Map<String, Object?> extra) => parseDashboard({
      'role': 'Client',
      'agentStatus': 'Assigned',
      'agent': {'id': 'a1', 'fullName': 'Maya Santos', 'availability': 'Available'},
      'unreadMessages': 0,
      'policies': <Object?>[],
      'nextPayment': null,
      'draftEstimates': <Object?>[],
      'openClaims': <Object?>[],
      'rewardStatus': null,
      'rewardNote': null,
      ...extra,
    }) as ClientDashboard;

Future<void> pump(WidgetTester tester, Future<ClientDashboard> Function() load, {VoidCallback? onOpenChat}) async {
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClientHomeScreen(load: load, onOpenChat: onOpenChat))));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('new client: every card shows its empty state', (tester) async {
    await pump(tester, () async => dash({}));
    expect(find.text("You don't have a policy yet. Get an estimate from the Estimate tab."), findsOneWidget);
    expect(find.text('No estimates yet. Start one from the Estimate tab.'), findsOneWidget);
    expect(find.text('No open claims.'), findsOneWidget);
    expect(find.text('No unread messages'), findsOneWidget);
  });

  testWidgets('waiting client sees the waiting state and no Chat button', (tester) async {
    await pump(tester, () async => dash({'agentStatus': 'Waiting', 'agent': null}));
    expect(find.text("You're waiting for an agent"), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Chat'), findsNothing);
  });

  testWidgets('assigned agent: name, availability, unread count and Chat opens the chat tab', (tester) async {
    var opened = false;
    await pump(
      tester,
      () async => dash({'unreadMessages': 2, 'agent': {'id': 'a1', 'fullName': 'Maya Santos', 'availability': 'Away'}}),
      onOpenChat: () => opened = true,
    );
    expect(find.text('Maya Santos'), findsOneWidget);
    expect(find.text('Away, replies may take longer'), findsOneWidget);
    expect(find.text('2 unread messages'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Chat'));
    expect(opened, isTrue);
  });

  testWidgets('a failed load shows the error state and retries', (tester) async {
    var calls = 0;
    await pump(tester, () async {
      calls++;
      if (calls == 1) throw Exception('down');
      return dash({});
    });
    expect(find.text('Something went wrong'), findsOneWidget);
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text('No open claims.'), findsOneWidget);
  });

  test('peso formats money', () {
    expect(peso('1500000'), '₱1,500,000.00');
    expect(peso('812.5'), '₱812.50');
  });
}
