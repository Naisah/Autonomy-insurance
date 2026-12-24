// T087 mobile policy: chips, extension card only with a server reason, demo pay.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/policy/policy_api.dart';
import 'package:mobile/features/policy/policy_screen.dart';

ScheduleItem item(int seq, {String status = 'Upcoming', String? effective, String? reason}) => ScheduleItem(
  id: 'i$seq',
  sequence: seq,
  dueDate: '2026-${(9 + seq).toString().padLeft(2, '0')}-01',
  effectiveDueDate: effective ?? '2026-${(9 + seq).toString().padLeft(2, '0')}-01',
  amount: '1818.88',
  displayStatus: status,
  reasonLabel: reason,
);

PolicyItem policy({ScheduleItem? next, String? note}) => PolicyItem(
  id: 'p1',
  policyNumber: 'INS-4829',
  productName: '20-Year Term Life',
  coverageAmount: '2000000.00',
  termYears: 20,
  monthlyPremium: '1818.88',
  startDate: '2026-11-01',
  status: 'Active',
  agentName: 'Maya Santos',
  beneficiaries: const [Beneficiary('Ana Rostova', 'Daughter', 100)],
  nextPayment: next,
  rewardNote: note,
);

class FakePolicyApi implements PolicyApi {
  FakePolicyApi(this.policies, this.items);
  List<PolicyItem> policies;
  List<ScheduleItem> items;
  final paid = <String>[];

  @override
  Future<List<PolicyItem>> list() async => policies;
  @override
  Future<({List<ScheduleItem> items, int total})> schedule(String policyId) async => (items: items, total: 240);
  @override
  Future<void> pay(String policyId, String itemId) async {
    paid.add('$policyId/$itemId');
    items = [for (final i in items) i.id == itemId ? item(i.sequence, status: 'Paid') : i];
  }
}

Future<void> pump(WidgetTester tester, PolicyApi api, {VoidCallback? onChat}) async {
  tester.view.physicalSize = const Size(1080, 4000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      home: Scaffold(body: PolicyScreen(api: api, onChat: onChat)),
    ),
  );
  await tester.pumpAndSettle();
}

String chipOf(WidgetTester tester, int seq) => tester
    .widget<Text>(
      find.descendant(
        of: find.descendant(of: find.byKey(Key('item-$seq')), matching: find.byType(Chip)),
        matching: find.byType(Text),
      ),
    )
    .data!;

void main() {
  testWidgets('Chat with agent opens the chat, and is hidden without a handler', (tester) async {
    var opened = 0;
    await pump(tester, FakePolicyApi([policy(next: item(2))], [item(1)]), onChat: () => opened++);
    await tester.tap(find.byKey(const Key('policy-chat')));
    expect(opened, 1);
    await pump(tester, FakePolicyApi([policy(next: item(2))], [item(1)]));
    expect(find.byKey(const Key('policy-chat')), findsNothing);
  });

  testWidgets('details and chips, no extension card without a reason', (tester) async {
    await pump(tester, FakePolicyApi([policy(next: item(2))], [item(1, status: 'Paid'), item(2), item(3, status: 'Overdue')]));
    expect(find.text('INS-4829'), findsOneWidget);
    expect(find.text('Maya Santos'), findsOneWidget);
    expect(find.text('Ana Rostova (Daughter, 100%)'), findsOneWidget);
    expect(chipOf(tester, 1), 'Paid');
    expect(chipOf(tester, 2), 'Upcoming');
    expect(chipOf(tester, 3), 'Overdue');
    expect(find.byKey(const Key('extension')), findsNothing);
    expect(find.text('3 of 240 shown'), findsOneWidget);
  });

  testWidgets('extension card and moved date when the server sends a reason', (tester) async {
    final ext = item(2, effective: '2026-12-15', reason: 'Based on your Rewards activity');
    await pump(tester, FakePolicyApi([policy(next: ext, note: 'Due date extended by 14 days. Based on your Rewards activity.')], [ext]));
    expect(find.text('Due date extended by 14 days. Based on your Rewards activity.'), findsOneWidget);
    expect(find.text('Due Dec 15, 2026 (was Nov 1, 2026)'), findsOneWidget);
    expect(find.text('Based on your Rewards activity'), findsOneWidget);
  });

  testWidgets('demo pay is labeled and updates the chip', (tester) async {
    final api = FakePolicyApi([policy(next: item(1))], [item(1), item(2)]);
    await pump(tester, api);
    expect(find.text('Demo only, simulated. No money moves.'), findsOneWidget);
    await tester.tap(find.descendant(of: find.byKey(const Key('item-1')), matching: find.text('Mark as paid')));
    await tester.pumpAndSettle();
    expect(api.paid, ['p1/i1']);
    expect(chipOf(tester, 1), 'Paid');
  });

  testWidgets('no policy yet', (tester) async {
    await pump(tester, FakePolicyApi([], []));
    expect(find.text('No policy yet'), findsOneWidget);
  });
}
