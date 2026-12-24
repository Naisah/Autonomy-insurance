import 'package:dart_shared/links.dart';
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

  group('SsoRequest from the Rewards app link', () {
    final challenge = 'A' * 43;

    test('accepts a valid challenge with the Rewards callback', () {
      final req = SsoRequest.parse(Uri.parse('$mainAuthorize?challenge=$challenge&redirect=$rewardsCallback'));
      expect(req?.challenge, challenge);
      expect(req!.reply({'code': 'c1'}).toString(), '$rewardsCallback?code=c1');
    });

    test('refuses another redirect, a short challenge, or another link', () {
      expect(SsoRequest.parse(Uri.parse('$mainAuthorize?challenge=$challenge&redirect=evil://steal')), isNull);
      expect(SsoRequest.parse(Uri.parse('$mainAuthorize?challenge=short&redirect=$rewardsCallback')), isNull);
      expect(SsoRequest.parse(Uri.parse('autonomy://other?challenge=$challenge&redirect=$rewardsCallback')), isNull);
    });
  });

  testWidgets('a staff account can send the client-only answer back', (tester) async {
    var told = false;
    const agent = SessionUser(id: 'a1', fullName: 'Maya Santos', role: AppRole.agent);
    await tester.pumpWidget(MaterialApp(
      home: SsoConfirmScreen(user: agent, codeChallenge: 'x', api: _FakeSsoApi(), onAuthorized: (_) {}, onClientOnly: () => told = true),
    ));
    await tester.tap(find.text('Back to Rewards'));
    expect(told, isTrue);
  });
}
