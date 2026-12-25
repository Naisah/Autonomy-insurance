// Agent claim decisions on the phone: one decision per tap, and a refusal is shown, not lost.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/claims/agent_claims_screen.dart';
import 'package:mobile/features/claims/claims_api.dart';

class _FakeAgentClaims implements AgentClaimsApi {
  String status = 'UnderReview';
  String? refuse;
  bool offline = false;
  final decisions = <String>[];

  AgentClaimRow get _row => AgentClaimRow(
        id: 'c1',
        claimNumber: 'CLM-1042',
        clientName: 'Elena Rostova',
        policyNumber: 'INS-4829',
        claimType: 'Disability',
        amountRequested: '50000.00',
        description: 'Hospital stay',
        status: status,
      );

  @override
  Future<List<AgentClaimRow>> list() async {
    if (offline) throw Exception('no network');
    return [_row];
  }

  @override
  Future<AgentClaimRow> decide(String id, {required String action, double? amountApproved, String? note}) async {
    await Future<void>.delayed(const Duration(milliseconds: 100));
    if (offline) throw Exception('no network');
    if (refuse != null) {
      status = 'Rejected'; // someone else decided it meanwhile
      throw ClaimRefused(refuse!);
    }
    decisions.add(action);
    status = action == 'Approve' ? 'Approved' : status;
    return _row;
  }
}

Future<void> _open(WidgetTester tester, _FakeAgentClaims api) async {
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: AgentClaimsScreen(api: api))));
  await tester.pumpAndSettle();
  await tester.tap(find.text('CLM-1042 · Elena Rostova'));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('a double tap on Approve sends one decision', (tester) async {
    final api = _FakeAgentClaims();
    await _open(tester, api);
    await tester.tap(find.text('Approve'));
    await tester.pump(const Duration(milliseconds: 20));
    await tester.tap(find.text('Approve'), warnIfMissed: false);
    await tester.pumpAndSettle();
    expect(api.decisions, ['Approve']);
    expect(find.text('Mark paid'), findsOneWidget);
  });

  testWidgets('a refused decision shows the reason and where the claim is now', (tester) async {
    final api = _FakeAgentClaims()..refuse = 'This claim changed while you were working on it. Reload to see where it is now.';
    await _open(tester, api);
    await tester.tap(find.text('Approve'));
    await tester.pumpAndSettle();
    expect(find.textContaining('This claim changed while you were working on it'), findsOneWidget);
    expect(find.text('Approve'), findsNothing); // the claim is Rejected now, so no decision buttons
  });

  // Found on the emulator: with the network off, a decision swapped the whole screen for "Could
  // not load claims", hiding the claim, the typed note and the message that it was not saved.
  testWidgets('a decision with no network keeps the claim and the note on screen', (tester) async {
    final api = _FakeAgentClaims();
    await _open(tester, api);
    expect(find.text('Amount requested: ₱50,000.00'), findsOneWidget);
    expect(find.text('Disability · ₱50,000.00 · Under review'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('agent-claim-note')), 'Need the hospital bill');
    api.offline = true;
    await tester.tap(find.text('Request info'));
    await tester.pumpAndSettle();
    expect(find.text('Could not save the decision. Please try again.'), findsOneWidget);
    expect(find.text('Could not load claims.'), findsNothing);
    expect(find.text('Need the hospital bill'), findsOneWidget);
    expect(api.decisions, isEmpty);
  });
}
