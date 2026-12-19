import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../rewards_api.dart';

/// Rewards home screen (T102, stories G2, G3): daily steps, sample data mode,
/// weekly progress, points today, monthly points, and current level. No custom goal.
class RewardsHomeScreen extends StatefulWidget {
  const RewardsHomeScreen({super.key, required this.api});
  final RewardsApi api;

  @override
  State<RewardsHomeScreen> createState() => _RewardsHomeScreenState();
}

class _RewardsHomeScreenState extends State<RewardsHomeScreen> {
  final _stepsInput = TextEditingController();
  StepDay? _today;
  RewardSummary? _summary;
  bool _loading = true;
  bool _sampleMode = false;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _stepsInput.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([widget.api.today(), widget.api.summary()]);
      if (!mounted) return;
      setState(() {
        _today = results[0] as StepDay;
        _summary = results[1] as RewardSummary;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load steps.';
        _loading = false;
      });
    }
  }

  int _pointsFor(int steps) {
    if (steps >= 12000) return 30;
    if (steps >= 8000) return 20;
    if (steps >= 5000) return 10;
    return 0;
  }

  Future<void> _record(int steps, {String source = 'Sensor'}) async {
    if (_busy) return;
    if (_sampleMode) {
      // Sample mode works offline too
      setState(() {
        final pts = _pointsFor(steps);
        _today = StepDay(day: _today?.day ?? 'today', steps: steps, points: pts, source: 'Sample', locked: false);
        _error = null;
      });
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final updated = await widget.api.recordSteps(steps, source: source);
      final sum = await widget.api.summary();
      if (!mounted) return;
      setState(() {
        _today = updated;
        _summary = sum;
      });
    } on LockedDayException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not save steps.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _generateSample() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final sum = await widget.api.sampleSteps(targetLevel: 'Gold');
      final today = await widget.api.today();
      if (!mounted) return;
      setState(() {
        _summary = sum;
        _today = today;
      });
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not generate sample steps.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    final today = _today;
    final summary = _summary;
    final status = summary?.status ?? 'Bronze';
    final monthPoints = summary?.points ?? 0;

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
                      Text('Today', style: AppText.titleMd.copyWith(color: AppColors.onSurfaceStrong)),
                      Chip(label: Text(status)),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.gutterSm),
                  Text(
                    '${today?.steps ?? 0} steps',
                    key: const Key('today-steps'),
                    style: AppText.displayMd.copyWith(color: AppColors.primary),
                  ),
                  const SizedBox(height: AppSpacing.gutterXs),
                  Text(
                    '${today?.points ?? 0} pts today · $monthPoints pts this month',
                    style: AppText.bodyMd.copyWith(color: AppColors.onSurfaceMuted),
                  ),
                  if (today?.locked == true) ...[
                    const SizedBox(height: AppSpacing.gutterSm),
                    Text('This day is locked after midnight.', style: AppText.bodySm.copyWith(color: AppColors.warning)),
                  ],
                ],
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.gutterMd),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.gutterMd),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Daily bands', style: AppText.titleMd.copyWith(color: AppColors.onSurfaceStrong)),
                  const SizedBox(height: AppSpacing.gutterXs),
                  Text('5,000 = 10 pts · 8,000 = 20 pts · 12,000 = 30 pts', style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted)),
                  const SizedBox(height: AppSpacing.gutterSm),
                  LinearProgressIndicator(
                    value: ((today?.steps ?? 0) / 12000).clamp(0.0, 1.0),
                    minHeight: 10,
                    borderRadius: BorderRadius.circular(AppRadius.full),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.gutterMd),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.gutterMd),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Sample data mode (offline)'),
                    value: _sampleMode,
                    onChanged: (v) => setState(() => _sampleMode = v),
                  ),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          key: const Key('steps-input'),
                          controller: _stepsInput,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: 'Steps', border: OutlineInputBorder()),
                        ),
                      ),
                      const SizedBox(width: AppSpacing.gutterSm),
                      FilledButton(
                        key: const Key('record-steps'),
                        onPressed: _busy
                            ? null
                            : () {
                                final n = int.tryParse(_stepsInput.text.trim());
                                if (n != null && n >= 0) _record(n);
                              },
                        child: const Text('Save'),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.gutterSm),
                  OutlinedButton(
                    key: const Key('demo-sample-steps'),
                    onPressed: _busy ? null : _generateSample,
                    child: const Text('Generate sample steps (Demo)'),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: AppSpacing.gutterSm),
                    Text(_error!, style: AppText.bodySm.copyWith(color: AppColors.error)),
                  ],
                ],
              ),
            ),
          ),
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
