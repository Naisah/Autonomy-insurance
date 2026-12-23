import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../dashboard/client_home_screen.dart' show DashCard, peso;
import 'estimate_api.dart';

/// mobile/client-estimate (T086, stories C1 to C4, same rules as web T065): inputs with range
/// messages, live premium and breakdown (no discount), save, past estimates, reopen, edit while
/// Draft or Changes requested, duplicate, and Send, disabled while the client waits for an agent.
class EstimateScreen extends StatefulWidget {
  const EstimateScreen({super.key, required this.api, required this.waiting});
  final EstimateApi api;
  final bool waiting;

  @override
  State<EstimateScreen> createState() => _EstimateScreenState();
}

const statusLabel = {'Draft': 'Draft', 'Sent': 'Sent', 'ChangesRequested': 'Changes requested', 'Approved': 'Approved'};
const waitingText = "You're waiting for an agent";

class _EstimateScreenState extends State<EstimateScreen> {
  final age = TextEditingController(text: '30');
  final coverage = TextEditingController(text: '1000000');
  int term = 20;
  EstimateItem? open;
  List<EstimateItem>? items;
  Map<String, String> serverErrors = {};
  bool busy = false;
  bool dirty = false;
  bool loadFailed = false;
  PremiumRate rate = defaultRate;

  @override
  void initState() {
    super.initState();
    _load();
    _loadRate();
  }

  /// The Admin's current rate for the live premium. v1 stays if it can't load; the server's
  /// number on save is the one stored either way.
  Future<void> _loadRate() async {
    final r = await widget.api.rate();
    if (r != null && mounted) setState(() => rate = r);
  }

