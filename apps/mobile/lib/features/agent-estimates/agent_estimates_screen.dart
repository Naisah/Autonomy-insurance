import 'package:dart_shared/theme/theme.dart';
import 'package:flutter/material.dart';

import '../../shared/states.dart';
import '../dashboard/client_home_screen.dart' show DashCard, peso;
import 'agent_estimates_api.dart';

/// mobile/agent-estimates (T090b, story C4, same rules as web T069): estimates waiting for review,
/// the detail with its breakdown, Approve (shows the policy number) and Request changes (needs a
/// note). No reward element.
class AgentEstimatesScreen extends StatefulWidget {
  const AgentEstimatesScreen({super.key, required this.api});
  final AgentEstimatesApi api;

  @override
  State<AgentEstimatesScreen> createState() => _AgentEstimatesScreenState();
}

class _AgentEstimatesScreenState extends State<AgentEstimatesScreen> {
  List<StaffEstimate>? items;
  bool failed = false;
  String? approvedText;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => failed = false);
    try {
      final list = await widget.api.pending();
      if (mounted) setState(() => items = list);
    } catch (_) {
      if (mounted) setState(() => failed = true);
    }
  }

  Future<void> _open(StaffEstimate e) async {
    final result = await Navigator.of(context).push<String>(MaterialPageRoute(
      builder: (_) => Scaffold(appBar: AppBar(title: Text(e.clientName)), body: EstimateReview(estimate: e, api: widget.api)),
    ));
    if (!mounted || result == null) return;
    setState(() => approvedText = result.isEmpty ? null : result);
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    if (failed) return StateView(title: 'Something went wrong', message: "We couldn't load estimates.", actionLabel: 'Try again', onAction: _load);
    final list = items;
    if (list == null) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.pageMargin),
        children: [
          if (approvedText != null)
            Container(
              key: const Key('approved'),
              margin: const EdgeInsets.only(bottom: AppSpacing.gutterLg),
              padding: const EdgeInsets.all(AppSpacing.gutterMd),
              color: AppColors.success,
              child: Text(approvedText!, style: AppText.bodyMd.copyWith(color: AppColors.onSuccess)),
            ),
          if (list.isEmpty) const StateView(title: 'All caught up', message: 'No estimates to review.'),
          for (final e in list)
            Card(
              color: AppColors.surfaceCard,
              child: ListTile(
                key: Key('pending-${e.id}'),
                onTap: () => _open(e),
                title: Text(e.clientName, style: AppText.titleMd),
                subtitle: Text('${peso('${e.coverageAmount}')} for ${e.termYears} years, ${peso(e.monthlyPremium)} a month', style: AppText.bodySm),
                trailing: const Icon(Icons.chevron_right),
              ),
            ),
        ],
      ),
    );
  }
}

/// One estimate: breakdown, Approve, Request changes. Pops with the approval text, or '' after
/// sending a note.
class EstimateReview extends StatefulWidget {
  const EstimateReview({super.key, required this.estimate, required this.api});
  final StaffEstimate estimate;
  final AgentEstimatesApi api;

  @override
  State<EstimateReview> createState() => _EstimateReviewState();
}

class _EstimateReviewState extends State<EstimateReview> {
  final note = TextEditingController();
  bool busy = false;
  bool asking = false;
  String? policyNumber;

  @override
  void dispose() {
    note.dispose();
    super.dispose();
  }

  void _toast(String t) => ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(t)));

  Future<void> _approve() async {
    setState(() => busy = true);
    try {
      final n = await widget.api.approve(widget.estimate.id);
      if (mounted) setState(() => policyNumber = n);
    } catch (_) {
      _toast("Couldn't approve. Try again.");
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _sendNote() async {
    final text = note.text.trim();
    if (text.isEmpty) return;
    setState(() => busy = true);
    try {
      await widget.api.requestChanges(widget.estimate.id, text);
      if (mounted) Navigator.of(context).maybePop('');
    } catch (_) {
      _toast("Couldn't send the note. Try again.");
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final e = widget.estimate;
    final done = policyNumber;
    return ListView(
      padding: const EdgeInsets.all(AppSpacing.pageMargin),
      children: [
        DashCard(title: 'Age ${e.age}, ${peso('${e.coverageAmount}')} for ${e.termYears} years', children: [
          _line('Base rate', e.base),
          _line('Age adjustment', e.ageAdjustment),
          _line('Term adjustment', e.termAdjustment),
          const Divider(),
          _line('Monthly premium', e.monthlyPremium),
        ]),
        if (done != null) ...[
          Text('Approved. Policy $done created.', key: const Key('policy-number'), style: AppText.titleMd.copyWith(color: AppColors.onSurfaceStrong)),
          const SizedBox(height: AppSpacing.gutterSm),
          FilledButton(onPressed: () => Navigator.of(context).maybePop('Policy $done created for ${e.clientName}.'), child: const Text('Done')),
        ] else ...[
          Wrap(spacing: AppSpacing.gutterSm, children: [
            FilledButton(key: const Key('approve'), onPressed: busy ? null : _approve, child: const Text('Approve')),
            OutlinedButton(onPressed: busy ? null : () => setState(() => asking = true), child: const Text('Request changes')),
          ]),
          if (asking) ...[
            const SizedBox(height: AppSpacing.gutterMd),
            TextField(
              key: const Key('note'),
              controller: note,
              maxLength: 500,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Note for the client'),
              onChanged: (_) => setState(() {}),
            ),
            FilledButton(key: const Key('send-note'), onPressed: busy || note.text.trim().isEmpty ? null : _sendNote, child: const Text('Send note')),
          ],
        ],
      ],
    );
  }

  Widget _line(String label, String value) => Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.gutterXs),
        child: Row(children: [Expanded(child: Text(label, style: AppText.bodySm)), Text(peso(value), style: AppText.bodySm)]),
      );
}
