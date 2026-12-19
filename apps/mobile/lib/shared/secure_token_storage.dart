import 'dart:convert';

import 'package:dart_shared/dart_shared.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Tokens in the Keychain or Keystore (spec 03 section 11). Never logged.
class SecureTokenStorage implements TokenStorage {
  SecureTokenStorage([FlutterSecureStorage? storage]) : _s = storage ?? const FlutterSecureStorage();
  final FlutterSecureStorage _s;
  static const _key = 'autonomy.session';

  @override
  Future<AuthTokens?> read() async {
    final raw = await _s.read(key: _key);
    if (raw == null) return null;
    try {
      final j = jsonDecode(raw) as Map<String, dynamic>;
      return AuthTokens(
        accessToken: j['a'] as String,
        refreshToken: j['r'] as String,
        accessExpiresAt: DateTime.parse(j['e'] as String),
      );
    } catch (_) {
      await clear();
      return null;
    }
  }

  @override
  Future<void> write(AuthTokens t) =>
      _s.write(key: _key, value: jsonEncode({'a': t.accessToken, 'r': t.refreshToken, 'e': t.accessExpiresAt.toIso8601String()}));

  @override
  Future<void> clear() => _s.delete(key: _key);
}
