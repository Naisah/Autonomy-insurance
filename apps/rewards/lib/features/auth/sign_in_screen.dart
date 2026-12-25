import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import 'rewards_session.dart';

/// Rewards sign-in and Client-only screens (T100, story G1).

class RewardsSignInScreen extends StatefulWidget {
  const RewardsSignInScreen({super.key, required this.session, this.onStartSso});
  final RewardsSessionController session;
  final VoidCallback? onStartSso;

  @override
  State<RewardsSignInScreen> createState() => _RewardsSignInScreenState();
}

class _RewardsSignInScreenState extends State<RewardsSignInScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  static final _emailShape = RegExp(r'^\S+@\S+\.\S{2,}$');

  Future<void> _submit() async {
    if (_busy) return;
    final email = _email.text.trim();
    if (email.isEmpty || _password.text.isEmpty) {
      setState(() => _error = 'Enter your email and password.');
      return;
    }
    if (!_emailShape.hasMatch(email)) {
      setState(() => _error = 'Enter a valid email address.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.session.signInWithPassword(email: email, password: _password.text);
    } on RewardsUnauthorized {
      if (mounted) setState(() => _error = 'Email or password is incorrect. Check both and try again.');
    } on RewardsInvalidInput {
      if (mounted) setState(() => _error = 'Enter a valid email address and your password.');
    } on RewardsBlocked catch (e) {
      final minutes = (e.retryAfterSeconds / 60).ceil();
      if (mounted) {
        setState(() => _error = 'For your security, sign-in is paused. Try again in $minutes minute${minutes == 1 ? '' : 's'}.');
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not sign in. Please try again.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(AppSpacing.gutterLg),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: AppSpacing.gutterXl),
              Text('Autonomy Rewards', style: AppText.headlineLg.copyWith(color: AppColors.primary)),
              const SizedBox(height: AppSpacing.gutterXs),
              Text(
                'Earn points from daily steps for extra days on your premiums.',
                style: AppText.bodyMd.copyWith(color: AppColors.onSurfaceMuted),
              ),
              const SizedBox(height: AppSpacing.gutterXs),
              Text(
                'Simulated for this course demo',
                style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted),
              ),
              const SizedBox(height: AppSpacing.gutterXl),
              if (widget.onStartSso != null) ...[
                FilledButton(
                  key: const Key('sso-signin'),
                  onPressed: _busy ? null : widget.onStartSso,
                  child: const Text('Sign in with Autonomy Insurance'),
                ),
                const SizedBox(height: AppSpacing.gutterMd),
                Row(children: [
                  const Expanded(child: Divider()),
                  // Flexible: in large system text the label wraps instead of overflowing.
                  Flexible(
                    flex: 3,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.gutterSm),
                      child: Text(
                        'or use email and password',
                        textAlign: TextAlign.center,
                        style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted),
                      ),
                    ),
                  ),
                  const Expanded(child: Divider()),
                ]),
                const SizedBox(height: AppSpacing.gutterMd),
              ],
              TextField(
                key: const Key('rewards-email'),
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(labelText: 'Email', border: OutlineInputBorder()),
              ),
              const SizedBox(height: AppSpacing.gutterMd),
              TextField(
                key: const Key('rewards-password'),
                controller: _password,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Password', border: OutlineInputBorder()),
              ),
              if (_error != null) ...[
                const SizedBox(height: AppSpacing.gutterSm),
                Text(_error!, style: AppText.bodySm.copyWith(color: AppColors.error)),
              ],
              const SizedBox(height: AppSpacing.gutterLg),
              FilledButton(
                key: const Key('rewards-login'),
                onPressed: _busy ? null : _submit,
                child: Text(_busy ? 'Signing in…' : 'Sign in'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class ClientOnlyScreen extends StatelessWidget {
  const ClientOnlyScreen({super.key, required this.onBack});
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.gutterLg),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Client only', style: AppText.headlineMd.copyWith(color: AppColors.onSurfaceStrong)),
              const SizedBox(height: AppSpacing.gutterSm),
              Text(
                'Autonomy Rewards is only available for Client accounts.',
                style: AppText.bodyMd.copyWith(color: AppColors.onSurfaceMuted),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpacing.gutterLg),
              OutlinedButton(onPressed: onBack, child: const Text('Back to sign in')),
            ],
          ),
        ),
      ),
    );
  }
}
