import 'dart:async';

import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/core_api.dart';

/// mobile/profile screen (T089, stories A3, A5): device-only biometric toggle,
/// notification preferences, and Rewards link.

abstract interface class PreferencesApi {
  Future<({bool chatMessages, bool estimateUpdates, bool claimUpdates})> get();
  Future<void> save({required bool chatMessages, required bool estimateUpdates, required bool claimUpdates});
}

class HttpPreferencesApi implements PreferencesApi {
  HttpPreferencesApi(this.core);
  final CoreApi core;

  @override
  Future<({bool chatMessages, bool estimateUpdates, bool claimUpdates})> get() => core.run((dio, o) async {
        final res = await dio.get<Map<String, Object?>>('/me/preferences', options: o);
        final n = res.data!['notifications'] as Map<String, Object?>;
        return (
          chatMessages: (n['chatMessages'] as bool?) ?? true,
          estimateUpdates: (n['estimateUpdates'] as bool?) ?? true,
          claimUpdates: (n['claimUpdates'] as bool?) ?? true,
        );
      });

  @override
  Future<void> save({required bool chatMessages, required bool estimateUpdates, required bool claimUpdates}) =>
      core.run((dio, o) async {
        await dio.put<void>(
          '/me/preferences',
          data: {
            'notifications': {
              'chatMessages': chatMessages,
              'estimateUpdates': estimateUpdates,
              'claimUpdates': claimUpdates,
            },
          },
          options: o,
        );
      });
}

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({
    super.key,
    required this.api,
    this.biometricEnabled = false,
    this.onBiometricChanged,
    this.onOpenRewards,
  });

  final PreferencesApi api;
  final bool biometricEnabled;
  /// Returns false when the phone cannot use biometrics, and the switch goes back off.
  final FutureOr<bool?> Function(bool)? onBiometricChanged;
  final VoidCallback? onOpenRewards;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  bool _chat = true;
  bool _estimate = true;
  bool _claim = true;
  late bool _biometric = widget.biometricEnabled;
  bool _loading = true;
  String? _status;

  @override
  void initState() {
    super.initState();
    widget.api.get().then((p) {
      if (!mounted) return;
      setState(() {
        _chat = p.chatMessages;
        _estimate = p.estimateUpdates;
        _claim = p.claimUpdates;
        _loading = false;
      });
    }).catchError((_) {
      if (mounted) setState(() => _loading = false);
    });
  }

  bool _saving = false;

  // A failed save was an uncaught error: nothing on screen said the preferences were not kept.
  Future<void> _save() async {
    if (_saving) return;
    setState(() => _saving = true);
    try {
      await widget.api.save(chatMessages: _chat, estimateUpdates: _estimate, claimUpdates: _claim);
      if (mounted) setState(() => _status = 'Preferences saved');
    } catch (_) {
      if (mounted) setState(() => _status = "Couldn't save your preferences. Try again.");
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return ListView(
      padding: const EdgeInsets.all(AppSpacing.gutterMd),
      children: [
        SwitchListTile(
          key: const Key('biometric-toggle'),
          title: const Text('Unlock with biometrics (device only)'),
          value: _biometric,
          onChanged: (v) async {
            setState(() => _biometric = v);
            final ok = await widget.onBiometricChanged?.call(v);
            if (ok == false && mounted) {
              setState(() {
                _biometric = !v;
                _status = 'Set up a fingerprint or face unlock in your phone settings first.';
              });
            }
          },
        ),
        const Divider(),
        SwitchListTile(title: const Text('Chat messages'), value: _chat, onChanged: (v) => setState(() => _chat = v)),
        SwitchListTile(title: const Text('Estimate updates'), value: _estimate, onChanged: (v) => setState(() => _estimate = v)),
        SwitchListTile(title: const Text('Claim updates'), value: _claim, onChanged: (v) => setState(() => _claim = v)),
        if (_status != null)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: AppSpacing.gutterXs),
            child: Text(_status!, style: AppText.bodySm.copyWith(color: AppColors.primary)),
          ),
        FilledButton(onPressed: _saving ? null : _save, child: const Text('Save preferences')),
        if (widget.onOpenRewards != null) ...[
          const SizedBox(height: AppSpacing.gutterMd),
          OutlinedButton(
            key: const Key('open-rewards'),
            onPressed: widget.onOpenRewards,
            child: const Text('Open Autonomy Rewards'),
          ),
        ],
      ],
    );
  }
}
