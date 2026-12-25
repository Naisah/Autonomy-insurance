import 'package:dart_shared/dart_shared.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:mobile/shared/slow_requests.dart';

/// Roles the mobile app serves (S2: Client and Agent only; Manager and Admin are web only).
enum AppRole { client, agent, manager, admin }

AppRole roleFromApi(String r) => switch (r) {
      'Client' => AppRole.client,
      'Agent' => AppRole.agent,
      'Manager' => AppRole.manager,
      _ => AppRole.admin,
    };

/// The signed-in user as the shell needs it (contract User).
class SessionUser {
  const SessionUser({required this.id, required this.fullName, required this.role, this.agentWaiting = false, this.mustChangePassword = false});

  factory SessionUser.fromJson(Map<String, dynamic> j) => SessionUser(
        id: j['id'] as String,
        fullName: j['fullName'] as String,
        role: roleFromApi(j['role'] as String),
        agentWaiting: j['agentStatus'] == 'Waiting',
        mustChangePassword: j['mustChangePassword'] == true,
      );

  final String id;
  final String fullName;
  final AppRole role;
  final bool agentWaiting;
  final bool mustChangePassword;
}

/// [unreachable]: tokens are stored but the server could not be reached at start-up.
enum SessionStatus { loading, signedOut, signedIn, expired, unreachable }

/// Auth calls the session needs. [HttpAuthGateway] talks to services/auth; tests use a fake.
abstract interface class AuthGateway {
  /// POST /auth/refresh with the refresh token in the body (mobile). Null when refused.
  Future<AuthTokens?> refresh(String refreshToken);

  /// GET /auth/me with the access token. Throws [UnauthorizedException] on 401.
  Future<SessionUser> me(String accessToken);

  Future<void> logout(String accessToken);
}

class UnauthorizedException implements Exception {
  const UnauthorizedException();
}

/// Session state for the mobile shell (T081, spec 03 sections 4 and 11, spec 06 section 2):
/// tokens live in [TokenStorage] (secure storage on the device), a 401 refreshes once and
/// retries once, and a failed refresh shows the session-expired state.
class SessionController extends ChangeNotifier {
  SessionController({required this.storage, required this.gateway});

  final TokenStorage storage;
  final AuthGateway gateway;

  SessionStatus status = SessionStatus.loading;
  SessionUser? user;
  AuthTokens? _tokens;
  Future<bool>? _refreshing;

  String? get accessToken => _tokens?.accessToken;

  /// On app start: use stored tokens, refreshing them first when the access token expired.
  Future<void> restore() async {
    final stored = await storage.read();
    if (stored == null) return _set(SessionStatus.signedOut);
    _tokens = stored;
    if (status != SessionStatus.loading) _set(SessionStatus.loading);
    try {
      user = await authorized((token) => gateway.me(token));
      _set(SessionStatus.signedIn);
    } on UnauthorizedException {
      // authorized() already moved to expired.
    } catch (_) {
      // Server down, wrong address or no network: the spinner stayed forever. Keep the tokens
      // and let the user retry.
      _set(SessionStatus.unreachable);
    }
  }

  /// Called by the sign-in and register screens with the AuthResult (client: mobile).
  Future<void> signIn(AuthTokens tokens, SessionUser signedIn) async {
    _tokens = tokens;
    user = signedIn;
    await storage.write(tokens);
    _set(SessionStatus.signedIn);
  }

  Future<void> signOut() async {
    final token = _tokens?.accessToken;
    if (token != null) {
      try {
        await gateway.logout(token);
      } catch (_) {
        // Local sign-out is enough when the server cannot be reached.
      }
    }
    await _clear(SessionStatus.signedOut);
  }

  /// Runs [call] with the access token. On a 401: one refresh, one retry, then expired.
  Future<T> authorized<T>(Future<T> Function(String accessToken) call) async {
    final token = _tokens?.accessToken;
    if (token == null) throw const UnauthorizedException();
    try {
      return await call(token);
    } on UnauthorizedException {
      if (await _refreshOnce()) {
        try {
          return await call(_tokens!.accessToken);
        } on UnauthorizedException {
          // fall through to expired
        }
      }
      await _clear(SessionStatus.expired);
      rethrow;
    }
  }

  Future<bool> _refreshOnce() {
    return _refreshing ??= () async {
      try {
        final rt = _tokens?.refreshToken;
        final next = rt == null ? null : await gateway.refresh(rt);
        if (next == null) return false;
        _tokens = next;
        await storage.write(next);
        return true;
      } finally {
        _refreshing = null;
      }
    }();
  }

  Future<void> _clear(SessionStatus next) async {
    _tokens = null;
    user = null;
    await storage.clear();
    _set(next);
  }

  void _set(SessionStatus s) {
    status = s;
    notifyListeners();
  }
}

/// [AuthGateway] over HTTP with Dio.
class HttpAuthGateway implements AuthGateway {
  HttpAuthGateway(String authBaseUrl)
      : _dio = watchSlow(Dio(BaseOptions(
          baseUrl: authBaseUrl,
          validateStatus: (_) => true,
          connectTimeout: const Duration(seconds: 10),
          receiveTimeout: const Duration(seconds: 70),
        )));
  final Dio _dio;

  @override
  Future<AuthTokens?> refresh(String refreshToken) async {
    final res = await _dio.post<Map<String, dynamic>>('/auth/refresh', data: {'refreshToken': refreshToken});
    if (res.statusCode != 200 || res.data == null) return null;
    return AuthTokens.fromAuthResult(res.data!);
  }

  @override
  Future<SessionUser> me(String accessToken) async {
    final res = await _dio.get<Map<String, dynamic>>('/auth/me', options: Options(headers: {'authorization': 'Bearer $accessToken'}));
    if (res.statusCode == 401) throw const UnauthorizedException();
    if (res.statusCode != 200 || res.data == null) throw DioException(requestOptions: res.requestOptions, response: res);
    return SessionUser.fromJson(res.data!);
  }

  @override
  Future<void> logout(String accessToken) async {
    await _dio.post<void>('/auth/logout', options: Options(headers: {'authorization': 'Bearer $accessToken'}));
  }
}
