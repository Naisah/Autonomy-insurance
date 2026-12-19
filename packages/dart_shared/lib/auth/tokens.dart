/// Session tokens and their storage on the device (spec 03 section 11). Mobile keeps the
/// refresh token in secure storage (Keychain or Keystore); the apps implement [TokenStorage]
/// with flutter_secure_storage. Biometric unlock only gates reading this storage (A5).
library;

class AuthTokens {
  const AuthTokens({required this.accessToken, required this.refreshToken, required this.accessExpiresAt});

  final String accessToken;
  final String refreshToken;
  final DateTime accessExpiresAt;

  bool isAccessExpired(DateTime now) => !now.isBefore(accessExpiresAt);

  /// From a contract AuthResult with `client: mobile` (refresh token in the body).
  factory AuthTokens.fromAuthResult(Map<String, dynamic> json, {DateTime? now}) {
    final at = json['accessToken'];
    final rt = json['refreshToken'];
    final ttl = json['expiresInSeconds'];
    if (at is! String || rt is! String || ttl is! int) {
      throw const FormatException('AuthResult without accessToken, refreshToken or expiresInSeconds');
    }
    return AuthTokens(accessToken: at, refreshToken: rt, accessExpiresAt: (now ?? DateTime.now()).add(Duration(seconds: ttl)));
  }
}

/// Where the app keeps tokens. Never log or print a token.
abstract interface class TokenStorage {
  Future<AuthTokens?> read();
  Future<void> write(AuthTokens tokens);
  Future<void> clear();
}

/// For tests and previews only: nothing survives a restart.
class MemoryTokenStorage implements TokenStorage {
  AuthTokens? _tokens;

  @override
  Future<AuthTokens?> read() async => _tokens;

  @override
  Future<void> write(AuthTokens tokens) async => _tokens = tokens;

  @override
  Future<void> clear() async => _tokens = null;
}
