// T086 mobile estimate: live premium against the shared vectors, Send disabled while waiting,
// save then send, reopen with the agent's note, read-only once sent.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/estimate/estimate_api.dart';
import 'package:mobile/features/estimate/estimate_screen.dart';

class FakeEstimateApi implements EstimateApi {
  FakeEstimateApi([List<EstimateItem>? items, this.savedRate]) : items = items ?? [];
  List<EstimateItem> items;
  final PremiumRate? savedRate;
  final calls = <String>[];

  EstimateItem _item(String id, EstimateInputs i, String status) =>
      EstimateItem(id: id, age: i.age, coverageAmount: i.coverageAmount, termYears: i.termYears, monthlyPremium: breakdownOf(i).monthlyPremium, status: status);

  @override
  Future<List<EstimateItem>> list() async => items;
  @override
  Future<EstimateItem> create(EstimateInputs i) async {
    calls.add('create ${i.age}/${i.coverageAmount}/${i.termYears}');
    return _item('e1', i, 'Draft');
  }

  @override
  Future<EstimateItem> update(String id, EstimateInputs i) async {
    calls.add('update $id');
    return _item(id, i, 'Draft');
  }

  @override
  Future<EstimateItem> duplicate(String id) async => throw UnimplementedError();
  @override
  Future<EstimateItem> send(String id) async {
    calls.add('send $id');
    return const EstimateItem(id: 'e1', age: 30, coverageAmount: 2000000, termYears: 20, monthlyPremium: '1818.88', status: 'Sent');
  }

  @override
  Future<PremiumRate?> rate() async => savedRate;
}

Future<FakeEstimateApi> pump(WidgetTester tester, {bool waiting = false, FakeEstimateApi? api}) async {
  // Tall enough that the whole list is built.
  tester.view.physicalSize = const Size(1080, 4000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final a = api ?? FakeEstimateApi();
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: EstimateScreen(api: a, waiting: waiting))));
  await tester.pumpAndSettle();
  return a;
}

void main() {
  test('live premium equals every shared vector, parts add up, no discount', () {
    final file = jsonDecode(File('../../packages/contracts/test-vectors/premium.json').readAsStringSync()) as Map<String, dynamic>;
    final vectors = (file['vectors'] as List).cast<Map<String, dynamic>>();
    expect(vectors.length, greaterThanOrEqualTo(20));
    int c(String s) => (double.parse(s) * 100).round();
    for (final v in vectors) {
      final b = breakdownOf(EstimateInputs(v['age'] as int, v['coverageAmount'] as int, v['termYears'] as int));
      expect(b.monthlyPremium, v['expectedMonthlyPremium']);
      expect(c(b.base) + c(b.ageAdjustment) + c(b.termAdjustment), c(b.monthlyPremium));
    }
  });

  test("an Admin-saved rate gives the shared custom-rate vectors", () {
    final file = jsonDecode(File('../../packages/contracts/test-vectors/premium.json').readAsStringSync()) as Map<String, dynamic>;
    final custom = file['customRate'] as Map<String, dynamic>;
    final rate = PremiumRate.fromJson(custom['rate'])!;
    for (final v in (custom['vectors'] as List).cast<Map<String, dynamic>>()) {
      final b = breakdownOf(EstimateInputs(v['age'] as int, v['coverageAmount'] as int, v['termYears'] as int), rate);
      final e = v['expectedBreakdown'] as Map<String, dynamic>;
      expect([b.base, b.ageAdjustment, b.termAdjustment, b.monthlyPremium], [e['base'], e['ageAdjustment'], e['termAdjustment'], e['monthlyPremium']]);
    }
  });

  testWidgets("live premium uses the Admin's current rate", (tester) async {
    const rate = PremiumRate(baseRate: 0.75, ageFactorPerYear: 0.03, ageFreeUntil: 30, termFactorPerYear: 0.015, formulaVersion: 'v2');
    await pump(tester, api: FakeEstimateApi(null, rate));
    await tester.enterText(find.byKey(const Key('coverage')), '2000000');
    await tester.pump();
    expect(tester.widget<Text>(find.byKey(const Key('premium'))).data, '₱1,725.00');
  });

  testWidgets('premium updates as the client types; range messages', (tester) async {
    await pump(tester);
    await tester.enterText(find.byKey(const Key('coverage')), '2000000');
    await tester.pump();
    expect(tester.widget<Text>(find.byKey(const Key('premium'))).data, '₱1,818.88');
    expect(find.textContaining(RegExp('discount', caseSensitive: false)), findsNothing);
    await tester.enterText(find.byKey(const Key('age')), '70');
    await tester.pump();
    expect(find.text('Age must be 18 to 65'), findsOneWidget);
    expect(find.byKey(const Key('premium')), findsNothing);
  });

  testWidgets('Send is disabled while waiting; Save still works', (tester) async {
    final api = await pump(tester, waiting: true);
    expect(tester.widget<FilledButton>(find.byKey(const Key('send'))).onPressed, isNull);
    expect(find.textContaining("You're waiting for an agent"), findsOneWidget);
    await tester.tap(find.text('Save draft'));
    await tester.pumpAndSettle();
    expect(api.calls, ['create 30/1000000/20']);
  });

  // Guards the bug where sending with the server down said only "Something went wrong".
  testWidgets('no answer from the server says to check the connection', (tester) async {
    await pump(tester, api: _OfflineEstimateApi());
    await tester.tap(find.byKey(const Key('send')));
    await tester.pumpAndSettle();
    expect(find.text("Couldn't reach the server. Check your connection and try again."), findsOneWidget);
  });

  testWidgets('send saves first, then sends; a sent estimate is read-only', (tester) async {
    final api = await pump(tester);
    await tester.enterText(find.byKey(const Key('coverage')), '2000000');
    await tester.pump();
    await tester.tap(find.byKey(const Key('send')));
    await tester.pumpAndSettle();
    expect(api.calls, ['create 30/2000000/20', 'send e1']);
    expect(find.textContaining('Sent to your agent.'), findsOneWidget);
    expect(find.byKey(const Key('send')), findsNothing);
  });

  testWidgets('reopening a Changes requested estimate shows the note and saves edits', (tester) async {
    final api = await pump(tester, api: FakeEstimateApi([
      const EstimateItem(id: 'e7', age: 30, coverageAmount: 2000000, termYears: 20, monthlyPremium: '1818.88', status: 'ChangesRequested', reviewNote: 'Please confirm your age.'),
    ]));
    expect(find.text('Changes requested'), findsOneWidget);
    await tester.tap(find.byKey(const Key('estimate-e7')));
    await tester.pumpAndSettle();
    expect(find.text('Your agent asked for changes: Please confirm your age.'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('age')), '31');
    await tester.pump();
    await tester.tap(find.text('Save changes'));
    await tester.pumpAndSettle();
    expect(api.calls, ['update e7']);
  });
}

class _OfflineEstimateApi extends FakeEstimateApi {
  @override
  Future<EstimateItem> create(EstimateInputs i) async => throw Exception('connection refused');
}
