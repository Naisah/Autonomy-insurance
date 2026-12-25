// Accessibility pass over the main phone screens (docs/ux-review.md said the Flutter screens were
// not rechecked): Android tap targets (48 dp), labelled tap targets and text contrast, with the
// app's own theme.
import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/auth_api.dart';
import 'package:mobile/features/auth/register_screen.dart';
import 'package:mobile/features/auth/sign_in_screen.dart';
import 'package:mobile/features/dashboard/client_home_screen.dart';
import 'package:mobile/features/estimate/estimate_screen.dart';

import 'features/auth/auth_screens_test.dart' show FakeApi, newSession;
import 'features/dashboard/client_home_test.dart' show dash;
import 'features/estimate/estimate_test.dart' show FakeEstimateApi;

Future<void> check(WidgetTester tester, Widget screen, {bool scaffold = true, double textScale = 1}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final handle = tester.ensureSemantics();
  await tester.pumpWidget(MaterialApp(
    theme: autonomyTheme(),
    builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)), child: child!),
    home: scaffold ? Scaffold(body: screen) : screen,
  ));
  await tester.pumpAndSettle();
  await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
  await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  await expectLater(tester, meetsGuideline(textContrastGuideline));
  handle.dispose();
}

void main() {
  testWidgets('sign-in', (t) => check(t, SignInScreen(session: newSession(), api: FakeApi(const AuthUnavailable())), scaffold: false));
  testWidgets('register', (t) => check(t, RegisterScreen(session: newSession(), api: FakeApi(const AuthUnavailable())), scaffold: false));
  testWidgets('client home', (t) => check(t, ClientHomeScreen(load: () async => dash({}), onOpenChat: () {})));
  testWidgets('estimate', (t) => check(t, EstimateScreen(api: FakeEstimateApi(), waiting: false)));

  // Large system text (130%): nothing may overflow.
  testWidgets('sign-in, large text', (t) => check(t, SignInScreen(session: newSession(), api: FakeApi(const AuthUnavailable())), scaffold: false, textScale: 1.3));
  testWidgets('register, large text', (t) => check(t, RegisterScreen(session: newSession(), api: FakeApi(const AuthUnavailable())), scaffold: false, textScale: 1.3));
  testWidgets('client home, large text', (t) => check(t, ClientHomeScreen(load: () async => dash({}), onOpenChat: () {}), textScale: 1.3));
  testWidgets('estimate, large text', (t) => check(t, EstimateScreen(api: FakeEstimateApi(), waiting: false), textScale: 1.3));
}
