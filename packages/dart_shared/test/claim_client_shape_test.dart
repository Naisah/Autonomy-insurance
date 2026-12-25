import 'package:dart_shared/api/dashboard/models/claim_client.dart';
import 'package:flutter_test/flutter_test.dart';

// The client dashboard now sends open claims (spec 02 F4). This is the shape core-api's
// toClaimClient sends, timeline actor included; the generated model must read it.
void main() {
  test('ClaimClient reads a claim exactly as core-api sends it', () {
    final c = ClaimClient.fromJson({
      'id': '7b0c7f0e-5d7e-4d32-9a65-2f4f9c1f8a11',
      'claimNumber': 'CLM-1042',
      'policyId': '7b0c7f0e-5d7e-4d32-9a65-2f4f9c1f8a12',
      'policyNumber': 'INS-4829',
      'claimType': 'CriticalIllness',
      'eventDate': '2026-12-01',
      'amountRequested': '50000.00',
      'amountApproved': null,
      'description': 'Hospital stay',
      'status': 'NeedsInfo',
      'documents': [
        {'id': '7b0c7f0e-5d7e-4d32-9a65-2f4f9c1f8a13', 'fileName': 'bill.pdf', 'fileSizeBytes': 1200, 'mimeType': 'application/pdf', 'createdAt': '2026-12-01T00:00:00.000Z'},
      ],
      'timeline': [
        {'id': '7b0c7f0e-5d7e-4d32-9a65-2f4f9c1f8a14', 'fromStatus': null, 'toStatus': 'Draft', 'note': null, 'actor': {'id': '7b0c7f0e-5d7e-4d32-9a65-2f4f9c1f8a15', 'fullName': 'Elena Rostova'}, 'createdAt': '2026-12-01T00:00:00.000Z'},
        {'id': '7b0c7f0e-5d7e-4d32-9a65-2f4f9c1f8a16', 'fromStatus': 'UnderReview', 'toStatus': 'NeedsInfo', 'note': 'Add the bill', 'actor': null, 'createdAt': '2026-12-02T00:00:00.000Z'},
      ],
      'payoutDueDate': null,
      'payoutDelayDays': 0,
      'reasonLabel': null,
      'submittedAt': '2026-12-01T00:00:00.000Z',
      'decidedAt': null,
      'createdAt': '2026-12-01T00:00:00.000Z',
    });
    expect(c.claimNumber, 'CLM-1042');
    expect(c.timeline, hasLength(2));
    expect(c.documents.single.fileName, 'bill.pdf');
  });
}
