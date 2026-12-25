import 'dart:async';

import 'package:dart_shared/links.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:rewards/features/auth/pkce.dart';
import 'package:rewards/features/auth/rewards_session.dart';
import 'package:rewards/features/auth/sign_in_screen.dart';
import 'package:rewards/features/home/rewards_home_screen.dart';
import 'package:rewards/features/rewards_api.dart';
import 'package:rewards/features/status/rewards_status_screen.dart';
import 'package:rewards/main.dart';

class _FakeAuthApi implements RewardsAuthApi {
  String role = 'Client';
  bool failMe = false;
  bool failRefresh = false;
  String? lastCode;
  String? lastVerifier;
  Object? loginError;
  int logins = 0;

  @override
  Future<RewardsTokenPair> exchangeSso({required String code, required String codeVerifier}) async {
    lastCode = code;
    lastVerifier = codeVerifier;
    return RewardsTokenPair(
      accessToken: 'acc-1',
      refreshToken: 'ref-1',
      user: RewardsUserInfo(id: 'u1', fullName: 'Elena Rostova', role: role),
    );
  }

  @override
  Future<RewardsTokenPair> login({required String email, required String password}) async {
    logins++;
    if (loginError != null) throw loginError!;
    return RewardsTokenPair(
      accessToken: 'acc-1',
      refreshToken: 'ref-1',
      user: RewardsUserInfo(id: 'u1', fullName: 'Elena Rostova', role: role),
    );
  }

  @override
  Future<({String accessToken, String refreshToken})> refresh(String refreshToken) async {
    if (failRefresh) throw const RewardsUnauthorized();
    return (accessToken: 'acc-2', refreshToken: 'ref-2');
  }

  @override
  Future<RewardsUserInfo> me(String accessToken) async {
    if (failMe) throw const RewardsUnauthorized();
    return RewardsUserInfo(id: 'u1', fullName: 'Elena Rostova', role: role);
  }

  @override
  Future<void> logout(String accessToken) async {}
}

class _FakeLinks implements Links {
  final opened = <Uri>[];
  final controller = StreamController<Uri>.broadcast();
  bool canOpen = true;
  Uri? initial;

  @override
  Future<Uri?> initialLink() async => initial;
  @override
  Stream<Uri> get links => controller.stream;
  @override
  Future<bool> open(Uri uri) async {
    opened.add(uri);
    return canOpen;
  }
}

class _FakeRewardsApi implements RewardsApi {
  StepDay currentToday = const StepDay(day: '2026-12-20', steps: 0, points: 0, source: 'Sensor', locked: false);
  RewardSummary currentSummary = const RewardSummary(
    period: '2026-12',
    points: 0,
    status: 'Bronze',
    nextLevel: 'Silver',
    pointsToNextLevel: 200,
    todayPoints: 0,
    syncStatus: 'Pending',
  );
  RewardEffect currentEffect = const RewardEffect(
    rewardStatus: 'Bronze',
    extensionDays: 0,
    payoutDelayDays: 0,
    applyEffects: true,
    rewardNote: 'Bronze level has no due-date extension or payout delay. Reach Silver (200 points) for 7 extra days.',
  );
  bool lockDay = false;
  bool summaryFails = false;

  @override
  Future<StepDay> today() async => currentToday;

  final savedDays = <String?>[];
  /// The server's today; a save for any earlier day is refused, as after midnight.
  String serverToday = '2026-12-20';

  @override
  Future<StepDay> recordSteps(int steps, {String source = 'Sensor', String? day}) async {
    savedDays.add(day);
    if (lockDay || (day != null && day.compareTo(serverToday) < 0)) throw const LockedDayException();
    final pts = steps >= 12000 ? 30 : steps >= 8000 ? 20 : steps >= 5000 ? 10 : 0;
    currentToday = StepDay(day: '2026-12-20', steps: steps, points: pts, source: source, locked: false);
    currentSummary = RewardSummary(
      period: '2026-12',
      points: pts,
      status: 'Bronze',
      nextLevel: 'Silver',
      pointsToNextLevel: 200 - pts,
      todayPoints: pts,
      syncStatus: 'Synced',
    );
    return currentToday;
  }

  String? weekFrom;
  String? weekTo;
  bool weekFails = false;

  @override
  Future<List<StepDay>> stepDays({required String from, required String to}) async {
    if (weekFails) throw Exception('offline');
    weekFrom = from;
    weekTo = to;
    return [
      for (var i = 14; i <= 19; i++) StepDay(day: '2026-12-$i', steps: i == 16 ? 9000 : 1000, points: i == 16 ? 20 : 0, source: 'Sensor', locked: true),
      currentToday,
    ];
  }

  @override
  Future<RewardSummary> summary() async {
    if (summaryFails) throw Exception('offline');
    return currentSummary;
  }

