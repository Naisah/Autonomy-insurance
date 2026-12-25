import 'package:dart_shared/links.dart';
import 'package:dart_shared/theme/theme.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';

import '../../app/app_config.dart';
import '../../shared/session.dart';
import '../../shared/states.dart';
import 'package:mobile/shared/slow_requests.dart';

/// mobile/sso (T091, story G1): main-app SSO authorizer for the Rewards app.
/// Never reads or sends a password; non-client roles cannot authorize.

/// A Rewards sign-in request from `autonomy://sso/authorize`. Only the Rewards callback is
/// accepted as the redirect, so a code never goes to another app.
class SsoRequest {
  const SsoRequest(this.challenge);
  final String challenge;

  static final _challenge = RegExp(r'^[A-Za-z0-9\-._~]{43,128}$');

  static SsoRequest? parse(Uri uri) {
    if (!isLink(uri, mainAuthorize)) return null;
    final challenge = uri.queryParameters['challenge'] ?? '';
    if (uri.queryParameters['redirect'] != rewardsCallback || !_challenge.hasMatch(challenge)) return null;
    return SsoRequest(challenge);
  }

  Uri reply(Map<String, String> params) => Uri.parse(rewardsCallback).replace(queryParameters: params);
}

abstract interface class SsoApi {
  Future<({String code, int expiresInSeconds})> authorize({
    required String clientId,
    required String codeChallenge,
  });
}

class HttpSsoApi implements SsoApi {
  HttpSsoApi(this.session, {Dio? dio})
      : dio = dio ??
            watchSlow(Dio(BaseOptions(
              baseUrl: AppConfig.authBaseUrl,
              connectTimeout: const Duration(seconds: 10),
              receiveTimeout: const Duration(seconds: 70),
            )));

  final SessionController session;
  final Dio dio;

  @override
  Future<({String code, int expiresInSeconds})> authorize({
    required String clientId,
    required String codeChallenge,
  }) =>
      session.authorized((token) async {
        try {
          final res = await dio.post<Map<String, Object?>>(
            '/sso/authorize',
            data: {
              'clientId': clientId,
              'codeChallenge': codeChallenge,
              'codeChallengeMethod': 'S256',
            },
            options: Options(headers: {'authorization': 'Bearer $token'}),
          );
          final data = res.data!;
          return (
            code: data['code'] as String,
            expiresInSeconds: (data['expiresInSeconds'] as num).toInt(),
          );
        } on DioException catch (e) {
          if (e.response?.statusCode == 401) throw const UnauthorizedException();
          rethrow;
        }
      });
}

class SsoConfirmScreen extends StatefulWidget {
  const SsoConfirmScreen({
    super.key,
    required this.user,
    required this.codeChallenge,
    required this.api,
    required this.onAuthorized,
    this.onCancel,
    this.onClientOnly,
  });

  final SessionUser user;
  final String codeChallenge;
  final SsoApi api;
  final void Function(String code) onAuthorized;
  final VoidCallback? onCancel;

  /// Staff accounts: tell the Rewards app to show its client-only screen.
  final VoidCallback? onClientOnly;

  @override
  State<SsoConfirmScreen> createState() => _SsoConfirmScreenState();
}

class _SsoConfirmScreenState extends State<SsoConfirmScreen> {
  bool _busy = false;
  String? _error;

  Future<void> _confirm() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await widget.api.authorize(clientId: 'rewards', codeChallenge: widget.codeChallenge);
      if (!mounted) return;
      widget.onAuthorized(res.code);
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not authorize Rewards. Please try again.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.user.role != AppRole.client) {
      return Scaffold(
        body: StateView(
          title: 'Client only',
          message: 'Autonomy Rewards is available for Client accounts only.',
          actionLabel: widget.onClientOnly == null ? null : 'Back to Rewards',
          onAction: widget.onClientOnly,
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Autonomy Rewards')),
      body: Padding(
        padding: const EdgeInsets.all(AppSpacing.gutterLg),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Open Rewards as ${widget.user.fullName}',
              style: AppText.headlineMd.copyWith(color: AppColors.onSurfaceStrong),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: AppSpacing.gutterSm),
            Text(
              'Your main Autonomy Insurance session will sign you into the Rewards app without sharing your password.',
              style: AppText.bodyMd.copyWith(color: AppColors.onSurfaceMuted),
              textAlign: TextAlign.center,
            ),
            if (_error != null) ...[
              const SizedBox(height: AppSpacing.gutterMd),
              Text(_error!, style: AppText.bodySm.copyWith(color: AppColors.error), textAlign: TextAlign.center),
            ],
            const SizedBox(height: AppSpacing.gutterLg),
            FilledButton(
              key: const Key('sso-continue'),
              onPressed: _busy ? null : _confirm,
              child: Text(_busy ? 'Opening…' : 'Continue'),
            ),
            const SizedBox(height: AppSpacing.gutterSm),
            OutlinedButton(
              onPressed: _busy ? null : (widget.onCancel ?? () => Navigator.of(context).maybePop()),
              child: const Text('Cancel'),
            ),
          ],
        ),
      ),
    );
  }
}
