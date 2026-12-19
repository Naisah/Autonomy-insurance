import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/sso/sso_authorizer.dart';
import 'package:mobile/shared/session.dart';

class _FakeSsoApi implements SsoApi {
  String? lastChallenge;
  @override
  Future<({String code, int expiresInSeconds})> authorize({required String clientId, required String codeChallenge}) async {
    lastChallenge = codeChallenge;
    return (code: 'code-123', expiresInSeconds: 60);
  }
}

void main() {
  testWidgets('authorizes Rewards for a Client and returns the code', (tester) async {
    final api = _FakeSsoApi();
    String? gotCode;
    const client = SessionUser(id: 'c1', fullName: 'Elena Rostova', role: AppRole.client);

    await tester.pumpWidget(MaterialApp(
      home: SsoConfirmScreen(
        user: client,
        codeChallenge: 'challenge-abc',
        api: api,
        onAuthorized: (c) => gotCode = c,
      ),
    ));

    expect(find.text('Open Rewards as Elena Rostova'), findsOneWidget);
    await tester.tap(find.byKey(const Key('sso-continue')));
    await tester.pumpAndSettle();

    expect(api.lastChallenge, 'challenge-abc');
    expect(gotCode, 'code-123');
  });

  testWidgets('non-client role sees Client only screen and cannot authorize', (tester) async {
    final api = _FakeSsoApi();
    const agent = SessionUser(id: 'a1', fullName: 'Maya Santos', role: AppRole.agent);

    await tester.pumpWidget(MaterialApp(
      home: SsoConfirmScreen(
        user: agent,
        codeChallenge: 'challenge-abc',
        api: api,
        onAuthorized: (_) {},
      ),
    ));

    expect(find.text('Client only'), findsOneWidget);
    expect(find.byKey(const Key('sso-continue')), findsNothing);
  });
}
