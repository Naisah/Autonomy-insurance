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

Future<(SessionController, BiometricLock)> start(WidgetTester tester, _Checker checker, _Store store, {bool stored = true}) async {
  final storage = MemoryTokenStorage();
  if (stored) await storage.write(tokens('t'));
  final session = SessionController(storage: storage, gateway: FakeGateway(user: elena));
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

  testWidgets('cannot be turned on without a fingerprint set up on the phone', (tester) async {
    final checker = _Checker()..supported = false;
    final store = _Store();
    final (_, lock) = await start(tester, checker, store);
    expect(await lock.setEnabled(true), isFalse);
    expect(lock.enabled, isFalse);
    expect(store.writes, 0);
  });

  testWidgets('a password sign-in is not locked', (tester) async {
    final checker = _Checker();
    final (session, lock) = await start(tester, checker, _Store(true), stored: false);
    expect(session.status, SessionStatus.signedOut);
    expect(lock.locked, isFalse);
  });
}
