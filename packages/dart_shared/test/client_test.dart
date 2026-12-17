// T080: the generated client builds against the current contract and token helpers work.
import 'package:dart_shared/dart_shared.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('AutonomyApi exposes the auth and core clients', () {
    final api = AutonomyApi(Dio(BaseOptions(baseUrl: 'http://localhost:4001')));
    expect(api.auth, isNotNull);
    expect(api.dashboard, isNotNull);
    expect(AutonomyApi.title, 'Autonomy Insurance API');
  });

  test('AuthTokens from a mobile AuthResult, and memory storage', () async {
    final now = DateTime.utc(2026, 12, 17, 10);
    final t = AuthTokens.fromAuthResult({'accessToken': 'a', 'refreshToken': 'r', 'expiresInSeconds': 900}, now: now);
    expect(t.isAccessExpired(now.add(const Duration(minutes: 14))), isFalse);
    expect(t.isAccessExpired(now.add(const Duration(minutes: 15))), isTrue);
    final s = MemoryTokenStorage();
    await s.write(t);
    expect((await s.read())?.refreshToken, 'r');
    await s.clear();
    expect(await s.read(), isNull);
    expect(() => AuthTokens.fromAuthResult({'accessToken': 'a'}), throwsFormatException);
  });
}
