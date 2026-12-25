import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../../app/app_config.dart';
import 'package:rewards/shared/slow_requests.dart';

/// Rewards session & SSO controller (T100, story G1).

class RewardsUserInfo {
  const RewardsUserInfo({required this.id, required this.fullName, required this.role});
  factory RewardsUserInfo.fromJson(Map<String, Object?> j) => RewardsUserInfo(
        id: j['id'] as String,
        fullName: j['fullName'] as String,
        role: j['role'] as String,
      );
  final String id;
  final String fullName;
  final String role;
}

class RewardsTokenPair {
  const RewardsTokenPair({required this.accessToken, required this.refreshToken, required this.user});
  factory RewardsTokenPair.fromJson(Map<String, Object?> j) => RewardsTokenPair(
        accessToken: j['accessToken'] as String,
        refreshToken: j['refreshToken'] as String,
        user: RewardsUserInfo.fromJson(j['user'] as Map<String, Object?>),
      );
  final String accessToken;
  final String refreshToken;
  final RewardsUserInfo user;
}

/// 429 ACCOUNT_BLOCKED after too many wrong passwords.
class RewardsBlocked implements Exception {
  const RewardsBlocked(this.retryAfterSeconds);
  final int retryAfterSeconds;
}

/// 400: the server refused the email or password format.
class RewardsInvalidInput implements Exception {
  const RewardsInvalidInput();
}

class RewardsUnauthorized implements Exception {
  const RewardsUnauthorized();
}

/// 403 from the Rewards sign-in: the account is staff, not a Client.
class RewardsClientOnly implements Exception {
  const RewardsClientOnly();
}

abstract interface class RewardsAuthApi {
  Future<RewardsTokenPair> exchangeSso({required String code, required String codeVerifier});
  Future<RewardsTokenPair> login({required String email, required String password});
  Future<({String accessToken, String refreshToken})> refresh(String refreshToken);
  Future<RewardsUserInfo> me(String accessToken);
  Future<void> logout(String accessToken);
}

class HttpRewardsAuthApi implements RewardsAuthApi {
  HttpRewardsAuthApi({String? baseUrl, Dio? dio})
      : dio = dio ??
            watchSlow(Dio(BaseOptions(
              baseUrl: baseUrl ?? AppConfig.authBaseUrl,
              connectTimeout: const Duration(seconds: 10),
              receiveTimeout: const Duration(seconds: 70),
            )));

  final Dio dio;

  @override
  Future<RewardsTokenPair> exchangeSso({required String code, required String codeVerifier}) async {
    try {
      final res = await dio.post<Map<String, Object?>>('/sso/token', data: {
        'code': code,
        'codeVerifier': codeVerifier,
        'clientId': 'rewards',
      });
      return RewardsTokenPair.fromJson(res.data!);
    } on DioException catch (e) {
      if (e.response?.statusCode == 401) throw const RewardsUnauthorized();
      rethrow;
    }
  }

  @override
  Future<RewardsTokenPair> login({required String email, required String password}) async {
    try {
      final res = await dio.post<Map<String, Object?>>('/auth/login', data: {
        'email': email,
        'password': password,
        // A rewards-api session with the refresh token in the body (contract LoginRequest).
        'client': 'mobile',
        'clientId': 'rewards',
      });
      return RewardsTokenPair.fromJson(res.data!);
    } on DioException catch (e) {
      final status = e.response?.statusCode;
      if (status == 401) throw const RewardsUnauthorized();
      if (status == 403) throw const RewardsClientOnly();
      if (status == 400) throw const RewardsInvalidInput();
      if (status == 429) {
        final data = e.response?.data;
        final err = data is Map && data['error'] is Map ? data['error'] as Map : data is Map ? data : const {};
        throw RewardsBlocked((err['retryAfterSeconds'] as num?)?.toInt() ?? 300);
      }
      rethrow;
    }
  }

  @override
  Future<({String accessToken, String refreshToken})> refresh(String refreshToken) async {
    try {
      final res = await dio.post<Map<String, Object?>>('/auth/refresh', data: {'refreshToken': refreshToken});
      return (
        accessToken: res.data!['accessToken'] as String,
        refreshToken: res.data!['refreshToken'] as String,
      );
    } on DioException catch (e) {
      if (e.response?.statusCode == 401) throw const RewardsUnauthorized();
      rethrow;
    }
  }

