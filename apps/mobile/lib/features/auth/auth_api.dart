import 'package:dart_shared/dart_shared.dart';
import 'package:dio/dio.dart';

import '../../shared/session.dart';
import 'package:mobile/shared/slow_requests.dart';

/// Result of POST /auth/login or /auth/register (client: mobile).
sealed class AuthOutcome {
  const AuthOutcome();
}

class AuthOk extends AuthOutcome {
  const AuthOk(this.tokens, this.user);
  final AuthTokens tokens;
  final SessionUser user;
}

/// 401 on login: one generic message for wrong email, wrong password and deactivated accounts.
class AuthBadCredentials extends AuthOutcome {
  const AuthBadCredentials();
}

/// 429 ACCOUNT_BLOCKED with retryAfterSeconds.
class AuthBlocked extends AuthOutcome {
  const AuthBlocked(this.retryAfterSeconds);
  final int retryAfterSeconds;
}

/// 400 with field messages, or 409 (email in use, as a field message on `email`).
class AuthInvalid extends AuthOutcome {
  const AuthInvalid(this.fields);
  final Map<String, String> fields;
}

class AuthUnavailable extends AuthOutcome {
  const AuthUnavailable();
}

abstract interface class AuthApi {
  Future<AuthOutcome> login(String email, String password);
  Future<AuthOutcome> register(String fullName, String email, String password);
}

class HttpAuthApi implements AuthApi {
  HttpAuthApi(String baseUrl)
      : _dio = watchSlow(Dio(BaseOptions(
          baseUrl: baseUrl,
          validateStatus: (_) => true,
          connectTimeout: const Duration(seconds: 10),
          receiveTimeout: const Duration(seconds: 70),
        )));
  final Dio _dio;

  @override
  Future<AuthOutcome> login(String email, String password) =>
      _post('/auth/login', {'email': email, 'password': password, 'client': 'mobile'});

  @override
  Future<AuthOutcome> register(String fullName, String email, String password) => _post(
        '/auth/register',
        {'fullName': fullName, 'email': email, 'password': password, 'acceptTerms': true, 'client': 'mobile'},
      );

  Future<AuthOutcome> _post(String path, Map<String, Object> body) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(path, data: body);
      return outcomeFor(res.statusCode ?? 0, res.data);
    } on DioException {
      return const AuthUnavailable();
    }
  }
}

/// Maps an auth response to an outcome. Public so the mapping is tested without a network.
AuthOutcome outcomeFor(int status, Map<String, dynamic>? body) {
  if (status == 200 || status == 201) {
    final user = body?['user'];
    if (body == null || user is! Map<String, dynamic>) return const AuthUnavailable();
    return AuthOk(AuthTokens.fromAuthResult(body), SessionUser.fromJson(user));
  }
  final error = body?['error'];
  final err = error is Map<String, dynamic> ? error : const <String, dynamic>{};
  if (status == 429) return AuthBlocked((err['retryAfterSeconds'] as num?)?.toInt() ?? 300);
  if (status == 401) return const AuthBadCredentials();
  if (status == 409) return const AuthInvalid({'email': 'An account with this email already exists'});
  if (status == 400) {
    final f = err['fields'];
    return AuthInvalid(f is Map ? f.map((k, v) => MapEntry('$k', '$v')) : const {});
  }
  return const AuthUnavailable();
}
