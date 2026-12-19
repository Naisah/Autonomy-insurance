import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

/// Device-only biometric unlock gate (T082, story A5).
/// Nothing biometric ever leaves the device; an expired session still requires the password.

abstract interface class BiometricChecker {
  Future<bool> isSupported();
  Future<bool> authenticate(String reason);
}

class BiometricGate extends StatefulWidget {
  const BiometricGate({
    super.key,
    required this.checker,
    required this.hasValidSession,
    required this.onPasswordFallback,
    required this.child,
  });

  final BiometricChecker checker;
  final bool hasValidSession;
  final VoidCallback onPasswordFallback;
  final Widget child;

  @override
  State<BiometricGate> createState() => _BiometricGateState();
}

class _BiometricGateState extends State<BiometricGate> {
  bool _unlocked = false;
  bool _checking = false;
  String? _error;

  Future<void> _unlock() async {
    if (!widget.hasValidSession) {
      widget.onPasswordFallback();
      return;
    }
    if (_checking) return;
    setState(() {
      _checking = true;
      _error = null;
    });
    try {
      final ok = await widget.checker.authenticate('Unlock Autonomy Insurance');
      if (!mounted) return;
      if (ok) {
        setState(() => _unlocked = true);
      } else {
        setState(() => _error = 'Biometric check was cancelled or failed.');
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'Biometric check unavailable.');
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.hasValidSession) {
      return Scaffold(
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.gutterLg),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text('Session expired', style: AppText.headlineMd.copyWith(color: AppColors.onSurfaceStrong)),
                const SizedBox(height: AppSpacing.gutterSm),
                Text('Please sign in with your password.', style: AppText.bodyMd.copyWith(color: AppColors.onSurfaceMuted)),
                const SizedBox(height: AppSpacing.gutterLg),
                FilledButton(onPressed: widget.onPasswordFallback, child: const Text('Use password')),
              ],
            ),
          ),
        ),
      );
    }
    if (_unlocked) return widget.child;

    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.gutterLg),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Unlock Autonomy', style: AppText.headlineMd.copyWith(color: AppColors.onSurfaceStrong)),
              if (_error != null) ...[
                const SizedBox(height: AppSpacing.gutterSm),
                Text(_error!, style: AppText.bodySm.copyWith(color: AppColors.error)),
              ],
              const SizedBox(height: AppSpacing.gutterLg),
              FilledButton(
                key: const Key('biometric-unlock'),
                onPressed: _checking ? null : _unlock,
                child: const Text('Unlock with biometrics'),
              ),
              const SizedBox(height: AppSpacing.gutterSm),
              OutlinedButton(
                key: const Key('password-fallback'),
                onPressed: widget.onPasswordFallback,
                child: const Text('Use password instead'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
