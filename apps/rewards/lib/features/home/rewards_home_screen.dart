import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../rewards_api.dart';

/// Rewards home screen (T102, stories G2, G3): daily steps, sample data mode,
/// weekly progress, points today, monthly points, and current level. No custom goal.
/// rewards-api takes 0 to 100,000 steps a day (routes.ts). Saying so here beats a vague
/// "Could not save steps." after the server refuses, and an empty Save used to do nothing.
const maxDailySteps = 100000;

/// A message for steps the server would refuse, or null when [text] is fine.
String? stepsProblem(String text) {
  final t = text.trim().replaceAll(',', '');
  if (t.isEmpty) return 'Enter your steps for today.';
  final n = int.tryParse(t);
  if (n == null || n < 0) return 'Enter a whole number, like 8000.';
  if (n > maxDailySteps) return 'Enter 100,000 steps or fewer.';
  return null;
}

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
  List<StepDay> _week = const [];
  bool _loading = true;
  bool _sampleMode = false;
  bool _busy = false;
  String? _error;
  // Shown under the steps field, so it stays visible above the keyboard.
  String? _inputError;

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
      await _loadWeek();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load steps.';
        _loading = false;
      });
    }
  }

  /// The seven days ending today, for the weekly bars (GET /rewards/steps). A failure here
  /// keeps the rest of the screen; the bars just stay hidden.
  Future<void> _loadWeek() async {
    final day = _today?.day;
    final end = day == null ? null : DateTime.tryParse('${day}T00:00:00Z');
    if (day == null || end == null) return;
    String iso(DateTime d) => d.toIso8601String().substring(0, 10);
    try {
      final week = await widget.api.stepDays(from: iso(end.subtract(const Duration(days: 6))), to: day);
      if (mounted) setState(() => _week = week);
    } catch (_) {
      if (mounted) setState(() => _week = const []);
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
      final shown = _today?.day;
      final updated = await widget.api.recordSteps(steps, source: source, day: shown != null && RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(shown) ? shown : null);
      if (!mounted) return;
      setState(() => _today = updated);
      // The steps are saved at this point. A summary that fails to load must not say they were not
      // (it did: "Could not save steps."); the old month total stays until the next refresh.
      try {
        final sum = await widget.api.summary();
        if (mounted) setState(() => _summary = sum);
      } catch (_) {
        if (mounted) setState(() => _error = 'Steps saved. Pull down to refresh your month total.');
      }
      await _loadWeek();
    } on LockedDayException catch (e) {
      if (!mounted) return;
      // The day on screen has ended (midnight passed while the app was open): move to the new
      // day, then say why the steps were not saved.
      await _load();
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not save steps. Check your connection and try again.');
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
      await _loadWeek();
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not generate sample steps.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    // With nothing loaded, the screen used to show Bronze, 0 steps and 0 points this month, with
    // a small error under the steps box: it read as the person's real total. Now it says it could
    // not load, like Status does. A refresh that fails keeps what was already on screen.
    if (_today == null || _summary == null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error ?? 'Could not load steps.', key: const Key('home-load-error')),
            const SizedBox(height: AppSpacing.gutterSm),
            OutlinedButton(key: const Key('home-retry'), onPressed: _load, child: const Text('Try again')),
          ],
        ),
      );
    }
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
                          onChanged: (_) {
                            if (_inputError != null) setState(() => _inputError = null);
                          },
                          decoration: InputDecoration(labelText: 'Steps', border: const OutlineInputBorder(), errorText: _inputError, errorMaxLines: 2),
                        ),
                      ),
                      const SizedBox(width: AppSpacing.gutterSm),
                      FilledButton(
                        key: const Key('record-steps'),
                        onPressed: _busy
                            ? null
                            : () {
                                final problem = stepsProblem(_stepsInput.text);
                                setState(() => _inputError = problem);
                                if (problem != null) return;
                                _record(int.parse(_stepsInput.text.trim().replaceAll(',', '')));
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
          if (_week.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.gutterMd),
            WeekBars(days: _week),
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

/// This week's steps as seven bars, scaled to 12,000 steps (the top points band).
class WeekBars extends StatelessWidget {
  const WeekBars({super.key, required this.days});
  final List<StepDay> days;

  static const _letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  @override
  Widget build(BuildContext context) {
    final total = days.fold<int>(0, (s, d) => s + d.steps);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.gutterMd),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('This week', style: AppText.titleMd.copyWith(color: AppColors.onSurfaceStrong)),
            const SizedBox(height: AppSpacing.gutterXs),
            Text('$total steps in ${days.length} days', key: const Key('week-total'), style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted)),
            const SizedBox(height: AppSpacing.gutterSm),
            SizedBox(
              height: 120,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  for (final d in days)
                    Expanded(
                      child: Semantics(
                        label: '${d.day}: ${d.steps} steps, ${d.points} points',
                        excludeSemantics: true,
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            Container(
                              height: 90 * (d.steps / 12000).clamp(0.02, 1.0),
                              margin: const EdgeInsets.symmetric(horizontal: 4),
                              decoration: BoxDecoration(
                                color: d.points > 0 ? AppColors.primary : AppColors.outline,
                                borderRadius: BorderRadius.circular(AppRadius.sm),
                              ),
                            ),
                            const SizedBox(height: AppSpacing.gutterXs),
                            Text(_letter(d.day), style: AppText.labelSm.copyWith(color: AppColors.onSurfaceMuted)),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  static String _letter(String day) {
    final d = DateTime.tryParse('${day}T00:00:00Z');
    return d == null ? '' : _letters[d.weekday - 1];
  }
}
