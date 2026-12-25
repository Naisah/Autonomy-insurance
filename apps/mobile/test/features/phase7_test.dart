import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/words.dart';
import 'package:mobile/features/biometric/biometric_lock.dart';
import 'package:mobile/features/chat-attachments/attachments.dart' show FileSource, PickedFile;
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

/// Policies arrive after half a second, as on a slow connection.
class _SlowPoliciesApi extends _FakeClaimsApi {
  @override
  Future<List<ClaimPolicy>> policies() => Future.delayed(const Duration(milliseconds: 500), () => owned);
}

class _FakeClaimsApi implements ClaimsApi {
  _FakeClaimsApi({this.owned = const [(id: 'p1', policyNumber: 'POL-1001', status: 'Active', startDate: '2026-01-01')], this.refuse, this.drafts = const []});
  final List<ClaimPolicy> owned;
  final List<ClaimSummary> drafts;
  final String? refuse;
  final filed = <({String policyId, double amount, String description})>[];
  final eventDates = <String>[];
  final saves = <({String? id, List<ClaimDoc> docs})>[];
  final submitted = <String>[];
  final replies = <String>[];
  String? refuseReply;
  int offlineSubmits = 0;

  @override
  Future<List<ClaimPolicy>> policies() async => owned;
  @override
  Future<List<ClaimSummary>> list() async => [
        ...drafts,
        ClaimSummary(
          id: 'c1',
          claimNumber: 'CLM-1001',
          policyNumber: 'POL-1001',
          claimType: 'CriticalIllness',
          amountRequested: '10000.00',
          description: 'Hospital stay',
          status: replies.isEmpty ? 'NeedsInfo' : 'UnderReview',
          payoutDueDate: '2026-12-15',
          reasonLabel: 'Based on your Rewards activity',
          timeline: [
            (toStatus: 'NeedsInfo', note: 'Please add the hospital bill', actor: 'Maya Santos', createdAt: '2026-12-01T01:05:00Z'),
          ],
        ),
      ];
  @override
  Future<ClaimSummary> saveDraft({
    String? id,
    required String policyId,
    required String claimType,
    required String eventDate,
    required double amountRequested,
    required String description,
    List<ClaimDoc> docs = const [],
  }) async {
    if (refuse != null) throw ClaimRefused(refuse!);
    filed.add((policyId: policyId, amount: amountRequested, description: description));
    eventDates.add(eventDate);
    saves.add((id: id, docs: List.of(docs)));
    return ClaimSummary(
      id: id ?? 'c2',
      policyId: policyId,
      policyNumber: 'POL-1001',
      claimType: claimType,
      eventDate: eventDate,
      amountRequested: amountRequested.toStringAsFixed(2),
      description: description,
      status: 'Draft',
      documents: [for (final d in docs) (id: d.id ?? 'd-${d.fileName}', fileName: d.fileName, fileSizeBytes: d.fileSizeBytes, mimeType: d.mimeType)],
    );
  }

  @override
  Future<ClaimSummary> submit(String id) async {
    if (offlineSubmits > 0) {
      offlineSubmits--;
      throw Exception('connection lost');
    }
    submitted.add(id);
    return ClaimSummary(id: id, claimNumber: 'CLM-1002', policyNumber: 'POL-1001', claimType: 'Disability', amountRequested: '25000.00', description: 'Hospital stay', status: 'Submitted');
  }

  @override
  Future<ClaimSummary> reply(String id, String note) async {
    await Future<void>.delayed(const Duration(milliseconds: 100));
    if (refuseReply != null) throw ClaimRefused(refuseReply!);
    replies.add(note);
    return ClaimSummary(
        id: id,
        claimNumber: 'CLM-1001',
        policyNumber: 'POL-1001',
        claimType: 'CriticalIllness',
        amountRequested: '10000.00',
        description: 'Hospital stay',
        status: 'UnderReview',
      );
  }
}

class _FakeFiles implements FileSource {
  _FakeFiles(this.queue);
  final List<PickedFile> queue;
  @override
  Future<PickedFile?> pick({required bool photo}) async => queue.isEmpty ? null : queue.removeAt(0);
}

