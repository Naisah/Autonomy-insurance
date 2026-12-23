import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/words.dart';
import 'package:mobile/features/biometric/biometric_lock.dart';
import 'package:mobile/features/claims/claims_api.dart';
import 'package:mobile/features/claims/claims_screen.dart';
import 'package:mobile/features/profile/profile_screen.dart';

class _FakeBio implements BiometricChecker {
  bool result = true;
  @override
  Future<bool> isSupported() async => true;
  @override
  Future<bool> authenticate(String reason) async => result;
}

class _FakeClaimsApi implements ClaimsApi {
  _FakeClaimsApi({this.owned = const [(id: 'p1', policyNumber: 'POL-1001')], this.refuse});
  final List<ClaimPolicy> owned;
  final String? refuse;
  final filed = <({String policyId, double amount, String description})>[];
  final eventDates = <String>[];

  @override
  Future<List<ClaimPolicy>> policies() async => owned;
  @override
  Future<List<ClaimSummary>> list() async => const [
        ClaimSummary(
          id: 'c1',
          claimNumber: 'CLM-1001',
          policyNumber: 'POL-1001',
          claimType: 'CriticalIllness',
          amountRequested: '10000.00',
          description: 'Hospital stay',
          status: 'NeedsInfo',
          payoutDueDate: '2026-12-15',
          reasonLabel: 'Based on your Rewards activity',
          timeline: [
            (toStatus: 'NeedsInfo', note: 'Please add the hospital bill', actor: 'Maya Santos', createdAt: '2026-12-01T01:05:00Z'),
          ],
        ),
      ];
  @override
  Future<ClaimSummary> fileAndSubmit({required String policyId, required String claimType, required String eventDate, required double amountRequested, required String description}) async {
    if (refuse != null) throw ClaimRefused(refuse!);
    filed.add((policyId: policyId, amount: amountRequested, description: description));
    eventDates.add(eventDate);
    return ClaimSummary(
      id: 'c2',
      claimNumber: 'CLM-1002',
      policyNumber: 'POL-1001',
      claimType: claimType,
      amountRequested: '$amountRequested',
      description: description,
      status: 'Submitted',
    );
  }
  @override
  Future<ClaimSummary> reply(String id, String note) async => ClaimSummary(
        id: id,
        claimNumber: 'CLM-1001',
        policyNumber: 'POL-1001',
        claimType: 'CriticalIllness',
        amountRequested: '10000.00',
        description: 'Hospital stay',
        status: 'UnderReview',
      );
}

class _FakePrefsApi implements PreferencesApi {
  int saved = 0;
  @override
  Future<({bool chatMessages, bool estimateUpdates, bool claimUpdates})> get() async =>
      (chatMessages: true, estimateUpdates: true, claimUpdates: true);
  @override
  Future<void> save({required bool chatMessages, required bool estimateUpdates, required bool claimUpdates}) async {
    saved++;
  }
}

void main() {
  testWidgets('T082: biometric unlocks valid session; expired session requires password', (tester) async {
    final bio = _FakeBio();
    var fallbackCalled = false;

    await tester.pumpWidget(MaterialApp(
      home: BiometricGate(
        checker: bio,
        hasValidSession: false,
        onPasswordFallback: () => fallbackCalled = true,
        child: const Text('Unlocked'),
      ),
    ));
    expect(find.text('Session expired'), findsOneWidget);
    await tester.tap(find.text('Use password'));
    expect(fallbackCalled, isTrue);

    await tester.pumpWidget(MaterialApp(
      home: BiometricGate(
        checker: bio,
        hasValidSession: true,
        onPasswordFallback: () {},
        child: const Text('Unlocked'),
      ),
    ));
    await tester.tap(find.byKey(const Key('biometric-unlock')));
    await tester.pumpAndSettle();
    expect(find.text('Unlocked'), findsOneWidget);
  });

  testWidgets('T088: claims list, payout date, and NeedsInfo reply', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(api: _FakeClaimsApi()))));
    await tester.pumpAndSettle();
    await tester.tap(find.text('CLM-1001 · Critical illness'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Payout due: Dec 15, 2026'), findsOneWidget);
    expect(find.text('Simulated for this course demo. No money moves.'), findsOneWidget);
    // Spec 02 D2 and D3: the timeline shows who, when and what the agent asked for.
    expect(find.textContaining(RegExp(r'^Needs info by Maya Santos · Dec \d+, 2026, \d+:05 (AM|PM)$')), findsOneWidget);
    expect(find.text('Please add the hospital bill'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('claim-reply-input')), 'Attached receipt');
    await tester.tap(find.byKey(const Key('claim-reply-send')));
    await tester.pumpAndSettle();
    expect(find.text('CLM-1001 (Under review)'), findsOneWidget);
  });

  testWidgets('T089: profile saves preferences and toggles device-only biometric', (tester) async {
    final prefs = _FakePrefsApi();
    bool? bioVal;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: ProfileScreen(api: prefs, onBiometricChanged: (v) => bioVal = v, onOpenRewards: () {}),
      ),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('biometric-toggle')));
    await tester.tap(find.text('Save preferences'));
    await tester.pumpAndSettle();
    expect(bioVal, isTrue);
    expect(prefs.saved, 1);
    expect(find.text('Preferences saved'), findsOneWidget);
  });

  testWidgets('file a claim: pick the policy, a bad amount and no description are named', (tester) async {
    final api = _FakeClaimsApi();
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(api: api))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('file-claim-btn')));
    await tester.pumpAndSettle();
    expect(find.text('POL-1001'), findsOneWidget);
    expect(find.text('Policy ID'), findsNothing);

    await tester.enterText(find.byKey(const Key('claim-amount')), '-5');
    await tester.tap(find.byKey(const Key('claim-submit')));
    await tester.pumpAndSettle();
    expect(find.text('Enter an amount above ₱0'), findsOneWidget);
    expect(find.text('Describe what happened'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('claim-amount')), '25000');
    await tester.enterText(find.byKey(const Key('claim-description')), 'Hospital stay');
    // The event date is the client's to pick (spec 02 D1); it was always today before.
    await tester.tap(find.byKey(const Key('claim-event-date')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('1').first);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    final now = DateTime.now();
    final first = '${now.year}-${now.month.toString().padLeft(2, '0')}-01';
    await tester.tap(find.byKey(const Key('claim-submit')));
    await tester.pumpAndSettle();
    expect(api.filed.single, (policyId: 'p1', amount: 25000.0, description: 'Hospital stay'));
    expect(api.eventDates.single, first);
    expect(find.text('Claim CLM-1002 submitted.'), findsOneWidget);
  });

  testWidgets('file a claim: no policy explains why, and a refusal shows the reason', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(api: _FakeClaimsApi(owned: const [])))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('file-claim-btn')));
    await tester.pumpAndSettle();
    expect(find.textContaining('You need a policy before you can file a claim'), findsOneWidget);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();

    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(api: _FakeClaimsApi(refuse: 'Amount is above the coverage')))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('file-claim-btn')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('claim-description')), 'Hospital stay');
    await tester.tap(find.byKey(const Key('claim-submit')));
    await tester.pumpAndSettle();
    expect(find.text('Amount is above the coverage'), findsOneWidget);
  });

  test('server codes read as words', () {
    expect(words('CriticalIllness'), 'Critical illness');
    expect(words('NeedsInfo'), 'Needs info');
    expect(words('Paid'), 'Paid');
  });
}
