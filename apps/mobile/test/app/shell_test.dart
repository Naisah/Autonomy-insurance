// T081 shell: session-expired state, tabs per role, refresh once then expire.
import 'package:dart_shared/dart_shared.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/main.dart';
import 'package:mobile/shared/session.dart';

AuthTokens tokens(String a, [String r = 'r']) =>
    AuthTokens(accessToken: a, refreshToken: r, accessExpiresAt: DateTime.now().add(const Duration(minutes: 15)));

class FakeGateway implements AuthGateway {
  FakeGateway({this.user, this.refreshWorks = false, this.meFailsFor = const {}, this.offline = false});
  final SessionUser? user;
  bool offline;
  final bool refreshWorks;
  final Set<String> meFailsFor;
  int refreshCalls = 0;
  int meCalls = 0;

  @override
  Future<AuthTokens?> refresh(String refreshToken) async {
    refreshCalls++;
    return refreshWorks ? tokens('fresh') : null;
  }

  @override
  Future<SessionUser> me(String accessToken) async {
    meCalls++;
    if (offline) throw Exception('connection refused');
    if (user == null || meFailsFor.contains(accessToken)) throw const UnauthorizedException();
    return user!;
  }

  @override
  Future<void> logout(String accessToken) async {}
}

const client = SessionUser(id: 'c', fullName: 'Ana Reyes', role: AppRole.client, agentWaiting: true);
const agent = SessionUser(id: 'a', fullName: 'Maya Santos', role: AppRole.agent);
const manager = SessionUser(id: 'm', fullName: 'Mia', role: AppRole.manager);

Future<SessionController> pump(WidgetTester tester, FakeGateway gw, {AuthTokens? stored}) async {
  final storage = MemoryTokenStorage();
  if (stored != null) await storage.write(stored);
  final session = SessionController(storage: storage, gateway: gw);
  await tester.pumpWidget(AutonomyMobileApp(session: session));
  await session.restore();
  await tester.pumpAndSettle();
  return session;
}

List<String> tabLabels(WidgetTester tester) =>
    tester.widgetList<NavigationDestination>(find.byType(NavigationDestination)).map((d) => d.label).toList();

void main() {
  // Found on the emulator: back on the Claims tab closed the app.
  testWidgets('back on another tab goes to the first tab', (tester) async {
    await pump(tester, FakeGateway(user: agent), stored: tokens('t'));
    final labels = tabLabels(tester);
    await tester.tap(find.text(labels.last).last);
    await tester.pumpAndSettle();
    expect(tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex, labels.length - 1);
    final handled = await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(handled, isTrue);
    expect(tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex, 0);
  });

  testWidgets('client tabs match the role, with the waiting banner', (tester) async {
    await pump(tester, FakeGateway(user: client), stored: tokens('t'));
    expect(tabLabels(tester), ['Home', 'Chat', 'Estimate', 'Claims', 'Profile']);
    expect(find.textContaining("You're waiting for an agent"), findsOneWidget);
  });

  testWidgets('agent tabs match the role', (tester) async {
    await pump(tester, FakeGateway(user: agent), stored: tokens('t'));
    expect(tabLabels(tester), ['Clients', 'Estimates', 'Chats', 'Claims']);
    expect(find.textContaining("You're waiting"), findsNothing);
  });

  testWidgets('a manager gets the 403 state: web only', (tester) async {
    await pump(tester, FakeGateway(user: manager), stored: tokens('t'));
    expect(find.text("You don't have access to this page"), findsOneWidget);
    expect(find.byType(NavigationDestination), findsNothing);
  });

  testWidgets('expired session: one refresh, no second retry, then the session-expired state', (tester) async {
    final gw = FakeGateway(user: client, refreshWorks: false, meFailsFor: {'old'});
    final session = await pump(tester, gw, stored: tokens('old'));
    expect(gw.refreshCalls, 1);
    expect(gw.meCalls, 1);
    expect(session.status, SessionStatus.expired);
    expect(find.text('Your session expired'), findsOneWidget);
    expect(await session.storage.read(), isNull);
    await tester.tap(find.text('Sign in again'));
    await tester.pumpAndSettle();
    expect(session.status, SessionStatus.signedOut);
  });

  testWidgets('a 401 refreshes once and the retry succeeds', (tester) async {
    final gw = FakeGateway(user: client, refreshWorks: true, meFailsFor: {'old'});
    final session = await pump(tester, gw, stored: tokens('old'));
    expect(gw.refreshCalls, 1);
    expect(gw.meCalls, 2);
    expect(session.status, SessionStatus.signedIn);
    expect((await session.storage.read())?.accessToken, 'fresh');
  });

  // Found with a release build that could not reach the API: the spinner stayed forever.
  testWidgets('server unreachable at start: a retry state, tokens kept, retry signs in', (tester) async {
    final gw = FakeGateway(user: client, offline: true);
    final session = await pump(tester, gw, stored: tokens('t'));
    expect(session.status, SessionStatus.unreachable);
    expect(find.text("Can't reach Autonomy Insurance"), findsOneWidget);
    expect(await session.storage.read(), isNotNull);
    gw.offline = false;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(session.status, SessionStatus.signedIn);
    expect(tabLabels(tester).first, 'Home');
  });

  testWidgets('no stored tokens shows sign-in', (tester) async {
    final session = await pump(tester, FakeGateway(user: client));
    expect(session.status, SessionStatus.signedOut);
  });
}
