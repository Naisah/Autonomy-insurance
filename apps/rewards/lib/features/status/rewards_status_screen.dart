import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../rewards_api.dart';

/// Rewards status screen (T103, stories G3, G4, G5): current level (Bronze when empty),
/// month points, points to next level, plain-words effect, and sync chip.
const _months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/// "2026-12" as "December 2026"; anything else as it is.
String monthName(String period) {
  final m = RegExp(r'^(\d{4})-(\d{2})$').firstMatch(period);
  final i = m == null ? null : int.parse(m.group(2)!);
  return i == null || i < 1 || i > 12 ? period : '${_months[i - 1]} ${m!.group(1)}';
}

class RewardsStatusScreen extends StatefulWidget {
  const RewardsStatusScreen({super.key, required this.api});
  final RewardsApi api;

  @override
  State<RewardsStatusScreen> createState() => _RewardsStatusScreenState();
}

class _RewardsStatusScreenState extends State<RewardsStatusScreen> {
  RewardSummary? _summary;
  RewardEffect? _effect;
  bool _loading = true;
  bool _closing = false;
  String? _error;
  // Said after the demo close, which otherwise changed nothing visible (found on the emulator).
  String? _closed;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([widget.api.summary(), widget.api.effect()]);
      if (!mounted) return;
      setState(() {
        _summary = results[0] as RewardSummary;
        _effect = results[1] as RewardEffect;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load status.';
        _loading = false;
      });
    }
  }

  Future<void> _closePeriod() async {
    if (_closing) return;
    setState(() {
      _closing = true;
      _error = null;
      _closed = null;
    });
    try {
      final sum = await widget.api.closePeriod();
      final eff = await widget.api.effect();
      if (!mounted) return;
      setState(() {
        _summary = sum;
        _effect = eff;
        _closed = '${monthName(sum.period)} closed at ${sum.status}. Your policy and claims now use this level.';
      });
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not close period.');
    } finally {
      if (mounted) setState(() => _closing = false);
    }
  }

  Color _syncColor(String s) {
    if (s == 'Synced') return AppColors.secondaryContainer;
    if (s == 'Failed') return AppColors.error;
    return AppColors.primaryContainer;
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null && _summary == null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error!),
            const SizedBox(height: AppSpacing.gutterSm),
            OutlinedButton(onPressed: _load, child: const Text('Try again')),
          ],
        ),
      );
    }

    final status = _summary?.status ?? 'Bronze';
    final points = _summary?.points ?? 0;
    final nextLevel = _summary?.nextLevel;
    final toNext = _summary?.pointsToNextLevel;
    final syncStatus = _summary?.syncStatus ?? 'Synced';
    final effectText = _effect?.rewardNote ??
        'Bronze level has no due-date extension or payout delay. Reach Silver (200 points) for 7 extra days.';

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.gutterMd),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.gutterLg),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      // Flexible: "Platinum" in large system text left no room for the chip.
                      Flexible(
                        child: Text(status, key: const Key('status-level'), style: AppText.headlineLg.copyWith(color: AppColors.primary)),
                      ),
                      const SizedBox(width: AppSpacing.gutterSm),
                      Chip(
                        key: const Key('sync-chip'),
                        backgroundColor: _syncColor(syncStatus),
                        label: Text(syncStatus),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.gutterSm),
                  Text('$points points this month', style: AppText.titleMd.copyWith(color: AppColors.onSurfaceStrong)),
                  if (nextLevel != null && toNext != null) ...[
                    const SizedBox(height: AppSpacing.gutterXs),
                    Text('$toNext points to $nextLevel', style: AppText.bodyMd.copyWith(color: AppColors.onSurfaceMuted)),
                  ] else ...[
                    const SizedBox(height: AppSpacing.gutterXs),
                    Text('Top level reached for this month', style: AppText.bodyMd.copyWith(color: AppColors.onSurfaceMuted)),
                  ],
                ],
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.gutterMd),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.gutterLg),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Policy and claim effect', style: AppText.titleMd.copyWith(color: AppColors.onSurfaceStrong)),
                  const SizedBox(height: AppSpacing.gutterSm),
                  Text(effectText, key: const Key('effect-note'), style: AppText.bodyMd.copyWith(color: AppColors.onSurface)),
                ],
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.gutterMd),
          OutlinedButton(
            key: const Key('demo-close-period'),
            onPressed: _closing ? null : _closePeriod,
            child: Text(_closing ? 'Closing…' : 'Close period now (Demo)'),
          ),
          if (_closed != null) ...[
            const SizedBox(height: AppSpacing.gutterSm),
            Text(_closed!, key: const Key('period-closed'), style: AppText.bodySm.copyWith(color: AppColors.onSurface)),
          ],
          if (_error != null) ...[
            const SizedBox(height: AppSpacing.gutterSm),
            Text(_error!, style: AppText.bodySm.copyWith(color: AppColors.error)),
          ],
          const SizedBox(height: AppSpacing.gutterMd),
          Text(
            'Simulated for this course demo',
            textAlign: TextAlign.center,
            style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted),
          ),
        ],
      ),
    );
  }
}