  @override
  void dispose() {
    age.dispose();
    coverage.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final list = await widget.api.list();
      if (mounted) setState(() => (items = list, loadFailed = false));
    } catch (_) {
      if (mounted) setState(() => loadFailed = true);
    }
  }

  void _toast(String text) => ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(text)));

  void _reopen(EstimateItem e) => setState(() {
        open = e;
        dirty = false;
        serverErrors = {};
        age.text = '${e.age}';
        coverage.text = '${e.coverageAmount}';
        term = e.termYears;
      });

  Future<EstimateItem?> _run(Future<EstimateItem> Function() action, String done) async {
    setState(() => busy = true);
    try {
      final saved = await action();
      if (!mounted) return saved;
      setState(() => (open = saved, dirty = false));
      _toast(done);
      await _load();
      return saved;
    } on EstimateError catch (e) {
      if (mounted) setState(() => serverErrors = e.fields);
      _toast(e.message);
    } catch (_) {
      // No answer from the server (offline, or it is down): say so, like the other screens do.
      _toast("Couldn't reach the server. Check your connection and try again.");
    } finally {
      if (mounted) setState(() => busy = false);
    }
    return null;
  }

  Future<EstimateItem?> _save(EstimateInputs i) {
    final o = open;
    return _run(() => o == null ? widget.api.create(i) : widget.api.update(o.id, i), o == null ? 'Draft saved' : 'Changes saved');
  }

  Future<void> _send(EstimateInputs i) async {
    final saved = (open != null && !dirty) ? open : await _save(i);
    if (saved == null) return;
    await _run(() => widget.api.send(saved.id), 'Sent to your agent');
  }

  @override
  Widget build(BuildContext context) {
    final v = validateInputs(age.text, coverage.text, term);
    final errors = {...serverErrors, ...v.errors};
    final i = v.inputs;
    final b = i == null ? null : breakdownOf(i, rate);
    final editable = open?.editable ?? true;
    final o = open;

    return ListView(
      padding: const EdgeInsets.all(AppSpacing.pageMargin),
      children: [
        DashCard(
          title: o == null ? 'New estimate' : 'Your estimate',
          action: o == null ? null : _chip(statusLabel[o.status] ?? o.status),
          children: [
            if (o?.status == 'ChangesRequested' && o?.reviewNote != null)
              Container(
                key: const Key('review-note'),
                width: double.infinity,
                margin: const EdgeInsets.only(bottom: AppSpacing.gutterMd),
                padding: const EdgeInsets.all(AppSpacing.gutterMd),
                color: AppColors.primaryContainer,
                child: Text('Your agent asked for changes: ${o!.reviewNote}', style: AppText.bodySm),
              ),
            TextField(
              key: const Key('age'),
              controller: age,
              enabled: editable,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(labelText: 'Age', errorText: errors['age']),
              onChanged: (_) => setState(() => (dirty = true, serverErrors = {})),
            ),
            const SizedBox(height: AppSpacing.gutterSm),
            TextField(
              key: const Key('coverage'),
              controller: coverage,
              enabled: editable,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(labelText: 'Coverage amount (₱)', errorText: errors['coverageAmount']),
              onChanged: (_) => setState(() => (dirty = true, serverErrors = {})),
            ),
            const SizedBox(height: AppSpacing.gutterSm),
            SegmentedButton<int>(
              key: const Key('term'),
              segments: const [
                ButtonSegment(value: 10, label: Text('10 yrs')),
                ButtonSegment(value: 20, label: Text('20 yrs')),
                ButtonSegment(value: 30, label: Text('30 yrs')),
              ],
              selected: {term},
              // The fill shows the choice; a check mark too makes "20 yrs" wrap on a 360dp phone.
              showSelectedIcon: false,
              onSelectionChanged: editable ? (s) => setState(() => (term = s.first, dirty = true)) : null,
            ),
            const SizedBox(height: AppSpacing.gutterMd),
            if (editable)
              Wrap(spacing: AppSpacing.gutterSm, runSpacing: AppSpacing.gutterSm, children: [
                OutlinedButton(onPressed: busy || i == null ? null : () => _save(i), child: Text(o == null ? 'Save draft' : 'Save changes')),
                FilledButton(
                  key: const Key('send'),
                  onPressed: busy || i == null || widget.waiting ? null : () => _send(i),
                  child: const Text('Send to agent'),
                ),
              ]),
            if (o != null)
              TextButton(
                onPressed: () => setState(() => (open = null, dirty = false, serverErrors = {})),
                child: const Text('New estimate'),
              ),
            if (widget.waiting && editable) _muted('$waitingText. You can still save your estimate.'),
            if (o?.status == 'Sent') _muted("Sent to your agent. You'll be told in chat when they reply."),
            if (o?.status == 'Approved') _muted('Approved. Your policy is on your Home tab.'),
          ],
        ),
        DashCard(title: 'Monthly premium', children: [
          if (b == null)
            _muted('Fix the highlighted fields to see your premium.')
          else ...[
            Text(peso(b.monthlyPremium), key: const Key('premium'), style: AppText.headlineMd.copyWith(color: AppColors.onSurfaceStrong)),
            const SizedBox(height: AppSpacing.gutterSm),
            _line('Base rate', b.base),
            _line('Age adjustment', b.ageAdjustment),
            _line('Term adjustment', b.termAdjustment),
            const Divider(),
            _line('Total', b.monthlyPremium),
            _muted('An estimate, not a quote. Your agent reviews it before a policy is issued.'),
          ],
        ]),
        DashCard(title: 'Past estimates', children: [
          if (loadFailed) _muted("We couldn't load your estimates. Pull to try again."),
          if (items == null && !loadFailed) const LinearProgressIndicator(),
          if (items != null && items!.isEmpty) _muted('No estimates yet. Your saved estimates appear here.'),
          for (final e in items ?? const <EstimateItem>[])
            ListTile(
              key: Key('estimate-${e.id}'),
              contentPadding: EdgeInsets.zero,
              onTap: () => _reopen(e),
              title: Text('${peso('${e.coverageAmount}')} for ${e.termYears} years, age ${e.age}', style: AppText.bodySm),
              subtitle: Text('${peso(e.monthlyPremium)} a month', style: AppText.bodySm),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                _chip(statusLabel[e.status] ?? e.status),
                IconButton(
                  tooltip: 'Duplicate',
                  icon: const Icon(Icons.copy_outlined),
                  onPressed: busy
                      ? null
                      : () async {
                          final copy = await _run(() => widget.api.duplicate(e.id), 'Copied into a new draft');
                          if (copy != null) _reopen(copy);
                        },
                ),
              ]),
            ),
        ]),
      ],
    );
  }

  Widget _line(String label, String value) => Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.gutterXs),
        child: Row(children: [Expanded(child: Text(label, style: AppText.bodySm)), Text(peso(value), style: AppText.bodySm)]),
      );

  Widget _muted(String text) => Padding(
        padding: const EdgeInsets.only(top: AppSpacing.gutterXs),
        child: Text(text, style: AppText.bodySm.copyWith(color: AppColors.onSurfaceMuted)),
      );

  Widget _chip(String text) => Chip(
        label: Text(text, style: AppText.labelSm.copyWith(color: AppColors.onSecondaryContainer)),
        backgroundColor: AppColors.secondaryContainer,
        visualDensity: VisualDensity.compact,
      );
}
