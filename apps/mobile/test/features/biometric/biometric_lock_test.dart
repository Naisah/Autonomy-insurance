// Story A5: fingerprint unlock is saved on the device, locks a restored session and a return
// from the background, and falls back to the password.
import 'package:dart_shared/dart_shared.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/biometric/biometric_lock.dart';
import 'package:mobile/main.dart';
import 'package:mobile/shared/session.dart';

import '../../app/shell_test.dart' show FakeGateway, tokens;

class _Checker implements BiometricChecker {
  bool supported = true;
  bool pass = true;
  int prompts = 0;
  @override
  Future<bool> isSupported() async => supported;
  @override
  Future<bool> authenticate(String reason) async {
    prompts++;
    return pass;
  }
}

class _Store implements BiometricStore {
  _Store([this.value = false]);
  bool value;
  int writes = 0;
  @override
  Future<bool> read() async => value;
  @override
  Future<void> write(bool enabled) async {
    writes++;
    value = enabled;
  }
}

const elena = SessionUser(id: 'c', fullName: 'Elena Rostova', role: AppRole.client);

Future<(SessionController, BiometricLock)> start(WidgetTester tester, _Checker checker, _Store store, {bool stored = true, SessionUser user = elena}) async {
  final storage = MemoryTokenStorage();
  if (stored) await storage.write(tokens('t'));
  final session = SessionController(storage: storage, gateway: FakeGateway(user: user));
  final lock = BiometricLock(checker: checker, store: store, session: session);
  addTearDown(lock.dispose);
  await tester.pumpWidget(AutonomyMobileApp(session: session, lock: lock));
  await lock.load();
  await session.restore();
  await tester.pumpAndSettle();
  return (session, lock);
}

void main() {
  testWidgets('a restored session opens locked and the fingerprint unlocks it', (tester) async {
    final checker = _Checker();
    final (_, lock) = await start(tester, checker, _Store(true));
    expect(checker.prompts, 1); // asked at once, no tap needed
    expect(lock.locked, isFalse);
    expect(find.byKey(const Key('biometric-gate')), findsNothing);
    expect(find.text('Home'), findsWidgets);
  });

  testWidgets('a failed check stays locked and Use password signs out', (tester) async {
    final checker = _Checker()..pass = false;
    final (session, _) = await start(tester, checker, _Store(true));
    expect(find.text('Biometric check was cancelled or failed.'), findsOneWidget);
    await tester.tap(find.byKey(const Key('password-fallback')));
    await tester.pumpAndSettle();
    expect(session.status, SessionStatus.signedOut);
    expect(find.byKey(const Key('biometric-gate')), findsNothing);
  });

  testWidgets('off: no lock; a return from the background locks only when on', (tester) async {
    final checker = _Checker();
    final (_, lock) = await start(tester, checker, _Store());
    expect(checker.prompts, 0);

    lock.didChangeAppLifecycleState(AppLifecycleState.paused);
    lock.didChangeAppLifecycleState(AppLifecycleState.resumed);
    expect(lock.locked, isFalse);

    expect(await lock.setEnabled(true), isTrue);
    lock.didChangeAppLifecycleState(AppLifecycleState.paused);
    lock.didChangeAppLifecycleState(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(checker.prompts, 1);
    expect(lock.locked, isFalse);
  });

  testWidgets("the app's own file picker does not lock on return; a real trip away still does", (tester) async {
    final checker = _Checker();
    final (_, lock) = await start(tester, checker, _Store());
    expect(await lock.setEnabled(true), isTrue);
    await tester.runAsync(() => BiometricLock.outsideApp(() async {
          lock.didChangeAppLifecycleState(AppLifecycleState.paused);
          lock.didChangeAppLifecycleState(AppLifecycleState.resumed);
        }));
    await tester.pumpAndSettle();
    expect(checker.prompts, 0);
    expect(lock.locked, isFalse);

    lock.didChangeAppLifecycleState(AppLifecycleState.paused);
    lock.didChangeAppLifecycleState(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(checker.prompts, 1);
  });

  testWidgets('cannot be turned on without a fingerprint set up on the phone', (tester) async {
    final checker = _Checker()..supported = false;
    final store = _Store();
    final (_, lock) = await start(tester, checker, store);
    expect(await lock.setEnabled(true), isFalse);
    expect(lock.enabled, isFalse);
    expect(store.writes, 0);
  });

  testWidgets('a page opened on top of the tabs is hidden while locked and back after unlock', (tester) async {
    final checker = _Checker();
    final (_, lock) = await start(tester, checker, _Store(true));
    final nav = Navigator.of(tester.element(find.text('Home').first));
    nav.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('Secret policy page'))));
    await tester.pumpAndSettle();
    expect(find.text('Secret policy page'), findsOneWidget);

    checker.pass = false;
    lock.didChangeAppLifecycleState(AppLifecycleState.paused);
    lock.didChangeAppLifecycleState(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(lock.locked, isTrue);
    expect(find.byKey(const Key('biometric-gate')), findsOneWidget);
    expect(find.text('Secret policy page'), findsNothing); // offstage, not shown or announced

    checker.pass = true;
    await tester.tap(find.byKey(const Key('biometric-unlock')));
    await tester.pumpAndSettle();
    expect(lock.locked, isFalse);
    expect(find.text('Secret policy page'), findsOneWidget); // same page, still open
  });

  testWidgets('an agent turns the lock on from Profile in the top bar (no Rewards there)', (tester) async {
    final checker = _Checker();
    final (_, lock) = await start(tester, checker, _Store(), user: const SessionUser(id: 'a', fullName: 'Maya Santos', role: AppRole.agent));
    await tester.tap(find.byKey(const Key('agent-profile')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('open-rewards')), findsNothing);
    await tester.tap(find.byKey(const Key('biometric-toggle')));
    await tester.pumpAndSettle();
    expect(lock.enabled, isTrue);
  });

  testWidgets('a password sign-in is not locked', (tester) async {
    final checker = _Checker();
    final (session, lock) = await start(tester, checker, _Store(true), stored: false);
    expect(session.status, SessionStatus.signedOut);
    expect(lock.locked, isFalse);
  });
}
