import 'package:mobile/features/claims/claims_api.dart';
import 'package:flutter_test/flutter_test.dart';

// Spec 02 D3: the claim timeline carries who made each change, when, and the note.
void main() {
  test('ClaimSummary reads who, when and note from each timeline entry', () {
    final c = ClaimSummary.fromJson({
      'id': 'c1',
      'claimNumber': 'CLM-1042',
      'policyNumber': 'INS-4829',
      'claimType': 'Disability',
      'amountRequested': '1000.00',
      'description': 'x',
      'status': 'NeedsInfo',
      'timeline': [
        {'toStatus': 'Submitted', 'note': null, 'actor': {'id': 'u1', 'fullName': 'Elena Rostova'}, 'createdAt': '2026-12-01T00:00:00Z'},
        {'toStatus': 'NeedsInfo', 'note': 'Add the bill', 'actor': null, 'createdAt': '2026-12-02T00:00:00Z'},
      ],
    });
    expect(c.timeline.first.actor, 'Elena Rostova');
    expect(c.timeline.last.actor, isNull);
    expect(c.timeline.last.note, 'Add the bill');
    expect(c.timeline.last.createdAt, '2026-12-02T00:00:00Z');
  });
}
