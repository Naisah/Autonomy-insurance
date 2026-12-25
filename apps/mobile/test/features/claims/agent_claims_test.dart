// Agent claim decisions on the phone: one decision per tap, and a refusal is shown, not lost.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/claims/agent_claims_screen.dart';
import 'package:mobile/features/claims/claims_api.dart';

class _FakeAgentClaims implements AgentClaimsApi {
  String status = 'UnderReview';
  String? refuse;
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
  Future<List<AgentClaimRow>> list() async => [_row];

  @override
  Future<AgentClaimRow> decide(String id, {required String action, double? amountApproved, String? note}) async {
    await Future<void>.delayed(const Duration(milliseconds: 100));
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
}
