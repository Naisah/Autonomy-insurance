import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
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
        ),
      ];
  @override
  Future<ClaimSummary> fileAndSubmit({required String policyId, required String claimType, required String eventDate, required double amountRequested, required String description}) async =>
      throw UnimplementedError();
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
    await tester.tap(find.text('CLM-1001 · CriticalIllness'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Payout due: 2026-12-15'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('claim-reply-input')), 'Attached receipt');
    await tester.tap(find.byKey(const Key('claim-reply-send')));
    await tester.pumpAndSettle();
    expect(find.text('CLM-1001 (UnderReview)'), findsOneWidget);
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
}
