import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:local_auth/local_auth.dart';

import '../../shared/session.dart';

/// Device-only biometric unlock gate (T082, story A5).
/// Nothing biometric ever leaves the device; an expired session still requires the password.

abstract interface class BiometricChecker {
  Future<bool> isSupported();
  Future<bool> authenticate(String reason);
}

/// The phone's own fingerprint or face check, through local_auth. Biometric data stays in the OS.
class LocalAuthChecker implements BiometricChecker {
  LocalAuthChecker([LocalAuthentication? auth]) : _auth = auth ?? LocalAuthentication();
  final LocalAuthentication _auth;

  /// True only when a fingerprint or face is enrolled, so "on" never locks someone out.
  @override
  Future<bool> isSupported() async {
    try {
      return await _auth.isDeviceSupported() && (await _auth.getAvailableBiometrics()).isNotEmpty;
    } catch (_) {
      return false;
    }
  }

  @override
  Future<bool> authenticate(String reason) async {
    try {
      return await _auth.authenticate(localizedReason: reason, biometricOnly: true, persistAcrossBackgrounding: true);
    } on LocalAuthException {
      return false; // cancelled, locked out or no enrolment: the gate offers the password
    }
  }
}

/// Where the on/off choice is kept: this device only, never the server.
abstract interface class BiometricStore {
  Future<bool> read();
  Future<void> write(bool enabled);
}

class SecureBiometricStore implements BiometricStore {
  SecureBiometricStore([FlutterSecureStorage? storage]) : _s = storage ?? const FlutterSecureStorage();
  final FlutterSecureStorage _s;
  static const _key = 'autonomy.biometric';


  @override
  Future<bool> read() async {
    try {
      return await _s.read(key: _key) == '1';
    } catch (_) {
      return false;
    }
  }

  @override
  Future<void> write(bool enabled) => enabled ? _s.write(key: _key, value: '1') : _s.delete(key: _key);
}

/// Locks the signed-in app when biometrics are on (story A5): on a cold start with a stored
/// session, and when the app comes back from the background. A password sign-in is not locked.
class BiometricLock extends ChangeNotifier with WidgetsBindingObserver {
  BiometricLock({required this.checker, required this.store, required this.session}) {
    session.addListener(_onSession);
    WidgetsBinding.instance.addObserver(this);
  }

  final BiometricChecker checker;
  final BiometricStore store;
  final SessionController session;

  bool enabled = false;
  bool locked = false;
  // The app's own trips outside (the system file picker) also pause and resume the app. Locking on
  // the way back asked for a fingerprint in the middle of adding a claim document (seen on the
  // emulator), so those trips do not count as leaving the app.
  static int _outside = 0;

  /// Runs [trip], which opens a system screen for the app, without locking on return.
  static Future<T> outsideApp<T>(Future<T> Function() trip) async {
    _outside++;
    try {
      return await trip();
    } finally {
      // The resumed event can arrive just after the picker's answer.
      await Future<void>.delayed(const Duration(milliseconds: 800));
      _outside--;
    }
  }

  bool _background = false;
  bool _checking = false;

  /// Reads the saved choice. Call before the stored session is restored.
  Future<void> load() async {
    enabled = await store.read();
    locked = enabled;
    notifyListeners();
  }

  /// Returns false when the phone has no fingerprint or face set up.
  Future<bool> setEnabled(bool value) async {
    if (value && !await checker.isSupported()) return false;
    enabled = value;
    if (!value) locked = false;
    await store.write(value);
    notifyListeners();
    return true;
  }

  Future<bool> authenticate(String reason) async {
    _checking = true;
    try {
      return await checker.authenticate(reason);
    } finally {
      _checking = false;
    }
  }

  void unlock() {
    locked = false;
    notifyListeners();
  }

  void _onSession() {
    // Signed out or expired: the password screen shows, so nothing is left to lock.
    if (session.status != SessionStatus.signedIn && session.status != SessionStatus.loading && locked) {
      locked = false;
      notifyListeners();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (_checking) return; // the system prompt itself can pause the app
    if (_outside > 0) {
      _background = false;
      return;
    }
    if (state == AppLifecycleState.paused || state == AppLifecycleState.hidden) _background = true;
    if (state == AppLifecycleState.resumed && _background) {
      _background = false;
      if (enabled && session.status == SessionStatus.signedIn && !locked) {
        locked = true;
        notifyListeners();
      }
    }
  }

  @override
  void dispose() {
    session.removeListener(_onSession);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }
}

class BiometricGate extends StatefulWidget {
  const BiometricGate({
    super.key,
    required this.checker,
    required this.hasValidSession,
    required this.onPasswordFallback,
    required this.child,
    this.onUnlocked,
    this.promptOnOpen = false,
  });

  final BiometricChecker checker;
  final bool hasValidSession;
  final VoidCallback onPasswordFallback;
  final Widget child;
  final VoidCallback? onUnlocked;

  /// Show the system prompt as soon as the gate opens, without a tap.
  final bool promptOnOpen;

  @override
  State<BiometricGate> createState() => _BiometricGateState();
}

class _BiometricGateState extends State<BiometricGate> {
  bool _unlocked = false;
  bool _checking = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.promptOnOpen && widget.hasValidSession) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _unlock();
      });
    }
  }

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
        widget.onUnlocked?.call();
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
              Text('Unlock Autonomy Insurance', style: AppText.headlineMd.copyWith(color: AppColors.onSurfaceStrong)),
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