class _FakePrefsApi implements PreferencesApi {
  int saved = 0;
  bool down = false;
  bool loadDown = false;
  @override
  Future<({bool chatMessages, bool estimateUpdates, bool claimUpdates})> get() async {
    if (loadDown) throw Exception('offline');
    return (chatMessages: false, estimateUpdates: true, claimUpdates: true);
  }
  @override
  Future<void> save({required bool chatMessages, required bool estimateUpdates, required bool claimUpdates}) async {
    if (down) throw Exception('offline');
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
    final api = _FakeClaimsApi();
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(api: api))));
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
    await tester.pump(const Duration(milliseconds: 20));
    // A second tap while the first is on its way sends nothing more.
    await tester.tap(find.byKey(const Key('claim-reply-send')));
    await tester.pumpAndSettle();
    expect(find.text('CLM-1001 (Under review)'), findsOneWidget);
    expect(api.replies, ['Attached receipt']);
  });

  // Guards a reply failure being an uncaught error: the client saw nothing and the text stayed.
  testWidgets('a refused reply shows the reason and keeps the text', (tester) async {
    final api = _FakeClaimsApi()..refuseReply = 'Claim is not awaiting information';
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(api: api))));
    await tester.pumpAndSettle();
    await tester.tap(find.text('CLM-1001 · Critical illness'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('claim-reply-input')), 'Attached receipt');
    await tester.tap(find.byKey(const Key('claim-reply-send')));
    await tester.pumpAndSettle();
    expect(find.text('Claim is not awaiting information'), findsOneWidget);
    expect(find.text('Attached receipt'), findsOneWidget);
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

    // A failed save says so, instead of an uncaught error.
    prefs.down = true;
    await tester.tap(find.text('Save preferences'));
    await tester.pumpAndSettle();
    expect(find.text("Couldn't save your preferences. Try again."), findsOneWidget);
  });

  testWidgets('profile: shows the name; a failed load offers Try again instead of default switches', (tester) async {
    final prefs = _FakePrefsApi()..loadDown = true;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ProfileScreen(api: prefs, name: 'Elena Rostova'))));
    await tester.pumpAndSettle();
    expect(find.text('Elena Rostova'), findsOneWidget);
    expect(find.text("Couldn't load your notification preferences."), findsOneWidget);
    expect(find.text('Save preferences'), findsNothing);
    expect(find.text('Chat messages'), findsNothing);

    prefs.loadDown = false;
    await tester.tap(find.byKey(const Key('prefs-retry')));
    await tester.pumpAndSettle();
    final chat = tester.widget<SwitchListTile>(find.widgetWithText(SwitchListTile, 'Chat messages'));
    expect(chat.value, isFalse);
    expect(find.text('Save preferences'), findsOneWidget);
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
    await tester.tap(find.byKey(const Key('claim-review')));
    await tester.pumpAndSettle();
    expect(find.text('Enter an amount above ₱0'), findsOneWidget);
    expect(find.text('Describe what happened'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('claim-amount')), '25000');
    await tester.enterText(find.byKey(const Key('claim-description')), 'Hospital stay');
    // The event date is the client's to pick (spec 02 D1); it was always today before.
    await tester.ensureVisible(find.byKey(const Key('claim-event-date')));
    await tester.tap(find.byKey(const Key('claim-event-date')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('1').first);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    final now = DateTime.now();
    final first = '${now.year}-${now.month.toString().padLeft(2, '0')}-01';
    await tester.tap(find.byKey(const Key('claim-review')));
    await tester.pumpAndSettle();
    // Spec 02 D1: a review step before Submit.
    expect(find.text('4. Review your claim'), findsOneWidget);
    expect(find.text('₱25,000.00'), findsOneWidget);
    expect(find.text('None'), findsOneWidget);
    await tester.tap(find.byKey(const Key('claim-submit')));
    await tester.pumpAndSettle();
    expect(api.submitted, ['c2']);
    expect(api.filed.single, (policyId: 'p1', amount: 25000.0, description: 'Hospital stay'));
    expect(api.eventDates.single, first);
    expect(find.text('Claim CLM-1002 submitted.'), findsOneWidget);
  });

  // BUG-2026-12-25-1: the date picker starts at the policy start and says so.
  testWidgets('file a claim: the event date picker says when cover started', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(api: _FakeClaimsApi()))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('file-claim-btn')));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('Event date:'));
    await tester.pumpAndSettle();
    expect(find.text('When did it happen? Covered from Jan 1, 2026'), findsOneWidget);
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
    await tester.enterText(find.byKey(const Key('claim-amount')), '9000000');
    await tester.enterText(find.byKey(const Key('claim-description')), 'Hospital stay');
    await tester.tap(find.byKey(const Key('claim-review')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('claim-submit')));
    await tester.pumpAndSettle();
    // The form opens again with the entries, so the message shows on both screens.
    expect(find.text('Amount is above the coverage'), findsWidgets);
    expect(find.text('9000000'), findsOneWidget);
  });

  testWidgets('save a draft with documents, then continue it: only new documents are sent', (tester) async {
    tester.view.physicalSize = const Size(800, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final api = _FakeClaimsApi();
    final files = _FakeFiles([
      const PickedFile(name: 'bill.pdf', size: 2048),
      const PickedFile(name: 'notes.txt', size: 10),
      const PickedFile(name: 'scan.png', size: 6 * 1024 * 1024),
      const PickedFile(name: 'photo.jpg', size: 4096),
    ]);
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(api: api, files: files))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('file-claim-btn')));
    await tester.pumpAndSettle();
    for (final s in ['1. Policy', '2. Details', '3. Documents (optional)']) {
      expect(find.text(s), findsOneWidget);
    }
    await tester.enterText(find.byKey(const Key('claim-amount')), '25000');
    await tester.enterText(find.byKey(const Key('claim-description')), 'Hospital stay');
    final add = find.byKey(const Key('claim-add-document'));
    await tester.ensureVisible(add);
    await tester.tap(add);
    await tester.pumpAndSettle();
    expect(find.text('bill.pdf'), findsOneWidget);
    await tester.tap(add);
    await tester.pumpAndSettle();
    expect(find.text('notes.txt: only JPEG, PNG or PDF files up to 5 MB.'), findsOneWidget);
    await tester.tap(add);
    await tester.pumpAndSettle();
    expect(find.text('scan.png: only JPEG, PNG or PDF files up to 5 MB.'), findsOneWidget);
    await tester.tap(find.byKey(const Key('claim-save-draft')));
    await tester.pumpAndSettle();
    expect(api.saves.single.id, isNull);
    expect(api.saves.single.docs.map((d) => (d.fileName, d.fileSizeBytes, d.mimeType)), [('bill.pdf', 2048, 'application/pdf')]);
    expect(api.submitted, isEmpty);
    expect(find.text('Draft saved. Tap it in the list to continue.'), findsOneWidget);
    expect(find.text('Documents: bill.pdf (2 KB)'), findsOneWidget);

    await tester.tap(find.byKey(const Key('claim-continue')));
    await tester.pumpAndSettle();
    expect(find.text('Continue your draft'), findsOneWidget);
    expect(find.text('25000'), findsOneWidget);
    // The recorded document cannot be removed.
    expect(find.byTooltip('Remove bill.pdf'), findsNothing);
    await tester.ensureVisible(add);
    await tester.tap(add);
    await tester.pumpAndSettle();
    expect(find.byTooltip('Remove photo.jpg'), findsOneWidget);
    await tester.tap(find.byKey(const Key('claim-review')));
    await tester.pumpAndSettle();
    expect(find.text('bill.pdf (2 KB), photo.jpg (4 KB)'), findsOneWidget);
    await tester.tap(find.byKey(const Key('claim-submit')));
    await tester.pumpAndSettle();
    expect(api.saves.last.id, 'c2');
    expect(api.saves.last.docs.where((d) => d.id == null).map((d) => d.fileName), ['photo.jpg']);
    expect(api.submitted, ['c2']);
  });

  testWidgets('a new claim offers active policies only; a draft on a lapsed policy cannot be submitted', (tester) async {
    tester.view.physicalSize = const Size(800, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    const lapsed = (id: 'p0', policyNumber: 'POL-0999', status: 'Lapsed', startDate: '2026-01-01');
    const active = (id: 'p1', policyNumber: 'POL-1001', status: 'Active', startDate: '2026-01-01');
    // Only a lapsed policy: the client is told they need one, as with none.
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(api: _FakeClaimsApi(owned: const [lapsed])))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('file-claim-btn')));
    await tester.pumpAndSettle();
    expect(find.textContaining('You need a policy before you can file a claim'), findsOneWidget);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();

    final api = _FakeClaimsApi(
      owned: const [lapsed, active],
      drafts: const [
        ClaimSummary(id: 'd1', policyId: 'p0', policyNumber: 'POL-0999', claimType: 'Disability', amountRequested: '500.00', description: 'Old draft', status: 'Draft', eventDate: '2026-11-02'),
      ],
    );
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(key: const Key('second'), api: api))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('file-claim-btn')));
    await tester.pumpAndSettle();
    expect(find.text('POL-1001'), findsOneWidget);
    expect(find.text('POL-0999'), findsNothing);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Draft · Disability'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('claim-continue')));
    await tester.pumpAndSettle();
    expect(find.text('POL-0999'), findsOneWidget);
    await tester.tap(find.byKey(const Key('claim-review')));
    await tester.pumpAndSettle();
    expect(find.textContaining('no longer active'), findsOneWidget);
    expect(tester.widget<FilledButton>(find.byKey(const Key('claim-submit'))).onPressed, isNull);
  });

  test('server codes read as words', () {
    expect(words('CriticalIllness'), 'Critical illness');
    expect(words('NeedsInfo'), 'Needs info');
    expect(words('Paid'), 'Paid');
  });

  // Guards a double tap on "File a claim": each tap loaded the policies and opened its own form, so
  // a second form stayed open under the first and could file the same claim again.
  testWidgets('file a claim: a double tap opens one form', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(api: _SlowPoliciesApi()))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('file-claim-btn')));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.byKey(const Key('file-claim-btn')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('claim-amount')), findsOneWidget);
  });

  // Guards a dropped connection during Submit losing the claim: the form closed for good. Now it
  // opens again with what was typed, and the retry submits the draft that was already saved.
  testWidgets('file a claim: a failed submit opens the form again with the entries', (tester) async {
    final api = _FakeClaimsApi()..offlineSubmits = 1;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(api: api))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('file-claim-btn')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('claim-amount')), '2500.50');
    await tester.enterText(find.byKey(const Key('claim-description')), 'Hospital stay');
    await tester.tap(find.byKey(const Key('claim-review')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('claim-submit')));
    await tester.pumpAndSettle();
    expect(find.text('Could not file the claim. Check your connection and try again.'), findsWidgets);
    expect(find.text('2500.50'), findsOneWidget);
    expect(find.text('Hospital stay'), findsOneWidget);

    await tester.tap(find.byKey(const Key('claim-review')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('claim-submit')));
    await tester.pumpAndSettle();
    expect(api.submitted, ['c2']);
    expect(api.saves.map((s) => s.id), [null, 'c2']); // the retry continues the saved draft
    expect(find.byKey(const Key('claim-amount')), findsNothing);
  });

  // Guards the phone's back button closing the form at once, losing what was typed, and closing the
  // whole form from the review step.
  testWidgets('file a claim: back goes from review to the fields, and asks before discarding', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ClaimsScreen(api: _FakeClaimsApi()))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('file-claim-btn')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('claim-amount')), '2500');
    await tester.enterText(find.byKey(const Key('claim-description')), 'Hospital stay');
    await tester.tap(find.byKey(const Key('claim-review')));
    await tester.pumpAndSettle();
    expect(find.text('4. Review your claim'), findsOneWidget);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('2500'), findsOneWidget);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('Discard this claim?'), findsOneWidget);
    await tester.tap(find.byKey(const Key('claim-keep-editing')));
    await tester.pumpAndSettle();
    expect(find.text('Hospital stay'), findsOneWidget);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('claim-discard')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('claim-amount')), findsNothing);
    expect(find.byType(ClaimsScreen), findsOneWidget);
  });
}