  @override
  Future<RewardsUserInfo> me(String accessToken) async {
    try {
      final res = await dio.get<Map<String, Object?>>(
        '/auth/me',
        options: Options(headers: {'authorization': 'Bearer $accessToken'}),
      );
      return RewardsUserInfo.fromJson(res.data!);
    } on DioException catch (e) {
      if (e.response?.statusCode == 401) throw const RewardsUnauthorized();
      rethrow;
    }
  }

  @override
  Future<void> logout(String accessToken) async {
    try {
      await dio.post<void>(
        '/auth/logout',
        options: Options(headers: {'authorization': 'Bearer $accessToken'}),
      );
    } catch (_) {
      // Best-effort
    }
  }
}

enum RewardsAuthState { signedOut, signedIn, nonClient }

class RewardsSessionController extends ChangeNotifier {
  RewardsSessionController(this.api);
  final RewardsAuthApi api;

  RewardsAuthState _state = RewardsAuthState.signedOut;
  RewardsUserInfo? _user;
  String? _accessToken;
  String? _refreshToken;

  RewardsAuthState get state => _state;
  RewardsUserInfo? get user => _user;
  String? get accessToken => _accessToken;

  void _apply(RewardsTokenPair pair) {
    if (pair.user.role != 'Client') {
      _state = RewardsAuthState.nonClient;
      _user = pair.user;
      _accessToken = null;
      _refreshToken = null;
      notifyListeners();
      return;
    }
    _state = RewardsAuthState.signedIn;
    _user = pair.user;
    _accessToken = pair.accessToken;
    _refreshToken = pair.refreshToken;
    notifyListeners();
  }

  /// The main app refused SSO because the signed-in user is not a Client.
  void showClientOnly() {
    _state = RewardsAuthState.nonClient;
    _accessToken = null;
    _refreshToken = null;
    notifyListeners();
  }

  Future<void> completeSso({required String code, required String codeVerifier}) async {
    final pair = await api.exchangeSso(code: code, codeVerifier: codeVerifier);
    _apply(pair);
  }

  Future<void> signInWithPassword({required String email, required String password}) async {
    try {
      _apply(await api.login(email: email, password: password));
    } on RewardsClientOnly {
      showClientOnly();
    }
  }

  /// Called on app resume: if the parent session logged out, `/auth/me` returns 401 -> return to sign-in.
  Future<void> checkOnResume() async {
    final tok = _accessToken;
    if (_state != RewardsAuthState.signedIn || tok == null) return;
    try {
      await api.me(tok);
    } on RewardsUnauthorized {
      final rt = _refreshToken;
      if (rt != null) {
        try {
          final refreshed = await api.refresh(rt);
          _accessToken = refreshed.accessToken;
          _refreshToken = refreshed.refreshToken;
          return;
        } on RewardsUnauthorized {
          // Parent revoked the session
        }
      }
      signOutLocally();
    } catch (_) {
      // Network error: keep current state
    }
  }

  Future<T> authorized<T>(Future<T> Function(String token) fn) async {
    final tok = _accessToken;
    if (tok == null) throw const RewardsUnauthorized();
    try {
      return await fn(tok);
    } on RewardsUnauthorized {
      final rt = _refreshToken;
      if (rt == null) {
        signOutLocally();
        rethrow;
      }
      try {
        final refreshed = await api.refresh(rt);
        _accessToken = refreshed.accessToken;
        _refreshToken = refreshed.refreshToken;
        return await fn(refreshed.accessToken);
      } on RewardsUnauthorized {
        signOutLocally();
        rethrow;
      }
    }
  }

  Future<void> signOut() async {
    final tok = _accessToken;
    signOutLocally();
    if (tok != null) await api.logout(tok);
  }

  void signOutLocally() {
    _state = RewardsAuthState.signedOut;
    _user = null;
    _accessToken = null;
    _refreshToken = null;
    notifyListeners();
  }
}
