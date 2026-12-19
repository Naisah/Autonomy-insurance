// T090b mobile agent estimates: note required, approve shows the number once, no reward element.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/agent-estimates/agent_estimates_api.dart';
import 'package:mobile/features/agent-estimates/agent_estimates_screen.dart';

const elena = StaffEstimate(
  id: 'e1',
  clientName: 'Elena Rostova',
  age: 30,
  coverageAmount: 2000000,
  termYears: 20,
  monthlyPremium: '1818.88',
  base: '1400.00',
  ageAdjustment: '224.00',
  termAdjustment: '194.88',
);

class FakeApi implements AgentEstimatesApi {
  List<StaffEstimate> items = [elena];
  final calls = <String>[];
  Completer<String>? approving;

  @override
  Future<List<StaffEstimate>> pending() async => items;

  @override
  Future<String> approve(String id) {
    calls.add('approve $id');
    approving = Completer<String>();
    return approving!.future;
  }

  @override
  Future<void> requestChanges(String id, String note) async {
    calls.add('changes $id $note');
    items = [];
  }
}

Future<FakeApi> pump(WidgetTester tester) async {
  final api = FakeApi();
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: AgentEstimatesScreen(api: api))));
  await tester.pumpAndSettle();
  await tester.tap(find.byKey(const Key('pending-e1')));
  await tester.pumpAndSettle();
  return api;
}

void main() {
  testWidgets('detail shows the breakdown and no reward wording', (tester) async {
    await pump(tester);
    expect(find.text('Age adjustment'), findsOneWidget);
    expect(find.text('₱1,818.88'), findsOneWidget);
    expect(find.textContaining(RegExp('reward|points|bronze|silver|gold|platinum', caseSensitive: false)), findsNothing);
  });

  testWidgets('request changes needs a note', (tester) async {
    final api = await pump(tester);
    await tester.tap(find.text('Request changes'));
    await tester.pump();
    expect(tester.widget<FilledButton>(find.byKey(const Key('send-note'))).onPressed, isNull);
    await tester.enterText(find.byKey(const Key('note')), '   ');
    await tester.pump();
    expect(tester.widget<FilledButton>(find.byKey(const Key('send-note'))).onPressed, isNull);
    await tester.enterText(find.byKey(const Key('note')), 'Please confirm your age.');
    await tester.pump();
    await tester.tap(find.byKey(const Key('send-note')));
    await tester.pumpAndSettle();
    expect(api.calls, ['changes e1 Please confirm your age.']);
    expect(find.text('No estimates to review.'), findsOneWidget);
  });

  testWidgets('approve shows the policy number; a second tap does nothing while it runs', (tester) async {
    final api = await pump(tester);
    await tester.tap(find.byKey(const Key('approve')));
    await tester.pump();
    expect(tester.widget<FilledButton>(find.byKey(const Key('approve'))).onPressed, isNull);
    await tester.tap(find.byKey(const Key('approve')));
    api.approving!.complete('INS-4829');
    await tester.pumpAndSettle();
    expect(find.text('Approved. Policy INS-4829 created.'), findsOneWidget);
    expect(api.calls, ['approve e1']);
    api.items = [];
    await tester.tap(find.text('Done'));
    await tester.pumpAndSettle();
    expect(find.text('Policy INS-4829 created for Elena Rostova.'), findsOneWidget);
  });
}