  @override
  Future<RewardEffect> effect() async => currentEffect;

  @override
  Future<RewardSummary> sampleSteps({String targetLevel = 'Gold'}) async => currentSummary;

  @override
  Future<RewardSummary> closePeriod() async => currentSummary;
}

void main() {
  test('PKCE challenge is valid base64url S256', () {
    final v = generateCodeVerifier();
    final c = codeChallengeS256(v);
    expect(v.length, 64);
    expect(c.length, 43);
    expect(c.contains('='), isFalse);
  });

  testWidgets('T100: non-client sees Client only; parent logout returns to sign-in on resume', (tester) async {
    final auth = _FakeAuthApi()..role = 'Agent';
    final session = RewardsSessionController(auth);
    final api = _FakeRewardsApi();

    await tester.pumpWidget(AutonomyRewardsApp(session: session, api: api));
    await session.completeSso(code: 'c1', codeVerifier: 'v' * 43);
    await tester.pumpAndSettle();
    expect(find.text('Client only'), findsOneWidget);

    auth.role = 'Client';
    await session.completeSso(code: 'c2', codeVerifier: 'v' * 43);
    await tester.pumpAndSettle();
    expect(find.text('0 steps'), findsOneWidget);

    auth.failMe = true;
    auth.failRefresh = true;
    await session.checkOnResume();
    await tester.pumpAndSettle();
    expect(find.text('Sign in'), findsOneWidget);
  });

  // Found on the emulator: back on the Status tab closed the app.
  testWidgets('back on Status goes to Home', (tester) async {
    final session = RewardsSessionController(_FakeAuthApi()..role = 'Client');
    await tester.pumpWidget(AutonomyRewardsApp(session: session, api: _FakeRewardsApi()));
    await session.completeSso(code: 'c1', codeVerifier: 'v' * 43);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Status'));
    await tester.pumpAndSettle();
    expect(find.byType(RewardsStatusScreen), findsOneWidget);
    expect(await tester.binding.handlePopRoute(), isTrue);
    await tester.pumpAndSettle();
    expect(find.byType(RewardsHomeScreen), findsOneWidget);
  });

  testWidgets('T102: records steps, shows locked day error, no custom goal', (tester) async {
    final api = _FakeRewardsApi();
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: RewardsHomeScreen(api: api))));
    await tester.pumpAndSettle();

    expect(find.textContaining('custom goal'), findsNothing);
    await tester.enterText(find.byKey(const Key('steps-input')), '8500');
    await tester.tap(find.byKey(const Key('record-steps')));
    await tester.pumpAndSettle();
    expect(find.text('8500 steps'), findsOneWidget);
    expect(find.textContaining('20 pts today'), findsOneWidget);

    api.lockDay = true;
    await tester.enterText(find.byKey(const Key('steps-input')), '9000');
    await tester.tap(find.byKey(const Key('record-steps')));
    await tester.pumpAndSettle();
    expect(find.text('This day is locked after midnight.'), findsOneWidget);

    // Saved, but the month total could not load: it says the steps were saved.
    api.lockDay = false;
    api.summaryFails = true;
    await tester.enterText(find.byKey(const Key('steps-input')), '9000');
    await tester.tap(find.byKey(const Key('record-steps')));
    await tester.pumpAndSettle();
    expect(find.text('9000 steps'), findsOneWidget);
    expect(find.text('Steps saved. Pull down to refresh your month total.'), findsOneWidget);
    expect(find.text('Could not save steps.'), findsNothing);
  });

  // Found on the emulator: an empty Save did nothing, and 99,999,999 steps showed only
  // "Could not save steps." after rewards-api refused it (limit 100,000 a day).
  testWidgets('steps that would be refused are named before anything is sent', (tester) async {
    final api = _FakeRewardsApi();
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: RewardsHomeScreen(api: api))));
    await tester.pumpAndSettle();
    for (final (typed, message) in [
      ('', 'Enter your steps for today.'),
      ('12.5', 'Enter a whole number, like 8000.'),
      ('-3', 'Enter a whole number, like 8000.'),
      ('99999999', 'Enter 100,000 steps or fewer.'),
      // The server's limit: 150,000 passed the app's old 200,000 check and was then refused.
      ('150000', 'Enter 100,000 steps or fewer.'),
    ]) {
      await tester.enterText(find.byKey(const Key('steps-input')), typed);
      await tester.tap(find.byKey(const Key('record-steps')));
      await tester.pumpAndSettle();
      expect(find.text(message), findsOneWidget, reason: typed);
    }
    expect(find.text('0 steps'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('steps-input')), '12,000');
    await tester.tap(find.byKey(const Key('record-steps')));
    await tester.pumpAndSettle();
    expect(find.text('12000 steps'), findsOneWidget);
    expect(find.text('Enter 100,000 steps or fewer.'), findsNothing);
  });

  // Guards the bug where steps typed on a screen left open past midnight were saved to the
  // new day: the app did not say which day it meant, so the server used its own today.
  testWidgets('steps saved after midnight are refused for the old day, and the new day loads', (tester) async {
    final api = _FakeRewardsApi();
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: RewardsHomeScreen(api: api))));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('steps-input')), '4000');
    await tester.tap(find.byKey(const Key('record-steps')));
    await tester.pumpAndSettle();
    expect(find.text('4000 steps'), findsOneWidget);
    final shown = api.currentToday.day;
    // Midnight passes in Manila while the screen is open.
    api.serverToday = '2026-12-21';
    api.currentToday = const StepDay(day: '2026-12-21', steps: 0, points: 0, source: 'Sensor', locked: false);
    await tester.enterText(find.byKey(const Key('steps-input')), '9000');
    await tester.tap(find.byKey(const Key('record-steps')));
    await tester.pumpAndSettle();
    expect(api.savedDays.last, shown);
    expect(find.text('This day is locked after midnight.'), findsOneWidget);
    expect(find.text('0 steps'), findsOneWidget);
    expect(find.text('4000 steps'), findsNothing);
  });

  testWidgets('T102: weekly bars show the seven days ending today', (tester) async {
    final semantics = tester.ensureSemantics();
    final api = _FakeRewardsApi();
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: RewardsHomeScreen(api: api))));
    await tester.pumpAndSettle();
    expect(api.weekFrom, '2026-12-14');
    expect(api.weekTo, '2026-12-20');
    expect(find.text('This week'), findsOneWidget);
    expect(find.text('14000 steps in 7 days'), findsOneWidget);
    await tester.scrollUntilVisible(find.byKey(const Key('week-total')), 200, scrollable: find.byType(Scrollable).first);
    expect(find.byWidgetPredicate((w) => w is Semantics && w.properties.label == '2026-12-16: 9000 steps, 20 points'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('steps-input')), '5000');
    await tester.tap(find.byKey(const Key('record-steps')));
    await tester.pumpAndSettle();
    expect(find.text('19000 steps in 7 days'), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('T102: the home screen still loads when the week cannot', (tester) async {
    final api = _FakeRewardsApi()..weekFails = true;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: RewardsHomeScreen(api: api))));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('today-steps')), findsOneWidget);
    expect(find.text('This week'), findsNothing);
  });

  testWidgets('home: a failed first load offers Try again instead of a zero total', (tester) async {
    final api = _FakeRewardsApi()
      ..summaryFails = true
      ..currentSummary = const RewardSummary(
        period: '2026-12', points: 420, status: 'Gold', nextLevel: 'Platinum',
        pointsToNextLevel: 180, todayPoints: 0, syncStatus: 'Synced',
      );
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: RewardsHomeScreen(api: api))));
    await tester.pumpAndSettle();
    expect(find.text('Could not load steps.'), findsOneWidget);
    expect(find.byKey(const Key('today-steps')), findsNothing);
    expect(find.text('Bronze'), findsNothing);

    api.summaryFails = false;
    await tester.tap(find.byKey(const Key('home-retry')));
    await tester.pumpAndSettle();
    expect(find.text('Gold'), findsOneWidget);
    expect(find.textContaining('420 pts this month'), findsOneWidget);
  });

  testWidgets('T103: status screen shows Bronze when empty, effect text, and sync chip', (tester) async {
    final api = _FakeRewardsApi();
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: RewardsStatusScreen(api: api))));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('status-level')), findsOneWidget);
    expect(find.text('Bronze'), findsOneWidget);
    expect(find.text('Pending'), findsOneWidget);
    expect(find.textContaining('Reach Silver (200 points)'), findsOneWidget);
  });

  testWidgets('closing the period (demo) says which month closed and at what level', (tester) async {
    final api = _FakeRewardsApi();
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: RewardsStatusScreen(api: api))));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('period-closed')), findsNothing);
    await tester.tap(find.byKey(const Key('demo-close-period')));
    await tester.pumpAndSettle();
    expect(find.text('December 2026 closed at Bronze. Your policy and claims now use this level.'), findsOneWidget);
    expect(monthName('2026-01'), 'January 2026');
    expect(monthName('oops'), 'oops');
  });

  group('SSO hand-off through the main app (spec 03 section 9.1)', () {
    testWidgets('sends a PKCE challenge to the main app and signs in with the returned code', (tester) async {
      final auth = _FakeAuthApi();
      final links = _FakeLinks();
      await tester.pumpWidget(AutonomyRewardsApp(session: RewardsSessionController(auth), api: _FakeRewardsApi(), links: links));
      await tester.tap(find.byKey(const Key('sso-signin')));
      await tester.pumpAndSettle();

      final sent = links.opened.single;
      expect(isLink(sent, mainAuthorize), isTrue);
      expect(sent.queryParameters['redirect'], rewardsCallback);
      final challenge = sent.queryParameters['challenge']!;
      expect(challenge.length, 43);

      links.controller.add(Uri.parse('$rewardsCallback?code=code-9'));
      await tester.pumpAndSettle();
      expect(auth.lastCode, 'code-9');
      expect(codeChallengeS256(auth.lastVerifier!), challenge);
      expect(find.text('0 steps'), findsOneWidget);
    });

    testWidgets('ignores a callback it did not start, and says when the main app is missing', (tester) async {
      final auth = _FakeAuthApi();
      final links = _FakeLinks()..canOpen = false;
      await tester.pumpWidget(AutonomyRewardsApp(session: RewardsSessionController(auth), api: _FakeRewardsApi(), links: links));

      links.controller.add(Uri.parse('$rewardsCallback?code=stray'));
      await tester.pumpAndSettle();
      expect(auth.lastCode, isNull);
      expect(find.textContaining('expired'), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('sso-signin')));
      await tester.pumpAndSettle();
      expect(find.textContaining('Open the Autonomy Insurance app'), findsOneWidget);
    });

    testWidgets('a cancel or a staff account in the main app is shown in Rewards', (tester) async {
      final links = _FakeLinks();
      await tester.pumpWidget(AutonomyRewardsApp(session: RewardsSessionController(_FakeAuthApi()), api: _FakeRewardsApi(), links: links));
      await tester.tap(find.byKey(const Key('sso-signin')));
      await tester.pumpAndSettle();
      links.controller.add(Uri.parse('$rewardsCallback?error=cancelled'));
      await tester.pumpAndSettle();
      expect(find.text('Sign-in was cancelled.'), findsOneWidget);

      links.controller.add(Uri.parse('$rewardsCallback?error=client_only'));
      await tester.pumpAndSettle();
      expect(find.text('Client only'), findsOneWidget);
    });

    testWidgets('Open Autonomy Rewards in the main app starts sign-in', (tester) async {
      final links = _FakeLinks()..initial = Uri.parse(rewardsStart);
      await tester.pumpWidget(AutonomyRewardsApp(session: RewardsSessionController(_FakeAuthApi()), api: _FakeRewardsApi(), links: links));
      await tester.pumpAndSettle();
      expect(isLink(links.opened.single, mainAuthorize), isTrue);
    });
  });

  testWidgets('email sign-in: empty, bad email, wrong password and lockout each say what to do', (tester) async {
    final auth = _FakeAuthApi();
    await tester.pumpWidget(MaterialApp(home: RewardsSignInScreen(session: RewardsSessionController(auth))));
    Future<void> submit(String email, String password) async {
      await tester.enterText(find.byKey(const Key('rewards-email')), email);
      await tester.enterText(find.byKey(const Key('rewards-password')), password);
      await tester.tap(find.byKey(const Key('rewards-login')));
      await tester.pumpAndSettle();
    }

    await submit('', '');
    expect(find.text('Enter your email and password.'), findsOneWidget);
    await submit('elena@example', 'x');
    expect(find.text('Enter a valid email address.'), findsOneWidget);
    expect(auth.logins, 0);

    auth.loginError = const RewardsUnauthorized();
    await submit('elena.rostova@example.com', 'wrong');
    expect(find.text('Email or password is incorrect. Check both and try again.'), findsOneWidget);

    auth.loginError = const RewardsBlocked(240);
    await submit('elena.rostova@example.com', 'wrong');
    expect(find.text('For your security, sign-in is paused. Try again in 4 minutes.'), findsOneWidget);
  });

  // Accessibility pass (docs/ux-review.md had not rechecked the Flutter screens): 48 dp tap
  // targets, labelled tap targets and text contrast on sign-in, Home and Status, at normal and
  // 130% system text.
  for (final scale in [1.0, 1.3]) {
    testWidgets('accessibility guidelines at ${(scale * 100).round()}% text', (tester) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      final handle = tester.ensureSemantics();
      final session = RewardsSessionController(_FakeAuthApi());
      await tester.pumpWidget(MediaQuery(
        data: MediaQueryData(size: const Size(411, 914), textScaler: TextScaler.linear(scale)),
        child: AutonomyRewardsApp(session: session, api: _FakeRewardsApi()),
      ));
      await tester.pumpAndSettle();
      Future<void> guidelines() async {
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        await expectLater(tester, meetsGuideline(textContrastGuideline));
      }

      await guidelines();
      await session.completeSso(code: 'c1', codeVerifier: 'v' * 43);
      await tester.pumpAndSettle();
      await guidelines();
      await tester.tap(find.text('Status'));
      await tester.pumpAndSettle();
      await guidelines();
      handle.dispose();
    });
  }
}
