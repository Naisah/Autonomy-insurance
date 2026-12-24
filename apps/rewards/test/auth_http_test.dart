// The real HttpRewardsAuthApi against a canned server. The widget tests use a fake RewardsAuthApi,
// so they missed that email sign-in sent `clientKind` (auth reads `client`) and no `clientId`:
// auth answered with a core-api token and no refresh token, and every email sign-in failed.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:rewards/features/auth/rewards_session.dart';

class _Canned implements HttpClientAdapter {
  _Canned(this.status, this.body);
  final int status;
  final Map<String, Object?> body;
  RequestOptions? last;

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? requestStream, Future<void>? cancelFuture) async {
    last = options;
    return ResponseBody.fromString(jsonEncode(body), status, headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    });
  }

  @override
  void close({bool force = false}) {}
}

const _user = {'id': 'u1', 'email': 'elena@example.com', 'fullName': 'Elena Rostova', 'role': 'Client'};

void main() {
  test('email sign-in asks auth for a Rewards session on a phone', () async {
    final server = _Canned(200, {'accessToken': 'a', 'refreshToken': 'r', 'expiresInSeconds': 900, 'user': _user});
    final api = HttpRewardsAuthApi(baseUrl: 'http://auth', dio: Dio(BaseOptions(baseUrl: 'http://auth'))..httpClientAdapter = server);
    final pair = await api.login(email: 'elena@example.com', password: 'pw');
    expect(server.last!.path, '/auth/login');
    expect(server.last!.data, {'email': 'elena@example.com', 'password': 'pw', 'client': 'mobile', 'clientId': 'rewards'});
    expect(pair.refreshToken, 'r');
  });

  test('a 403 from email sign-in shows the client-only screen', () async {
    final server = _Canned(403, {'error': {'code': 'FORBIDDEN', 'message': 'Rewards is for clients only'}});
    final api = HttpRewardsAuthApi(dio: Dio(BaseOptions(baseUrl: 'http://auth'))..httpClientAdapter = server);
    await expectLater(api.login(email: 'maya@example.com', password: 'pw'), throwsA(isA<RewardsClientOnly>()));
    final session = RewardsSessionController(api);
    await session.signInWithPassword(email: 'maya@example.com', password: 'pw');
    expect(session.state, RewardsAuthState.nonClient);
    expect(session.accessToken, isNull);
  });
}
