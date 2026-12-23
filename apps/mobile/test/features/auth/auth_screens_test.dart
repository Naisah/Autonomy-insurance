// T083: same checks as web login and register (generic error, countdown on block, weak
// password hint) plus success and response mapping.
import 'package:dart_shared/dart_shared.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/auth_api.dart';
import 'package:mobile/features/auth/register_screen.dart';
import 'package:mobile/features/auth/sign_in_screen.dart';
import 'package:mobile/shared/session.dart';

class FakeApi implements AuthApi {
  FakeApi(this.loginResult, [this.registerResult = const AuthUnavailable()]);
  final AuthOutcome loginResult;
  final AuthOutcome registerResult;
  int registerCalls = 0;

  @override
  Future<AuthOutcome> login(String email, String password) async => loginResult;

  @override
  Future<AuthOutcome> register(String fullName, String email, String password) async {
    registerCalls++;
    return registerResult;
  }
}

class NoGateway implements AuthGateway {
  @override
  Future<void> logout(String accessToken) async {}
  @override
  Future<SessionUser> me(String accessToken) => throw const UnauthorizedException();
  @override
  Future<AuthTokens?> refresh(String refreshToken) async => null;
}

SessionController newSession() => SessionController(storage: MemoryTokenStorage(), gateway: NoGateway());

final okResult = AuthOk(
  AuthTokens(accessToken: 'a', refreshToken: 'r', accessExpiresAt: DateTime.now().add(const Duration(minutes: 15))),
  const SessionUser(id: 'u', fullName: 'Ana', role: AppRole.client, agentWaiting: true),
);

Future<void> signIn(WidgetTester tester, AuthApi api, [SessionController? session]) async {
  await tester.pumpWidget(MaterialApp(home: SignInScreen(session: session ?? newSession(), api: api)));
  await tester.enterText(find.widgetWithText(TextField, 'Email'), 'ana@example.com');
  await tester.enterText(find.widgetWithText(TextField, 'Password'), 'wrong');
  await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
  await tester.pump();
}

Future<void> fillRegister(WidgetTester tester, {String password = 'Passw0rdOk', bool terms = true}) async {
  await tester.enterText(find.widgetWithText(TextField, 'Full name'), 'Ana Reyes');
  await tester.enterText(find.widgetWithText(TextField, 'Email'), 'ana@example.com');
  await tester.enterText(find.widgetWithText(TextField, 'Password'), password);
  if (terms) await tester.tap(find.byType(Checkbox));
  await tester.tap(find.widgetWithText(FilledButton, 'Create account'));
  await tester.pump();
}

void main() {
  // Guards the bug where "New to Autonomy Insurance? Create account" ran 17 px past the edge of a
  // 360 dp phone. Flutter fails the test on any overflow.
  testWidgets('sign-in and register fit a 360 dp phone with large text', (tester) async {
    tester.view.physicalSize = const Size(720, 1280);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    for (final screen in <Widget>[
      SignInScreen(session: newSession(), api: FakeApi(const AuthBadCredentials())),
      RegisterScreen(session: newSession(), api: FakeApi(const AuthBadCredentials())),
    ]) {
      await tester.pumpWidget(MaterialApp(
        home: MediaQuery(data: const MediaQueryData(size: Size(360, 640), textScaler: TextScaler.linear(1.3)), child: screen),
      ));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    }
  });

  testWidgets('wrong credentials show the generic message', (tester) async {
    await signIn(tester, FakeApi(const AuthBadCredentials()));
    expect(find.text('Email or password is incorrect'), findsOneWidget);
  });

  testWidgets('a blocked account shows a countdown that ticks down', (tester) async {
    await signIn(tester, FakeApi(const AuthBlocked(125)));
    expect(find.textContaining('Try again in 2:05'), findsWidgets);
    await tester.pump(const Duration(seconds: 1));
    expect(find.textContaining('Try again in 2:04'), findsWidgets);
    final button = tester.widget<FilledButton>(find.byType(FilledButton));
    expect(button.onPressed, isNull);
    await tester.pumpWidget(const SizedBox()); // dispose the timer
  });

  testWidgets('a server failure shows the error state', (tester) async {
    await signIn(tester, FakeApi(const AuthUnavailable()));
    expect(find.text('Something went wrong'), findsOneWidget);
  });

  testWidgets('a successful sign-in stores the session', (tester) async {
    final session = newSession();
    await signIn(tester, FakeApi(okResult), session);
    expect(session.status, SessionStatus.signedIn);
    expect((await session.storage.read())?.refreshToken, 'r');
  });

  testWidgets('a weak password shows the hint as an error and sends nothing', (tester) async {
    final api = FakeApi(const AuthUnavailable(), okResult);
    await tester.pumpWidget(MaterialApp(home: RegisterScreen(session: newSession(), api: api)));
    await fillRegister(tester, password: 'short');
    final field = tester.widget<TextField>(find.widgetWithText(TextField, 'Password'));
    expect(field.decoration?.errorText, 'Use at least 8 characters with a letter and a number');
    expect(api.registerCalls, 0);
  });

  testWidgets('the terms checkbox is required', (tester) async {
    final api = FakeApi(const AuthUnavailable(), okResult);
    await tester.pumpWidget(MaterialApp(home: RegisterScreen(session: newSession(), api: api)));
    await fillRegister(tester, terms: false);
    expect(find.text('You must agree to the terms'), findsOneWidget);
    expect(api.registerCalls, 0);
  });

  testWidgets('a taken email shows an inline message, and success signs in', (tester) async {
    await tester.pumpWidget(MaterialApp(
      home: RegisterScreen(session: newSession(), api: FakeApi(const AuthUnavailable(), const AuthInvalid({'email': 'An account with this email already exists'}))),
    ));
    await fillRegister(tester);
    await tester.pump();
    expect(find.text('An account with this email already exists'), findsOneWidget);

    final session = newSession();
    await tester.pumpWidget(MaterialApp(home: RegisterScreen(key: const ValueKey('second'), session: session, api: FakeApi(const AuthUnavailable(), okResult))));
    await fillRegister(tester);
    await tester.pumpAndSettle();
    expect(session.status, SessionStatus.signedIn);
    expect(session.user?.agentWaiting, isTrue);
  });

  test('responses map to outcomes', () {
    expect(outcomeFor(401, {'error': {'code': 'UNAUTHORIZED'}}), isA<AuthBadCredentials>());
    expect((outcomeFor(429, {'error': {'code': 'ACCOUNT_BLOCKED', 'retryAfterSeconds': 42}}) as AuthBlocked).retryAfterSeconds, 42);
    expect((outcomeFor(409, {'error': {'code': 'CONFLICT'}}) as AuthInvalid).fields['email'], isNotNull);
    expect((outcomeFor(400, {'error': {'fields': {'password': 'weak'}}}) as AuthInvalid).fields, {'password': 'weak'});
    final ok = outcomeFor(201, {
      'accessToken': 'a',
      'refreshToken': 'r',
      'expiresInSeconds': 900,
      'user': {'id': 'u', 'fullName': 'Ana', 'role': 'Client', 'agentStatus': 'Assigned'},
    });
    expect(ok, isA<AuthOk>());
    expect(outcomeFor(500, null), isA<AuthUnavailable>());
  });
}
